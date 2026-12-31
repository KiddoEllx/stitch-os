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
      "Recovered visibility",
      true,
      get("rescued-separation.stitchos").equals(get("separated.stitchos")),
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
      "Reset returns to v7",
      true,
      get("reset-separation.stitchos").equals(get("colors.stitchos")),
    );
  }
  async function benchmark(time, calls) {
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
      if (capture) await screenshot("separation-all");
      await click(eye);
      await ready();
      record("Hidden orange", [0, 0, 255], await layerSamples());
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
    assert.equal(recovery[8], 8);
    assert.equal(recovery[129], 1);
    assert.ok(recovery.subarray(52, 129).equals(saved.subarray(52, 129)));
    record(
      "v8 original and workspace retained",
      true,
      recovery.subarray(133).equals(saved.subarray(129)),
    );
    assert.equal(
      recovery.readUInt32LE(48),
      crc32(
        recovery.subarray(52, 133 + source.length),
        crc32(recovery.subarray(0, 48)),
      ),
    );
    await compare("separated");
    await file("colors.stitchos");
    await rendered();
    await hide(false);
    return recovery;
  }
  return { recover, benchmark, verify };
}
