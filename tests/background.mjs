import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  click,
  dir,
  evaluate,
  record,
  screenshot,
  socket,
  stage,
  until,
  waitFor,
} from "./phase01.mjs";
import { inspectImage } from "./imageEdit.mjs";

export async function background({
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
  world,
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
      "document.querySelector('.reference-panel')?.innerText.includes('Background removal applied')",
    );
  const edit = async () => {
    await press("Edit Image");
    await press("Background Removal");
    await ready();
  };
  const apply = async () => {
    await ready();
    await press("Apply", ".image-confirm button");
    await rendered();
  };
  const compare = async (name) => {
    await pair(name);
    for (const ext of [".dst", ".txt"])
      record(name + ext, true, get(name + ext).equals(get("visible" + ext)));
  };
  const sample = () =>
    evaluate("document.querySelector('.background-sample')?.innerText ?? ''");
  const checkRing = async (all) => {
    await ready();
    assert.match(await sample(), /#FFFFFF\s*Pixel 0, 0/);
    const count = all ? 65 : 56;
    assert.ok(
      await evaluate(
        `document.body.innerText.includes('${count} source pixels removed')`,
      ),
    );
    record(
      all ? "All Matching" : "Connected",
      [0, 255, all ? 0 : 255],
      await evaluate("[.05,.28,.5].map(p=>probe.relative(p,p)[5])"),
      { count },
    );
  };
  if (stage === "backgroundrecover") {
    await waitFor("!!document.querySelector('.project-question')");
    await option("Recover");
    await rev(1);
    await rendered();
    assert.ok(await dirty());
    await saveAs("rescued-mask");
    record(
      "Recovered project",
      true,
      get("rescued-mask.stitchos").equals(get("masked.stitchos")),
    );
    await file("masked.stitchos");
    await rendered();
    await press("Design outlines");
    await edit();
    await checkRing(true);
    await press("Reset Background Removal");
    assert.equal(await sample(), "");
    await focus();
    await escape();
    await rendered();
    assert.equal(await dirty(), false);
    await press("Both");
    await compare("reopened-mask");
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
  await world(0, 0);
  await ready();
  assert.ok(await sample());
  await press("Enhance");
  const calls = () =>
    readFileSync(join(dir, stage, "desktop.err.log"), "utf8").match(
      /Denoising reference crop/g,
    )?.length ?? 0;
  const time = async (action) => {
    await evaluate(`void (async()=>{
      probe.elapsed=null;
      const start=performance.now();
      ${action}
      do {await new Promise(requestAnimationFrame)} while(document.querySelector(".image-confirm .primary").disabled && !document.querySelector("[role=alert]"));
      probe.elapsed=performance.now()-start;
    })()`);
    await waitFor("probe.elapsed!==null");
    await ready();
    return await evaluate("probe.elapsed");
  };
  const before = calls();
  const cold = await time(
    'probe.input("#noise-method","bilateral");await Promise.resolve();probe.input("#noise-strength",100);',
  );
  record("Cold denoise calls", 1, calls() - before, { cold });
  await press("Background Removal");
  const warm = [];
  for (let i = 1; i <= 10; i++) {
    warm.push(await time(`probe.input("#background-tolerance",${i});`));
    assert.equal(
      await evaluate(
        "document.querySelector('[aria-label=\"Tolerance slider\"]').valueAsNumber",
      ),
      i,
    );
  }
  record("Repeat denoise calls", 0, calls() - before - 1, { warm });
  await apply();
  assert.equal(await dirty(), false);
  await saveAs("session-background");
  assert.ok(get("session-background.stitchos").equals(get("visible.stitchos")));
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
  await press("Background Removal");
  const [x, y, ...rgb] = await evaluate("probe.relative(.9,160/1200)");
  await world(x, y);
  await ready();
  const found = await sample();
  const point = found.match(/Pixel (\d+), (\d+)/);
  assert.ok(
    point && Math.abs(+point[1] - 2200) < 5 && Math.abs(+point[2] - 160) < 5,
    found,
  );
  assert.ok(rgb[0] > 230 && rgb[1] < 90 && rgb[2] < 60);
  await press("Enhance");
  await input("#enhance-gamma", 2);
  await ready();
  await press("Background Removal");
  const adjusted = await sample();
  assert.ok(adjusted.includes(point[0]));
  record("Resampled EXIF pick", true, adjusted !== found, { found, adjusted });
  await press("Crop");
  await input('[aria-label="Crop width (px)"]', 1000);
  assert.ok(
    await evaluate(
      "document.body.innerText.includes('Background removal suspended')",
    ),
  );
  await input('[aria-label="Crop width (px)"]', 2000);
  await press("Background Removal");
  await ready();
  assert.equal(await sample(), adjusted);
  await press("Cancel", ".image-confirm button");
  await press("Remove", ".reference-panel button");
  await pick("ring.png");
  await click(".reference-embed input");
  await waitFor("document.querySelector('.reference-embed input').checked");
  await saveAs("unmasked");
  const loads = await evaluate("probe.loads");
  const mask = async (capture) => {
    await edit();
    const [x, y] = await evaluate("probe.relative(.055,.055)");
    await world(x, y);
    await checkRing(false);
    if (capture) await screenshot("connected");
    await input("#background-mode", "all");
    await checkRing(true);
    if (capture) await screenshot("all-matching");
    await press("Show Original");
    assert.equal(await evaluate("probe.relative(.05,.05)[5]"), 255);
    await press("Show Original");
    await apply();
  };
  await mask(true);
  await focus();
  await ctrl("z");
  assert.equal(await dirty(), false);
  await ctrl("y");
  await rendered();
  assert.equal(await dirty(), true);
  record("Worker loads unchanged", loads, await evaluate("probe.loads"));
  await saveAs("masked");
  const saved = get("masked.stitchos"),
    prior = get("unmasked.stitchos"),
    source = get("ring.png");
  assert.equal(prior[8], 2);
  assert.equal(saved[8], 6);
  assert.deepEqual([...saved.subarray(120, 128)], [0, 0, 0, 0, 0, 0, 2, 0]);
  assert.ok(saved.subarray(128, 128 + source.length).equals(source));
  record(
    "Original and workspace retained",
    true,
    saved.subarray(128).equals(prior.subarray(52)),
  );
  await compare("masked");
  await file("unmasked.stitchos");
  await mask(false);
  await until(
    () =>
      drafts().length === 1 &&
      readFileSync(join(root, drafts()[0])).equals(saved),
    "mask recovery",
  );
  const closed = new Promise((resolve) =>
    socket.addEventListener("close", resolve, { once: true }),
  );
  await evaluate(
    'void window.__TAURI_INTERNALS__.invoke("plugin:window|destroy",{label:"main"})',
  );
  await closed;
}
