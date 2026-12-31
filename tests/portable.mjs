import assert from "node:assert/strict";
import { chmodSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import {
  button,
  click,
  dir,
  evaluate,
  record,
  screenshot,
  stage,
  until,
  waitFor,
} from "./phase01.mjs";
import { watchRaster } from "./reference.mjs";

export async function portable({
  dialog,
  press,
  input,
  world,
  rev,
  saveAs,
  pair,
  dirty,
  get,
  file,
  focus,
  ctrl,
  key,
  idle,
  alert,
  option,
  drafts,
  root,
}) {
  await evaluate(`(${watchRaster.toString()})()`);
  const toggle = () => click(".reference-embed input");
  const embedded = () =>
    waitFor("document.querySelector('.reference-embed input')?.checked");
  const check = async () => {
    await embedded();
    await waitFor(
      "probe.image && probe.aligned(7,4,60) && probe.image.opacity===0.4",
    );
    assert.equal(
      await evaluate(
        "document.querySelector('.reference-size span').textContent",
      ),
      "1200 × 600 px",
    );
  };
  const pick = async (name) => {
    await press("Import Reference Image");
    dialog(name, true);
    await waitFor(
      "!!document.querySelector('.reference-import button[title]')",
    );
  };
  const place = async () => {
    for (const [label, n] of [
      ["Width", 60],
      ["Center X", 7],
      ["Center Y", 4],
    ]) {
      const field = `[aria-label="Reference ${label} (mm)"]`;
      await evaluate(`document.querySelector('${field}').focus()`);
      await input(field, n);
      await evaluate("document.activeElement.blur()");
    }
    await input(".reference-opacity input", 40);
  };
  const compare = async (name) => {
    await pair(name);
    for (const ext of [".dst", ".txt"])
      assert.ok(get(name + ext).equals(get("visible" + ext)));
  };
  const save = async (name) => {
    const start = performance.now();
    await saveAs(name);
    const elapsed = performance.now() - start;
    const data = get(name + ".stitchos");
    record(name + " save", false, await dirty(), {
      bytes: data.length,
      save_as_ms: elapsed,
    });
    return data;
  };
  const undo = async () => {
    await focus();
    await ctrl("z");
  };
  const open = async (name) => {
    const confirmed = await file(name + ".stitchos");
    const indexed = await evaluate(`(()=>{
      const m=performance.getEntriesByName("viewer.load").at(-1);
      return performance.timeOrigin+m.startTime+m.duration;
    })()`);
    assert.ok(indexed > confirmed);
    record(name + " reopen", false, await dirty(), {
      confirmation_to_index_ms: indexed - confirmed,
    });
    // Time an ordinary Save to an existing disposable destination. Observe
    // the actual disabled -> enabled transition, excluding dialog automation.
    const original = get(name + ".stitchos");
    const elapsed = await evaluate(`new Promise(resolve=>{
      const save=document.querySelector('header [aria-label="Save"]:enabled');
      const observer=new MutationObserver(()=>{
        if(!save.disabled){
          observer.disconnect();
          resolve(performance.now()-start);
        }
      });
      observer.observe(save,{attributes:true,attributeFilter:['disabled']});
      const start=performance.now();
      save.click();
    })`);
    assert.equal(await alert(), "");
    record(
      name + " direct save",
      true,
      get(name + ".stitchos").equals(original),
      { save_ms: elapsed },
    );
  };
  if (stage === "draft") {
    await waitFor("!!document.querySelector('.project-question')");
    await option("Recover");
    await rev(1);
    await embedded();
    assert.ok(await dirty());
    await button("Show reference");
    await check();
    await undo();
    const data = await save("recovered");
    record(
      "recovered hidden logo",
      true,
      data.equals(get("hidden-logo.stitchos")),
    );
    assert.deepEqual(drafts(), []);
    return;
  }
  await click('a[href="#viewer"]');
  await waitFor("probe.loads===1 && !!document.querySelector('canvas')");
  if (stage === "embed") {
    await file("visible.stitchos");
    await pick("flight.png");
    await place();
    const plain = await save("plain");
    assert.ok(plain.equals(get("visible.stitchos")));
    const loads = await evaluate("probe.loads");
    await toggle();
    await check();
    assert.ok(await dirty());
    const verify = async (name, source, format) => {
      const data = await save(name);
      const original = get(source);
      assert.equal(data.subarray(0, 8).toString(), "STITCHOS");
      assert.deepEqual([...data.subarray(8, 12)], [2, format, 1, 40]);
      assert.deepEqual(
        [12, 16, 20].map((i) => data.readUInt32LE(i)),
        [1200, 600, original.length],
      );
      assert.deepEqual(
        [24, 32, 40].map((i) => data.readDoubleLE(i)),
        [7, 4, 60],
      );
      assert.ok(data.subarray(52, 52 + original.length).equals(original));
      assert.ok(data.subarray(52 + original.length).equals(plain));
      await compare(name);
    };
    await verify("logo", "flight.png", 1);
    await button("Hide reference");
    await save("hidden-logo");
    await undo();
    await check();
    assert.ok(await dirty());
    await ctrl("y");
    assert.equal(await dirty(), false);
    await button("Show reference");
    await pick("oriented.jpg");
    await undo();
    await check();
    assert.equal(await evaluate("probe.image.topRight[3]"), 0);
    await ctrl("y");
    await place();
    await check();
    await verify("photo", "oriented.jpg", 2);
    await button("Remove reference");
    await undo();
    await check();
    assert.equal(await dirty(), false);
    await toggle();
    await waitFor("!document.querySelector('.reference-embed input').checked");
    assert.ok((await save("excluded")).equals(plain));
    record(
      "reference edits preserve replay",
      loads,
      await evaluate("probe.loads"),
    );
    await button("New blank design");
    await waitFor("!!document.querySelector('canvas[aria-label^=Untitled]')");
    await pick("flight.png");
    await toggle();
    await embedded();
    assert.equal(
      await evaluate("document.querySelector('header .export').disabled"),
      true,
    );
    await save("blank-logo");
    return;
  }
  if (stage === "boundary") {
    const max = 16 * 1024 * 1024;
    const original = get("plain.stitchos").toString();
    const marker = '"metadata":null,"revision":1';
    for (const delta of [-1, 0, 1]) {
      const target = max + delta - get("flight.png").length - 52;
      const template = original.replace(
        marker,
        '"metadata":{"note":""},"revision":1',
      );
      assert.notEqual(template, original);
      const data = template.replace(
        '"note":""',
        '"note":"' + "x".repeat(target - Buffer.byteLength(template)) + '"',
      );
      const name = `boundary${delta}.stitchos`;
      writeFileSync(join(dir, name), data, { flag: "wx" });
      await file(name);
      await pick(delta > 0 ? "oriented.jpg" : "flight.png");
      await toggle();
      await embedded();
      await focus();
      await ctrl("s");
      await idle();
      assert.equal(await alert(), "");
      const saved = get(name);
      if (delta <= 0) {
        record("combined bytes " + delta, max + delta, saved.length);
      } else {
        await pick("flight.png");
        const message = await alert();
        assert.match(message, /requires.*available/);
        assert.equal(await dirty(), false);
        assert.ok(get(name).equals(saved));
        assert.ok((await evaluate("probe.image.topRight[0]")) > 240);
        record("one byte over kept JPEG", true, true, { message });
        await press("Use session only");
        await waitFor(
          "!document.querySelector('.reference-embed input').checked",
        );
        await undo();
        await embedded();
        assert.equal(await dirty(), false);
      }
    }
    return;
  }
  await open("plain");
  assert.equal(
    await evaluate("!!document.querySelector('.reference-panel')"),
    false,
  );
  for (const name of ["photo", "logo"]) {
    await open(name);
    await check();
    const color = await evaluate("probe.image.topRight");
    assert.ok(
      name === "logo" ? color[3] === 0 : color[0] > 240 && color[2] < 20,
    );
    await screenshot(name + "-moved");
    await press("Select");
    await world(0, 0);
    await focus();
    await key("ArrowRight", 39);
    await rev(2);
    await undo();
    await rev(1);
    await check();
    assert.equal(await dirty(), false);
    const again = await save(name + "-restored");
    assert.ok(again.equals(get(name + ".stitchos")));
    await compare(name + "-restored");
  }
  const previous = get("logo-restored.stitchos");
  const damaged = Buffer.from(previous);
  damaged[80] ^= 1;
  writeFileSync(join(dir, "bad.stitchos"), damaged, { flag: "wx" });
  await file("bad.stitchos", true);
  assert.match(await alert(), /Damaged embedded/);
  await button("Dismiss error");
  await check();
  await button("Hide reference");
  await focus();
  await ctrl("s", true);
  dialog(null);
  await idle();
  assert.ok(await dirty());
  assert.ok(get("logo-restored.stitchos").equals(previous));
  const path = join(dir, "logo-restored.stitchos");
  chmodSync(path, 0o444);
  try {
    await ctrl("s");
    await idle();
    assert.match(await alert(), /Project save failed/);
    assert.ok(await dirty());
    record(
      "read-only destination preserved",
      true,
      get("logo-restored.stitchos").equals(previous),
    );
    await button("Dismiss error");
  } finally {
    chmodSync(path, 0o666);
  }
  writeFileSync(path, get("plain.stitchos"));
  await ctrl("s");
  await waitFor(
    "document.querySelector('.project-question h2')?.textContent==='Project changed on disk'",
  );
  await option("Cancel");
  assert.ok(get("logo-restored.stitchos").equals(get("plain.stitchos")));
  writeFileSync(path, previous);
  await until(
    () =>
      drafts().length === 1 &&
      readFileSync(join(root, drafts()[0])).equals(get("hidden-logo.stitchos")),
    "hidden logo draft",
  );
  record(
    "last good preserved before restart",
    true,
    get("logo-restored.stitchos").equals(previous),
  );
  await evaluate(
    `void window.__TAURI_INTERNALS__.invoke("plugin:window|destroy",{label:"main"})`,
  );
  await sleep(1200);
}
