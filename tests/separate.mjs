import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { crc32 } from "node:zlib";
import {
  click,
  dir,
  evaluate,
  record,
  screenshot,
  stage,
  waitFor,
} from "./phase01.mjs";

export function separationChecks({
  press,
  edit,
  ready,
  apply,
  rendered,
  dirty,
  saveAs,
  get,
  file,
  ctrl,
  focus,
  escape,
  rev,
  option,
  compare,
}) {
  const separated = "Color separation applied";
  const layerSamples = () =>
    evaluate(
      "[probe.relative(.05,.05)[5],probe.relative(.9,.13)[5],probe.relative(.5,.5)[5]]",
    );
  // The orange rectangle and its blended edges in the 1536 x 768 preview. The
  // three samples above miss the edges. Nothing else visible is in this area.
  const corner = () => evaluate("probe.opaque(1150/1536,0,1,258/768)");
  const layerCounts = () =>
    evaluate(
      "[...document.querySelectorAll('.separations small')].map(n=>Number(n.innerText.split('px')[0].replace(/\\D/g,'')))",
    );
  const width = "minimum width 3 px";
  const clean = async () => {
    await edit();
    await evaluate(
      '(async()=>{for(const n of [7,5,3]){probe.input("#min-color-width",String(n));await Promise.resolve()}})()',
    );
    await ready();
  };
  const faint = () =>
    waitFor(
      `!document.querySelector('.reference-panel').innerText.includes('minimum width') && probe.opaque(1150/1536,0,1,258/768)>500`,
    );
  const eye = ".separations li:last-child button:first-of-type";
  const solo = ".separations li:last-child button:last-of-type";
  async function recover() {
    await waitFor("!!document.querySelector('.project-question')");
    await option("Recover");
    await rev(1);
    await rendered(separated);
    assert.ok(await dirty());
    await saveAs("rescued-separation");
    record(
      "Recovered visibility and minimum width",
      true,
      get("rescued-separation.stitchos").equals(get("cleaned.stitchos")),
    );
    await file("separated.stitchos");
    await rendered(separated);
    await press("Design outlines");
    await edit("Color Separation");
    record("Reopened visibility", [0, 0, 255], await layerSamples());
    await press("Reset Color Separation");
    await ready();
    assert.deepEqual(await layerSamples(), [0, 255, 255]);
    await focus();
    await escape();
    await rendered(separated);
    assert.equal(await dirty(), false);
    await press("Both");
    await compare("reopened-separation");
    await edit("Color Separation");
    await press("Reset Color Separation");
    await apply();
    await saveAs("reset-separation");
    record(
      "Reset removes the hidden colors",
      true,
      get("reset-separation.stitchos").equals(get("colors.stitchos")),
    );
    await file("cleaned.stitchos");
    await rendered(width);
    const residue = await corner();
    record("Reopened clean edge", true, residue <= 10, { residue });
    await compare("reopened-cleaned");
    await edit();
    assert.equal(
      await evaluate("document.querySelector('#min-color-width').value"),
      "3",
    );
    await press("Reset Minimum Color Width");
    await ready();
    assert.ok((await corner()) > 500);
    await focus();
    await escape();
    await rendered(width);
    assert.equal(await dirty(), false);
    await edit();
    await press("Reset Minimum Color Width");
    await apply(separated);
    await faint();
    await saveAs("reset-cleaned");
    record(
      "Reset removes the minimum width",
      true,
      get("reset-cleaned.stitchos").equals(get("separated.stitchos")),
    );
  }
  async function benchmark(time, calls) {
    const upstream = calls();
    const widths = [];
    for (const n of [3, 5, 7, 0, 3, 5, 7, 0, 3, 5, 7, 0]) {
      const ms = await time(`probe.input("#min-color-width","${n}");`);
      const totals = await evaluate(
        "[...document.querySelectorAll('.image-editor p')].map(p=>p.innerText).find(t=>t.includes('source pixels changed'))??''",
      );
      assert.equal(!!totals, n > 0);
      widths.push({ n, ms, totals });
    }
    record(
      "Repeat denoise and mask calls for minimum width",
      [0, 0],
      calls().map((n, i) => n - upstream[i]),
      { widths },
    );
    await press("Color Separation");
    const passes = () => [
      ...calls(),
      readFileSync(join(dir, stage, "desktop.err.log"), "utf8").match(
        /Quantizing reference crop/g,
      )?.length ?? 0,
    ];
    const initial = passes();
    assert.ok(initial.every((n) => n > 0));
    const visibility = [];
    for (let i = 0; i < 10; i++) {
      visibility.push(
        await time(
          `document.querySelectorAll('.separations li button:first-of-type')[${i}].click();`,
        ),
      );
    }
    const times = [...visibility].sort((a, b) => a - b);
    record(
      "Repeat denoise, mask and quantize calls",
      [0, 0, 0],
      passes().map((n, i) => n - initial[i]),
      { visibility, median: (times[4] + times[5]) / 2 },
    );
    assert.equal(
      await evaluate(
        "document.querySelectorAll('.separations li button:first-of-type[aria-pressed=false]').length",
      ),
      10,
    );
    await apply(separated);
  }
  async function verify(saved, source) {
    await file("colors.stitchos");
    await rendered();
    const before = await evaluate("probe.loads");
    const hide = async (capture) => {
      await edit("Color Separation");
      assert.deepEqual(await layerSamples(), [0, 255, 255]);
      record(
        "Counts with minimum width Off",
        [96544, 353215, 325763, 240008],
        await layerCounts(),
      );
      if (capture) await screenshot("separation-all");
      await click(eye);
      await ready();
      record("Hidden orange", [0, 0, 255], await layerSamples());
      const residue = await corner();
      record("Faint edge with minimum width Off", true, residue > 500, {
        residue,
      });
      if (capture) await screenshot("separation-hidden");
      await click(solo);
      await ready();
      record("Temporary Solo", [0, 255, 0], await layerSamples());
      if (capture) await screenshot("separation-solo");
      await apply(separated);
      assert.deepEqual(await layerSamples(), [0, 0, 255]);
    };
    await edit("Color Separation");
    await click(eye);
    await press("Cancel", ".image-confirm button");
    assert.equal(await dirty(), false);
    await hide(true);
    await focus();
    await ctrl("z");
    await rendered();
    assert.equal(await dirty(), false);
    await ctrl("y");
    await rendered(separated);
    assert.ok(await dirty());
    record(
      "Separation worker loads unchanged",
      before,
      await evaluate("probe.loads"),
    );
    await saveAs("separated");
    const recovery = get("separated.stitchos");
    assert.equal(recovery[8], 10);
    assert.equal(recovery[133], 0);
    assert.equal(recovery[129], 1);
    assert.ok(recovery.subarray(52, 129).equals(saved.subarray(52, 129)));
    record(
      "Hidden color keeps original and workspace",
      true,
      recovery.subarray(134).equals(saved.subarray(131)),
    );
    assert.equal(
      recovery.readUInt32LE(48),
      crc32(
        recovery.subarray(52, 134 + source.length),
        crc32(recovery.subarray(0, 48)),
      ),
    );
    await compare("separated");
    return await cleanup(recovery, source);
  }
  async function cleanup(prior, source) {
    await file("separated.stitchos");
    await rendered(separated);
    await faint();
    const loads = await evaluate("probe.loads");
    await clean();
    await press("Cancel", ".image-confirm button");
    await faint();
    assert.equal(await dirty(), false);
    await clean();
    const residue = await corner();
    record("Clean edge at minimum width 3", true, residue <= 10, { residue });
    record("Samples unchanged", [0, 0, 255], await layerSamples());
    await evaluate(
      "document.querySelector('#min-color-width').scrollIntoView({block:'center'})",
    );
    await screenshot("thin-cleaned");
    await press("Color Separation");
    record(
      "Counts at minimum width 3",
      [94781, 352163, 325785, 242801],
      await layerCounts(),
    );
    await apply(width);
    await focus();
    await ctrl("z");
    await faint();
    assert.equal(await dirty(), false);
    await ctrl("y");
    await rendered(width);
    assert.ok(await dirty());
    record(
      "Cleanup worker loads unchanged",
      loads,
      await evaluate("probe.loads"),
    );
    await saveAs("cleaned");
    const saved = get("cleaned.stitchos");
    assert.equal(saved[8], 10);
    assert.equal(saved[133], 3);
    assert.ok(saved.subarray(52, 133).equals(prior.subarray(52, 133)));
    record(
      "Minimum width keeps original and workspace",
      true,
      saved.subarray(134).equals(prior.subarray(134)),
    );
    assert.equal(
      saved.readUInt32LE(48),
      crc32(
        saved.subarray(52, 134 + source.length),
        crc32(saved.subarray(0, 48)),
      ),
    );
    await compare("cleaned");
    await file("separated.stitchos");
    await rendered(separated);
    await clean();
    await apply(width);
    return saved;
  }
  return { recover, benchmark, verify };
}
