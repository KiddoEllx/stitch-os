import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { crc32 } from "node:zlib";
import {
  button,
  call,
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

export async function enhance({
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
  const edit = async () => {
    await press("Edit Image");
    await press("Enhance");
  };
  const ready = async () => {
    await waitFor(
      "document.querySelector('.image-confirm .primary:enabled')!==null || !!document.querySelector('[role=alert]')",
    );
    assert.equal(
      await evaluate("document.querySelector('[role=alert]')?.innerText??''"),
      "",
    );
  };
  const apply = async () => {
    await ready();
    await press("Apply", ".image-confirm button");
    await waitFor("!!document.querySelector('.reference-panel')");
  };
  const colors = () => evaluate("probe.relative(.9, 160/1200)");
  const placement = () => evaluate("probe.placement");
  const values = () =>
    evaluate(
      "[...document.querySelectorAll('.enhancement-control input[type=number]')].map(n=>n.valueAsNumber)",
    );
  const neutral = [0, 1, 1, 1, 0],
    adjusted = [0.08, 1.25, 0.6, 1.8, 0.75];
  const landmark = async (name, changed) => {
    const [x, y, r, g, b, a] = await colors();
    const angle = (27 * Math.PI) / 180;
    const expected = [
      5 + 20 * Math.cos(angle) - 11 * Math.sin(angle),
      -20 * Math.sin(angle) - 11 * Math.cos(angle),
    ];
    const distance = Math.hypot(x - expected[0], y - expected[1]);
    record(
      name,
      true,
      distance < 0.001 && a === 255 && r > 235 && (changed ? g > 140 : g < 90),
      { world_mm: [x, y], rgba: [r, g, b, a], distance },
    );
  };
  const compare = async (name) => {
    await pair(name);
    for (const ext of [".dst", ".txt"])
      record(name + ext, true, get(name + ext).equals(get("visible" + ext)));
  };
  const rendered = () =>
    waitFor(
      "document.querySelector('.reference-panel')?.innerText.includes('Enhancements applied')",
    );
  if (stage === "enhancerecover") {
    await waitFor("!!document.querySelector('.project-question')");
    await option("Recover");
    await rev(1);
    await rendered();
    assert.ok(await dirty());
    await landmark("Recovered enhanced landmark", true);
    await saveAs("rescued-enhanced");
    assert.ok(
      get("rescued-enhanced.stitchos").equals(get("enhanced.stitchos")),
    );
    await file("enhanced.stitchos");
    await rendered();
    await landmark("Reopened enhanced landmark", true);
    await press("Design outlines");
    await edit();
    record("Restored numeric settings", adjusted, await values());
    await press("Show Original");
    await landmark("Reopened original", false);
    await press("Reset Enhancements");
    await apply();
    await landmark("Reset bypass", false);
    await focus();
    await ctrl("z");
    await rendered();
    assert.equal(await dirty(), false);
    await press("Both");
    await compare("restored-enhanced");
    return;
  }
  await click('a[href="#viewer"]');
  await waitFor("probe.loads===1 && !!document.querySelector('canvas')");
  await file("visible.stitchos");
  await press("Import Reference Image");
  dialog("large.jpg", true);
  await waitFor("!!document.querySelector('.reference-panel')");
  await press("Edit Image");
  const set = (name, n) => input(`[aria-label="${name}"]`, n);
  await set("Image width (mm)", 60);
  await set("Crop X (px)", 400);
  await set("Crop width (px)", 2000);
  await set("Rotation (degrees)", -27);
  await press("Flip vertical");
  await press("Enhance");
  await input("#enhance-gamma", 2);
  await apply();
  assert.equal(await dirty(), false);
  await saveAs("session-enhanced");
  assert.ok(get("session-enhanced.stitchos").equals(get("visible.stitchos")));
  await edit();
  await press("Reset Enhancements");
  await apply();
  await click(".reference-embed input");
  await waitFor("document.querySelector('.reference-embed input').checked");
  await saveAs("before-enhance");
  const legacy = get("before-enhance.stitchos");
  assert.equal(legacy[8], 3);
  await file("before-enhance.stitchos");
  const loads = await evaluate("probe.loads");
  await edit();
  record("Version 3 neutral", neutral, await values());
  await input("#enhance-gamma", 5);
  assert.ok(
    await evaluate(
      "document.querySelector('.image-confirm .primary').disabled",
    ),
  );
  await button("Reset gamma");
  await input("#enhance-contrast", 1.7);
  await focus();
  await escape();
  assert.equal(await dirty(), false);
  await edit();
  await landmark("Before enhancement", false);
  const before = await placement();
  const original = await colors();
  await evaluate(`(async()=>{
    const steps=[["brightness",.2],["brightness",.15],["brightness",.08],["contrast",1.25],["saturation",.6],["gamma",1.8],["sharpness",.75]];
    for(const [name,value] of steps){
      probe.input("#enhance-"+name,value);
      await Promise.resolve();
    }
  })()`);
  await ready();
  record("Rapid edit", adjusted, await values());
  await landmark("Enhanced landmark", true);
  assert.deepEqual(await placement(), before);
  const after = await colors();
  await call("Input.dispatchMouseEvent", { type: "mouseMoved", x: 200, y: 24 });
  await press("Show Original");
  assert.deepEqual(await placement(), before);
  assert.deepEqual(await colors(), original);
  await screenshot("original-both");
  await press("Show Original");
  assert.deepEqual(await colors(), after);
  assert.deepEqual(await placement(), before);
  await screenshot("enhanced-both");
  await apply();
  // Leaving Edit Image restores the tracing toolbar and changes the Fit
  // viewport. Compare exact coordinates in the same layout on Undo/Redo.
  await landmark("Applied landmark", true);
  const committed = await colors();
  assert.deepEqual(committed.slice(2), after.slice(2));
  const committedPlacement = await placement();
  await focus();
  await ctrl("z");
  assert.equal(await dirty(), false);
  await landmark("One Undo", false);
  await ctrl("y");
  await rendered();
  assert.deepEqual(await colors(), committed);
  assert.deepEqual(await placement(), committedPlacement);
  await edit();
  await ready();
  assert.deepEqual(await colors(), after);
  assert.deepEqual(await placement(), before);
  await press("Cancel", ".image-confirm button");
  assert.equal(await evaluate("probe.loads"), loads);
  await saveAs("enhanced");
  const saved = get("enhanced.stitchos"),
    source = get("large.jpg");
  assert.equal(saved[8], 4);
  assert.ok(saved.subarray(120, 120 + source.length).equals(source));
  assert.ok(saved.subarray(120).equals(legacy.subarray(80)));
  assert.ok(saved.subarray(52, 80).equals(legacy.subarray(52, 80)));
  assert.equal(
    saved.readUInt32LE(48),
    crc32(
      saved.subarray(52, 120 + source.length),
      crc32(saved.subarray(0, 48)),
    ),
  );
  record(
    "Single original and unchanged workspace",
    legacy.length + 40,
    saved.length,
  );
  record(
    "Version 4 fields",
    adjusted,
    adjusted.map((_, i) => saved.readDoubleLE(80 + 8 * i)),
  );
  await compare("enhanced");
  await edit();
  await press("Reset Enhancements");
  await press("Cancel", ".image-confirm button");
  assert.deepEqual(await colors(), committed);
  assert.deepEqual(await placement(), committedPlacement);
  assert.equal(await dirty(), false);
  await file("before-enhance.stitchos");
  await edit();
  for (const [i, key] of [
    "brightness",
    "contrast",
    "saturation",
    "gamma",
    "sharpness",
  ].entries())
    await set(key[0].toUpperCase() + key.slice(1) + " slider", adjusted[i]);
  await apply();
  await until(
    () =>
      drafts().length === 1 &&
      readFileSync(join(root, drafts()[0])).equals(saved),
    "enhanced recovery",
  );
  const closed = new Promise((resolve) =>
    socket.addEventListener("close", resolve, { once: true }),
  );
  await evaluate(
    `void window.__TAURI_INTERNALS__.invoke("plugin:window|destroy",{label:"main"})`,
  );
  await closed;
}
