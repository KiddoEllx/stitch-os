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
  socket,
  stage,
  until,
  waitFor,
} from "./phase01.mjs";
import { inspectImage } from "./imageEdit.mjs";
import { separationChecks } from "./separate.mjs";

export async function quantize({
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
  const rendered = (label = "Color quantization applied") =>
    waitFor(
      `document.querySelector('.reference-panel')?.innerText.includes('${label}')`,
    );
  const edit = async (mode = "Color Quantization") => {
    await press("Edit Image");
    await press(mode);
    await ready();
  };
  const apply = async (label) => {
    await ready();
    await press("Apply", ".image-confirm button");
    await rendered(label);
  };
  const palette = () =>
    evaluate(
      "[...document.querySelectorAll('.output-colors li')].map(li=>li.title)",
    );
  const compare = async (name) => {
    await pair(name);
    for (const ext of [".dst", ".txt"])
      record(name + ext, true, get(name + ext).equals(get("visible" + ext)));
  };
  const separation = separationChecks({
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
  });
  if (stage === "separaterecover") return separation.recover();
  if (stage === "quantizerecover") {
    await waitFor("!!document.querySelector('.project-question')");
    await option("Recover");
    await rev(1);
    await rendered();
    assert.ok(await dirty());
    await saveAs("rescued-colors");
    record(
      "Recovered project",
      true,
      get("rescued-colors.stitchos").equals(get("colors.stitchos")),
    );
    await file("colors.stitchos");
    await rendered();
    await press("Design outlines");
    await edit();
    const previous = JSON.parse(get("quantize/viewer.json")).find(
      (row) => row.id === "Palette",
    );
    record("Reopened palette", previous.colors, await palette());
    await press("Reset Color Quantization");
    await ready();
    assert.deepEqual(await palette(), []);
    assert.equal(
      await evaluate("document.querySelector('#max-colors').valueAsNumber"),
      8,
    );
    await focus();
    await escape();
    await rendered();
    assert.equal(await dirty(), false);
    await press("Both");
    await compare("reopened-colors");
    return;
  }
  await click('a[href="#viewer"]');
  await waitFor("probe.loads===1 && !!document.querySelector('canvas')");
  await file("visible.stitchos");
  async function pick(name) {
    await press("Import Reference Image");
    dialog(name, true);
    await waitFor("!!document.querySelector('.reference-panel')");
    await edit("Background Removal");
    const [x, y] = await evaluate("probe.relative(.05,.05)");
    await world(x, y);
    await ready();
    assert.ok(await evaluate("!!document.querySelector('.background-sample')"));
  }
  await pick("limit.jpg");
  await press("Color Quantization");
  await click("#limit-colors");
  await ready();
  await press("Enhance");
  const calls = () => {
    const log = readFileSync(join(dir, stage, "desktop.err.log"), "utf8");
    return [
      log.match(/Denoising reference crop/g)?.length ?? 0,
      log.match(/Masking reference crop/g)?.length ?? 0,
    ];
  };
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
  const after = calls();
  record(
    "Cold denoise and mask calls",
    [1, 1],
    after.map((n, i) => n - before[i]),
    { cold },
  );
  assert.deepEqual(await evaluate("probe.size"), [768, 1536]);
  await press("Color Quantization");
  assert.equal((await palette()).length, 8);
  const warm = [];
  for (const n of [2, 3, 4, 5, 6, 7, 9, 12, 16, 32]) {
    warm.push(await time(`probe.input("#max-colors",${n});`));
    const colors = await palette();
    assert.ok(colors.length > 0 && colors.length <= n);
    assert.equal(
      await evaluate(
        "document.querySelector('.enhancement-range input').valueAsNumber",
      ),
      n,
    );
  }
  const sorted = [...warm].sort((a, b) => a - b);
  record(
    "Repeat denoise and mask calls",
    [0, 0],
    calls().map((n, i) => n - after[i]),
    { warm, median: (sorted[4] + sorted[5]) / 2 },
  );
  if (stage === "separate") await separation.benchmark(time, calls);
  else await apply();
  assert.equal(await dirty(), false);
  await saveAs("session-colors");
  assert.ok(get("session-colors.stitchos").equals(get("visible.stitchos")));
  await press("Remove", ".reference-panel button");
  await pick("large.jpg");
  await input("#background-tolerance", 24);
  await apply("Background removal applied");
  await click(".reference-embed input");
  await waitFor("document.querySelector('.reference-embed input').checked");
  await saveAs("v6");
  await file("v6.stitchos");
  await rendered("Background removal applied");
  const loads = await evaluate("probe.loads");
  const reduce = async (capture) => {
    await edit();
    assert.equal(
      await evaluate("document.querySelector('#limit-colors').checked"),
      false,
    );
    const placement = await evaluate("probe.placement");
    assert.equal(await evaluate("probe.relative(.05,.05)[5]"), 0);
    if (capture) await screenshot("colors-before");
    await click("#limit-colors");
    await evaluate(
      '(async()=>{for(const n of [2,32,12,4]){probe.input("#max-colors",n);await Promise.resolve()}})()',
    );
    await ready();
    const colors = await palette();
    record("Palette", 4, colors.length, { colors });
    assert.deepEqual(colors, [...new Set(colors)].sort());
    assert.equal(await evaluate("probe.relative(.05,.05)[5]"), 0);
    assert.deepEqual(await evaluate("probe.placement"), placement);
    if (capture) await screenshot("colors-after");
    await press("Show Original");
    assert.equal(await evaluate("probe.relative(.05,.05)[5]"), 255);
    await press("Show Original");
    await apply();
  };
  await reduce(true);
  await focus();
  await ctrl("z");
  await rendered("Background removal applied");
  assert.equal(await dirty(), false);
  await ctrl("y");
  await rendered();
  assert.equal(await dirty(), true);
  record("Worker loads unchanged", loads, await evaluate("probe.loads"));
  await saveAs("colors");
  const saved = get("colors.stitchos"),
    prior = get("v6.stitchos"),
    source = get("large.jpg");
  assert.equal(prior[8], 6);
  assert.equal(saved[8], 10);
  assert.equal(saved[128], 4);
  assert.ok(saved.subarray(52, 128).equals(prior.subarray(52, 128)));
  // No hidden colors and no minimum width.
  assert.deepEqual([...saved.subarray(129, 131)], [0, 0]);
  assert.ok(saved.subarray(131, 131 + source.length).equals(source));
  assert.equal(
    saved.readUInt32LE(48),
    crc32(
      saved.subarray(52, 131 + source.length),
      crc32(saved.subarray(0, 48)),
    ),
  );
  record(
    "Original and workspace retained",
    true,
    saved.subarray(131).equals(prior.subarray(128)),
  );
  await compare("colors");
  let recovery = saved;
  if (stage === "separate") recovery = await separation.verify(saved, source);
  else {
    await file("v6.stitchos");
    await rendered("Background removal applied");
    await reduce(false);
  }
  await until(
    () =>
      drafts().length === 1 &&
      readFileSync(join(root, drafts()[0])).equals(recovery),
    "quantization recovery",
  );
  const closed = new Promise((resolve) =>
    socket.addEventListener("close", resolve, { once: true }),
  );
  await evaluate(
    'void window.__TAURI_INTERNALS__.invoke("plugin:window|destroy",{label:"main"})',
  );
  await closed;
}
