import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { crc32 } from "node:zlib";
import {
  click,
  evaluate,
  record,
  screenshot,
  socket,
  stage,
  until,
  waitFor,
} from "./phase01.mjs";
import { inspectImage } from "./imageEdit.mjs";

export async function noise({
  dialog,
  press,
  input,
  rev,
  saveAs,
  pair,
  dirty,
  get,
  file,
  focus,
  ctrl,
  escape,
  option,
  drafts,
  root,
}) {
  await evaluate(`(${inspectImage.toString()})()`);
  const ready = async () => {
    await waitFor(
      "!!document.querySelector('.image-confirm .primary:enabled, [role=alert]')",
    );
    assert.equal(
      await evaluate("document.querySelector('[role=alert]')?.innerText??''"),
      "",
    );
  };
  const rendered = () =>
    waitFor(
      "document.querySelector('.reference-panel')?.innerText.includes('Enhancements applied')",
    );
  const edit = async () => {
    await press("Edit Image");
    await press("Enhance");
  };
  const apply = async () => {
    await ready();
    await press("Apply", ".image-confirm button");
    await waitFor("!!document.querySelector('.reference-panel')");
  };
  const settings = () =>
    evaluate(
      "[document.querySelector('#noise-method').value,document.querySelector('#noise-strength').valueAsNumber,document.querySelector('#enhance-gamma').valueAsNumber]",
    );
  const compare = async (name) => {
    await pair(name);
    for (const ext of [".dst", ".txt"])
      record(name + ext, true, get(name + ext).equals(get("visible" + ext)));
  };
  const landmark = async () => {
    const [x, y, r, g, b] = await evaluate("probe.relative(.9,160/1200)");
    const angle = (27 * Math.PI) / 180;
    assert.ok(
      Math.hypot(
        x - 5 - 20 * Math.cos(angle) + 11 * Math.sin(angle),
        y + 20 * Math.sin(angle) + 11 * Math.cos(angle),
      ) < 0.001,
    );
    assert.ok(r > 230 && g > 100 && b < 60);
    return [x, y, r, g, b];
  };
  const expected = ["median", 100, 2];
  if (stage === "noiserecover") {
    await waitFor("!!document.querySelector('.project-question')");
    await option("Recover");
    await rev(1);
    await rendered();
    assert.ok(await dirty());
    const recovered = await landmark();
    await saveAs("rescued-noise");
    record(
      "Recovered project",
      true,
      get("rescued-noise.stitchos").equals(get("noise.stitchos")),
    );
    await file("noise.stitchos");
    await rendered();
    record("Reopened EXIF landmark", recovered, await landmark());
    await press("Design outlines");
    await edit();
    record("Restored settings", expected, await settings());
    await press("Reset Enhancements");
    assert.deepEqual(await settings(), ["median", 100, 1]);
    await press("Cancel", ".image-confirm button");
    assert.equal(await dirty(), false);
    await press("Both");
    await compare("reopened-noise");
    return;
  }
  await click('a[href="#viewer"]');
  await waitFor("probe.loads===1 && !!document.querySelector('canvas')");
  await file("visible.stitchos");
  async function pick(name) {
    await press("Import Reference Image");
    dialog(name, true);
    await waitFor("!!document.querySelector('.reference-panel')");
  }
  await pick("limit.jpg");
  await edit();
  // Time actual UI changes through the next ready frame, including the debounce.
  for (const method of ["bilateral", "off", "median"]) {
    await evaluate(`void (async()=>{
      probe.elapsed=null;
      const start=performance.now();
      probe.input("#noise-method","${method}");
      await Promise.resolve();
      if("${method}"!=="off")probe.input("#noise-strength",100);
      do {await new Promise(requestAnimationFrame)} while(document.querySelector(".image-confirm .primary").disabled && !document.querySelector("[role=alert]"));
      probe.elapsed=performance.now()-start;
    })()`);
    await waitFor("probe.elapsed!==null");
    const ms = await evaluate("probe.elapsed");
    await ready();
    record(
      method + " at pixel limit",
      [768, 1536],
      await evaluate("probe.size"),
      { ms },
    );
  }
  await apply();
  assert.equal(await dirty(), false);
  await saveAs("session-noise");
  assert.ok(get("session-noise.stitchos").equals(get("visible.stitchos")));
  await press("Remove", ".reference-panel button");
  await pick("large.jpg");
  await press("Edit Image");
  for (const [name, n] of [
    ["Image width (mm)", 60],
    ["Crop X (px)", 400],
    ["Crop width (px)", 2000],
    ["Rotation (degrees)", -27],
  ])
    await input(`[aria-label="${name}"]`, n);
  await press("Flip vertical");
  await press("Enhance");
  await input("#enhance-gamma", 2);
  await apply();
  await click(".reference-embed input");
  await waitFor("document.querySelector('.reference-embed input').checked");
  await saveAs("v4");
  await file("v4.stitchos");
  await rendered();
  const loads = await evaluate("probe.loads");
  await edit();
  assert.deepEqual(await settings(), ["off", 50, 2]);
  await input("#noise-method", "bilateral");
  await focus();
  await escape();
  assert.equal(await dirty(), false);
  const denoise = async () => {
    await edit();
    await evaluate(
      `(async()=>{probe.input("#noise-method","median");for(const v of [1,35,60,100]){await Promise.resolve();probe.input("#noise-strength",v)}})()`,
    );
    await ready();
    assert.deepEqual(await settings(), expected);
  };
  await denoise();
  const placement = await evaluate("probe.placement");
  const after = await landmark();
  await evaluate(
    "document.querySelector('#noise-method').scrollIntoView({block:'center'})",
  );
  await screenshot("noise-after");
  await press("Bypass Noise Reduction");
  await ready();
  assert.deepEqual(await evaluate("probe.placement"), placement);
  assert.deepEqual(await landmark(), after);
  await screenshot("noise-before");
  await press("Show Original");
  assert.ok(await evaluate("probe.relative(.9,160/1200)[3]<90"));
  await press("Show Original");
  await apply();
  await focus();
  await ctrl("z");
  assert.equal(await dirty(), false);
  await ctrl("y");
  await rendered();
  assert.equal(await dirty(), true);
  record("Worker loads unchanged", loads, await evaluate("probe.loads"));
  await saveAs("noise");
  const saved = get("noise.stitchos"),
    prior = get("v4.stitchos"),
    source = get("large.jpg");
  assert.equal(prior[8], 4);
  assert.equal(saved[8], 5);
  assert.deepEqual([...saved.subarray(120, 122)], [2, 100]);
  assert.ok(saved.subarray(52, 120).equals(prior.subarray(52, 120)));
  assert.ok(saved.subarray(122).equals(prior.subarray(120)));
  assert.ok(saved.subarray(122, 122 + source.length).equals(source));
  assert.equal(
    saved.readUInt32LE(48),
    crc32(
      saved.subarray(52, 122 + source.length),
      crc32(saved.subarray(0, 48)),
    ),
  );
  record("Original and workspace retained", prior.length + 2, saved.length);
  await compare("noise");
  await file("v4.stitchos");
  await rendered();
  await denoise();
  await apply();
  await until(
    () =>
      drafts().length === 1 &&
      readFileSync(join(root, drafts()[0])).equals(saved),
    "noise recovery",
  );
  const closed = new Promise((resolve) =>
    socket.addEventListener("close", resolve, { once: true }),
  );
  await evaluate(
    'void window.__TAURI_INTERNALS__.invoke("plugin:window|destroy",{label:"main"})',
  );
  await closed;
}
