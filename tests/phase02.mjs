// Native editor audit. The launcher supplies a fresh Tauri identifier and evidence root.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  existsSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
  unlinkSync,
} from "node:fs";
import { basename, join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import {
  dir,
  pid,
  stage,
  socket,
  record,
  until,
  call,
  evaluate,
  waitFor,
  click,
  button,
  screenshot,
  observe,
  canvas,
  seek,
  save,
  viewport,
} from "./phase01.mjs";

const run = basename(dir);
const referenceStage = [
  "embed",
  "portable",
  "draft",
  "boundary",
  "imageedit",
  "imagerecover",
  "enhance",
  "enhancerecover",
  "noise",
  "noiserecover",
  "background",
  "backgroundrecover",
  "quantize",
  "quantizerecover",
  "separate",
  "separaterecover",
  "combined",
  "combinedrecover",
  "combinedlimit",
  "versions",
  "trace",
  "reference",
].includes(stage);
assert.match(
  run,
  referenceStage ? /^reference-[a-f0-9]{32}$/ : /^phase02-[a-f0-9]{32}$/,
);
const profile = join(process.env.LOCALAPPDATA, "app.stitchos." + run);
const root = join(profile, "Recovery");
const drafts = () =>
  existsSync(root) ? readdirSync(root).filter((n) => n.endsWith(".draft")) : [];
const get = (name) => readFileSync(join(dir, name));
const json = (name) => JSON.parse(get(name));
const source = () => evaluate("probe.plan.source");
const focus = () => evaluate("document.querySelector('canvas').focus()");
const dirty = () => evaluate("!!document.querySelector('.unsaved')");
const alert = () =>
  evaluate("document.querySelector('[role=alert]')?.innerText??''");
const idle = () =>
  waitFor(`!!document.querySelector('header [aria-label="Save"]:enabled')`);
const visible = (selector) =>
  waitFor(`!!document.querySelector(${JSON.stringify(selector)})`);
async function press(text, selector = "button") {
  await evaluate(
    `[...document.querySelectorAll(${JSON.stringify(selector)})].find(b=>b.textContent.trim()===${JSON.stringify(text)} && !b.disabled).click()`,
  );
  await sleep(120);
}
const tab = (name) => press(name, "[role=tab]");
const option = (name) => press(name, "dialog button");
async function input(selector, value) {
  await evaluate(
    `probe.input(${JSON.stringify(selector)},${JSON.stringify(value)})`,
  );
  await sleep(100);
}
async function rev(n) {
  await until(
    () =>
      evaluate(
        `probe.plan?.revision===${n} || !!document.querySelector('[role=alert]')`,
      ),
    "revision " + n,
  );
  assert.equal(await alert(), "");
  await idle();
}
async function key(key, vk, modifiers = 0, code = key, repeat = false) {
  for (const type of ["keyDown", "keyUp"])
    await call("Input.dispatchKeyEvent", {
      type,
      key,
      code,
      windowsVirtualKeyCode: vk,
      modifiers,
      autoRepeat: type === "keyDown" && repeat,
    });
  await sleep(120);
}
const letter = (k, mod = 0) =>
  key(k, k.toUpperCase().charCodeAt(0), mod, "Key" + k.toUpperCase());
const ctrl = (k, shift = false) => letter(k, shift ? 10 : 2);
const escape = () => key("Escape", 27);
function dialog(name, open = false) {
  return execFileSync(
    "powershell.exe",
    [
      "-NoProfile",
      "-NonInteractive",
      "-File",
      "tests/phase01-save.ps1",
      "-AppId",
      pid,
      ...(name ? ["-Evidence", dir, "-Name", name] : ["-Cancel"]),
      ...(open ? ["-Open"] : []),
    ],
    { timeout: 35000, stdio: ["ignore", "pipe", "inherit"] },
  );
}
async function file(name, fail = false) {
  const count = await evaluate("probe.loads");
  await ctrl("o");
  const confirmed = Number(dialog(name, true));
  await waitFor(
    `probe.loads>${count} || !!document.querySelector('[role=alert]')`,
  );
  await sleep(250);
  if (!fail) {
    assert.equal(await alert(), "");
    assert.equal(await evaluate("probe.loads"), count + 1);
  }
  return confirmed;
}
async function saveAs(name) {
  await focus();
  await ctrl("s", true);
  dialog(name + ".stitchos");
  await idle();
  await waitFor(
    `document.querySelector('h1').textContent==='${name}.stitchos'`,
  );
  assert.equal(await dirty(), false);
}
async function pair(name) {
  await focus();
  await ctrl("E", true);
  await visible("dialog .export:enabled");
  assert.equal(
    await evaluate("document.querySelector('dialog select').value"),
    "three",
  );
  await save(name + ".dst");
  await save(name + ".txt");
  await button("Close export");
  await waitFor("!document.querySelector('dialog')");
}
async function tap(x, y) {
  for (const type of ["mousePressed", "mouseReleased"])
    await call("Input.dispatchMouseEvent", {
      type,
      x,
      y,
      button: "left",
      buttons: type === "mouseReleased" ? 0 : 1,
      clickCount: 1,
    });
  await sleep(140);
}
async function world(x, y, offset = 0) {
  const p = await evaluate(
    `(()=>{const p=new DOMPoint(${x},${y}).matrixTransform(document.querySelector('.outlines g').getScreenCTM());return [p.x,p.y]})()`,
  );
  await tap(p[0] + offset, p[1] + offset);
}
async function shape(name, params, revision) {
  await input('[aria-label="Shapes"]', name);
  await input('[aria-label="Shape thread"]', 0);
  for (const [k, v] of Object.entries(params))
    await input(".transform-panel input[name=" + k + "]", v);
  await press("Create shape");
  await rev(revision);
}
async function inspector() {
  if (!(await evaluate("!!document.querySelector('aside')")))
    await button("Inspector");
  await visible("aside");
}
async function selectLast() {
  await inspector();
  await tab("Layers");
  await evaluate(
    `Array.from(document.querySelectorAll('aside [aria-label^="Select "]')).at(-1).click()`,
  );
  await tab("Inspector");
  await visible('input[name="Width (mm)"]');
}
async function layout(w, h, dpr) {
  await viewport(w, h, dpr);
  await inspector();
  await focus();
  await key("F1", 112);
  await visible(".shortcut-reference[open]");
  const rects = await evaluate(
    `['aside','canvas','dialog'].map(s=>{const b=document.querySelector(s).getBoundingClientRect();return [b.x,b.y,b.right,b.bottom]})`,
  );
  record(
    "layout " + w,
    true,
    rects.every(
      ([x, y, r, b]) =>
        x >= -1 && y >= -1 && r <= w + 1 && b <= h + 1 && r > x && b > y,
    ),
    { rects, dpr },
  );
  assert.equal(await evaluate("document.activeElement.tagName"), "INPUT");
  await screenshot("keys-" + w);
  await escape();
  assert.equal(await evaluate("document.activeElement.tagName"), "CANVAS");
  await screenshot("editor-" + w);
}
async function create() {
  await key("F1", 112);
  await visible(".shortcut-reference[open]");
  await call("Input.insertText", { text: "فريق" });
  await call("Input.dispatchKeyEvent", {
    type: "keyDown",
    key: "@",
    text: "@",
    windowsVirtualKeyCode: 50,
    code: "Digit2",
    modifiers: 3,
  });
  await call("Input.dispatchKeyEvent", {
    type: "keyUp",
    key: "@",
    windowsVirtualKeyCode: 50,
    code: "Digit2",
    modifiers: 3,
  });
  record(
    "Arabic and simulated AltGr",
    "فريق@",
    await evaluate("document.activeElement.value"),
  );
  await evaluate("document.activeElement.select()");
  await key("Delete", 46);
  record("field Delete", "", await evaluate("document.activeElement.value"));
  await escape();
  await click('a[href="#viewer"]');
  await waitFor("probe.loads===1 && !!document.querySelector('canvas')");
  await inspector();
  await button("New blank design");
  await visible("canvas[aria-label^=Untitled]");
  await idle();
  await shape("Polygon", { sides: 6, x: 0, y: 0, radius: 30, angle: 90 }, 1);
  await shape("Polygon", { sides: 6, x: 0, y: 0, radius: 27, angle: 90 }, 2);
  await shape(
    "Star",
    { x: 0, y: 6, radius: 14, tips: 5, ratio: 0.48, angle: 90 },
    3,
  );
  await selectLast();
  await input('[name="Width (mm)"]', 24);
  await click(".transform-panel .primary");
  await rev(4);
  record(
    "resized width",
    24,
    await evaluate(
      `document.querySelector('[name="Width (mm)"]').valueAsNumber`,
    ),
  );
  const star = (await source()).design.layers[0].objects[2];
  await tab("Properties");
  await input('[name="stitch_length_mm"]', 2);
  await press("Apply");
  await rev(5);
  await tab("Threads");
  await evaluate("document.querySelectorAll('.thread-list button')[1].click()");
  await press("Assign to selection (1)");
  await rev(6);
  const changed = (await source()).design.layers[0].objects[2];
  record(
    "star settings",
    ["A", "B", 2],
    [star.thread_id, changed.thread_id, changed.parameters.stitch_length_mm],
  );
  await tab("Layers");
  await press("New layer");
  await rev(7);
  await tab("Inspector");
  await focus();
  await letter("f");
  await letter("p");
  await input('[aria-label="Pen thread"]', 1);
  await press("Snap");
  await world(-15, -10, 2);
  await world(0, -15, 2);
  await world(15, -10, 2);
  await press("Finish open");
  await rev(8);
  const before = await source();
  const line = before.design.layers[1].objects[0].source_geometry.segments;
  record(
    "snapped chevron",
    [
      { x: -15, y: -10 },
      { x: 0, y: -15 },
      { x: 15, y: -10 },
    ],
    [line[0].start, line[0].end, line[1].end],
  );
  await focus();
  await letter("n");
  await world(0, -15);
  await world(0, -15);
  await press("Smooth");
  await rev(9);
  const final = await source();
  assert.notDeepEqual(final.design.layers, before.design.layers);
  await focus();
  await key("z", 90, 2, "KeyW");
  await rev(8);
  assert.deepEqual(await source(), before);
  await ctrl("y");
  await rev(9);
  assert.deepEqual(await source(), final);
  record(
    "node edit and history",
    "cubic",
    final.design.layers[1].objects[0].source_geometry.segments[0].kind,
  );
  await press("Pan");
  await saveAs("badge");
  await pair("badge");
  const stamp = () => statSync(join(dir, "badge.stitchos")).mtimeMs;
  const first = stamp();
  await focus();
  await ctrl("s");
  await until(() => stamp() > first, "Save");
  await idle();
  const saved = stamp();
  for (let i = 0; i < 3; i++) await key("s", 83, 2, "KeyS", true);
  record("held Save", saved, stamp());
  await letter("p");
  await world(0, 0);
  assert.ok(await dirty());
  await escape();
  record("draft Escape", false, await dirty());
  await letter("v");
  await layout(640, 600, 1);
  await layout(1440, 960, 1.25);
  record("saved recovery cleanup", [], drafts());
}

async function restore() {
  await file("badge.stitchos");
  const original = await source();
  await press("Both");
  await selectLast();
  await focus();
  await key("ArrowRight", 39);
  await rev(10);
  assert.notDeepEqual((await source()).design.layers, original.design.layers);
  assert.ok(await dirty());
  await ctrl("z");
  await rev(9);
  assert.deepEqual(await source(), original);
  record("relaunch edit undo clean", false, await dirty());
  await saveAs("restored");
  await pair("restored");
  for (const ext of ["stitchos", "dst", "txt"]) {
    const bytes = get("badge." + ext);
    record("restored " + ext, true, bytes.equals(get("restored." + ext)), {
      bytes: bytes.length,
    });
  }
  await click("header a");
  await visible(".dashboard");
  await file("mixed.stitchos");
  const mixed = await source();
  record("remount single open", 4, await evaluate("probe.loads"));
  const layers = mixed.design.layers;
  record(
    "mixed order",
    ["last", "one", "fill", "hidden"],
    layers.map((l) => l.id),
  );
  record(
    "mixed settings",
    [3, 90, false, true],
    [
      layers[1].objects[1].source_geometry.guides.length,
      layers[2].objects[0].parameters.angle_deg,
      layers[3].visible,
      layers[3].locked,
    ],
  );
  const [a, b] = mixed.design.palette.threads;
  assert.deepEqual(a.color, b.color);
  assert.notEqual(a.id, b.id);
  await pair("mixed");
  await press("Both");
  await inspector();
  await tab("Layers");
  await screenshot("mixed");
  assert.ok(
    await evaluate(
      `document.querySelector('[aria-label="Select hidden-line"]').disabled`,
    ),
  );
  const revision = mixed.design.revision;
  await button("Actions for last");
  await button("Move down");
  await rev(revision + 1);
  await button("Hide last");
  await rev(revision + 2);
  await button("Lock last");
  await rev(revision + 3);
  assert.ok(
    await evaluate(
      `document.querySelector('[aria-label="Show last"]').disabled`,
    ),
  );
  const edited = (await source()).design.layers[1];
  record(
    "move lock hide",
    ["last", true, false],
    [edited.id, edited.locked, edited.visible],
  );
  await focus();
  for (let i = 2; i >= 0; i--) {
    await ctrl("z");
    await rev(revision + i);
  }
  assert.deepEqual(await source(), mixed);
  await saveAs("mixed-roundtrip");
  assert.ok(get("mixed.stitchos").equals(get("mixed-roundtrip.stitchos")));
  await viewport(1280, 720, 1);
  await file("hole.json");
  record(
    "legacy read-only",
    true,
    await evaluate(
      `!probe.plan.source && document.querySelector('header [aria-label="Save"]').disabled`,
    ),
  );
  await seek(22);
  await canvas(
    "legacy gap travel hidden",
    json("hole.json"),
    json("hole.states.json"),
    22,
  );
  await screenshot("command-22");
  await pair("hole");
  record("legacy DST", true, get("hole.dst").equals(get("hole.expected.dst")));
  await underlay();
}

async function underlay() {
  await file("mixed.stitchos");
  const original = await source();
  const first = original.design.revision;
  const inset = 'aside input[name="EDGE_RUN.inset_mm"]';
  const canApply = () =>
    evaluate(
      `!document.querySelector('.property-actions button[type=submit]').disabled`,
    );
  await press("Both");
  await inspector();
  await tab("Layers");
  await click('aside [aria-label="Select Satin column 2"]');
  await tab("Properties");
  await visible("aside select[name=underlay]");
  record(
    "underlay default",
    ["NONE", 0],
    await evaluate(
      `[document.querySelector('aside select[name=underlay]').value,probe.plan.underlay]`,
    ),
  );
  await input("aside select[name=underlay]", "EDGE_RUN+ZIGZAG");
  await press("Apply");
  await rev(first + 1);
  const added = await source();
  const count = await evaluate("probe.plan.underlay");
  assert.ok(count > 0);
  await screenshot("underlay-properties");
  await input(inset, "0");
  record(
    "invalid inset keeps plan",
    [false, first + 1],
    [await canApply(), await evaluate("probe.plan.revision")],
  );
  await input(inset, "0.7");
  await press("Apply");
  await rev(first + 2);
  const edited = await source();
  assert.notDeepEqual(edited, added);
  await focus();
  await ctrl("z");
  await rev(first + 1);
  assert.deepEqual(await source(), added);
  await ctrl("z");
  await rev(first);
  assert.deepEqual(await source(), original);
  await ctrl("y");
  await rev(first + 1);
  await ctrl("y");
  await rev(first + 2);
  record("underlay undo and redo", true, true, { stitches: count });
  // Recover a copy of the autosaved draft through the native command.
  const copy = crypto.randomUUID();
  const settings = JSON.stringify(edited.design.layers);
  let draft;
  await until(() => {
    if (drafts().length !== 1) return false;
    draft = readFileSync(join(root, drafts()[0]));
    return JSON.parse(draft).source.design.revision === first + 2;
  }, "underlay autosave");
  writeFileSync(join(root, copy + ".draft"), draft, { flag: "wx" });
  const recovered = await evaluate(`(async()=>{
    const data=await window.__TAURI_INTERNALS__.invoke("open_project",{id:"${copy}",recover:true});
    const view=JSON.parse(new TextDecoder().decode(new Uint8Array(data,1)));
    await window.__TAURI_INTERNALS__.invoke("release_project",{id:"${copy}",retire:true,discard:false});
    return {layers:JSON.stringify(view.edit_source.design.layers),roles:view.provenance.map(b=>b.role)};
  })()`);
  unlinkSync(join(root, copy + ".draft"));
  assert.ok(recovered.roles.includes("UNDERLAY"));
  assert.ok(settings.includes('"inset_mm":0.7'));
  record(
    "underlay recovery",
    true,
    recovered.layers.includes('"inset_mm":0.7'),
  );
  await saveAs("underlay");
  await pair("underlay");
  await file("underlay.stitchos");
  assert.deepEqual(await source(), edited);
  await saveAs("underlay-roundtrip");
  record(
    "underlay round trip",
    true,
    get("underlay.stitchos").equals(get("underlay-roundtrip.stitchos")),
  );
}

async function workload() {
  await evaluate("void probe.stop()");
  await evaluate(`(()=>{
    const observer=new PerformanceObserver(list=>{
      for(const entry of list.getEntries()) {
        if(entry.name==="viewer.draw" && entry.detail.k===101000) {
          probe.firstDraw={ms:entry.duration,k:entry.detail.k};
          observer.disconnect();
          break;
        }
      }
    });
    observer.observe({entryTypes:["measure"]});
  })()`);
  const performanceLoad = () =>
    evaluate(
      `(()=>{const t=performance.getEntriesByName('viewer.load').at(-1);return {ms:t.duration,...t.detail}})()`,
    );
  await file("large.stitchos");
  const load = await performanceLoad();
  const draw = await waitFor("probe.firstDraw");
  record(
    "large load",
    100000,
    await evaluate("probe.plan.penetrations.length"),
    { load, draw },
  );
  assert.equal(draw.k, 101000);
  const seeks = [];
  for (const k of [50500, 101000, 50500, 101000, 50500, 101000])
    seeks.push(await seek(k));
  const { usedSize, totalSize } = await call("Runtime.getHeapUsage");
  record("large seeks", 6, seeks.length, { seeks, usedSize, totalSize });
  await press("Both");
  await selectLast();
  await focus();
  // At the exact 4 mm ceiling a fractional X origin needs extra movements
  // (101 per row). Preserve the failed edit as a budget/rollback regression.
  await evaluate("void (probe.beforeNudge=probe.plan)");
  await key("ArrowRight", 39);
  await visible("[role=alert]");
  assert.match(await alert(), /Stitch count exceeds command budget/);
  record(
    "over-budget nudge rolls back",
    true,
    (await evaluate("probe.plan===probe.beforeNudge")) && !(await dirty()),
  );
  await escape();
  await focus();
  await key("ArrowRight", 39, 8);
  await rev(8);
  const edit = await performanceLoad();
  await ctrl("z");
  await rev(7);
  record("large undo clean", false, await dirty(), {
    edit,
    undo: await performanceLoad(),
  });
  const before = get("large.stitchos");
  const stamp = statSync(join(dir, "large.stitchos")).mtimeMs;
  const start = performance.now();
  await ctrl("s");
  await idle();
  const saveMs = performance.now() - start;
  assert.equal(await alert(), "");
  assert.ok(statSync(join(dir, "large.stitchos")).mtimeMs > stamp);
  record("large save", true, before.equals(get("large.stitchos")), { saveMs });
  const exportStart = performance.now();
  await pair("large");
  record("large export", true, get("large.dst").length > 512, {
    exportMs: performance.now() - exportStart,
  });
  record("large cleanup", [], drafts());
}

// The editor never lets an oversized file reach a worker. Use the same authenticated
// command path with a one-byte metadata increment to exercise both write modes.
function observeSnapshot() {
  const post = Worker.prototype.postMessage;
  Worker.prototype.postMessage = function (bytes, ...args) {
    window.probe.snapshot = bytes.slice(0);
    return post.call(this, bytes, ...args);
  };
}
async function checkLimits() {
  await evaluate("(" + observeSnapshot.toString() + ")()");
  const max = 16 * 1024 * 1024;
  for (const [name, delta] of [
    ["below", -1],
    ["exact", 0],
    ["above", 1],
  ]) {
    const path = name + ".stitchos";
    const bytes = get(path);
    assert.equal(bytes.length, max + delta);
    const id = crypto.randomUUID();
    const draft = join(root, id + ".draft");
    if (delta <= 0) {
      const copy = name + "-saved.stitchos";
      const target = join(dir, copy);
      writeFileSync(target, bytes, { flag: "wx" });
      const stamp = statSync(target).mtimeMs;
      await file(copy);
      await focus();
      await ctrl("s");
      await idle();
      assert.equal(await alert(), "");
      assert.ok(statSync(target).mtimeMs > stamp);
      record(
        name + " save",
        true,
        get(name + "-saved.stitchos").equals(bytes),
        { bytes: bytes.length },
      );
    } else {
      await file(path, true);
      assert.match(await alert(), /16 MiB/);
      record(
        "oversized Open keeps exact",
        "exact-saved.stitchos",
        await evaluate("document.querySelector('h1').textContent"),
      );
    }
    const write = (mode) =>
      evaluate(`(async()=>{
      let data=probe.snapshot;
      if (${delta}>0) {
        const text=new TextDecoder().decode(data);
        data=new TextEncoder().encode(text.replace("تطريز","تطريزa"));
      }
      try {
        await window.__TAURI_INTERNALS__.invoke("write_project",data,{headers:{"x-document":"${id}","x-mode":"${mode}"}});
        return "ok";
      } catch(e){return String(e)}
    })()`);
    const release = () =>
      evaluate(
        `window.__TAURI_INTERNALS__.invoke("release_project",{id:"${id}",retire:true,discard:false})`,
      );
    if (delta > 0) {
      // Supply last-good bytes at the test recovery path to detect premature replacement.
      writeFileSync(draft, get("exact.stitchos"), { flag: "wx" });
      for (const mode of ["save", "auto"])
        assert.match(await write(mode), /16 MiB/);
      assert.ok(readFileSync(draft).equals(get("exact.stitchos")));
      assert.ok(get("exact-saved.stitchos").equals(get("exact.stitchos")));
      record(
        "oversized save and auto preserve files",
        max,
        statSync(draft).size,
      );
      writeFileSync(draft, bytes);
    } else {
      assert.equal(await write("auto"), "ok");
      assert.ok(readFileSync(draft).equals(bytes));
      await release();
    }
    const result = await evaluate(`(async()=>{
      try{
        const data=await window.__TAURI_INTERNALS__.invoke("open_project",{id:"${id}",recover:true});
        const a=new Uint8Array(data,1),b=new Uint8Array(probe.snapshot);
        return a.length===b.length && a.every((v,i)=>v===b[i])?"identical":"different";
      }catch(e){return String(e)}
    })()`);
    if (delta > 0) assert.match(result, /16 MiB/);
    record(name + " recovery", delta <= 0, result === "identical", {
      result,
      bytes: statSync(draft).size,
    });
    await release();
    unlinkSync(draft);
  }
}

async function protect() {
  await file("badge.stitchos");
  await saveAs("working");
  const path = join(dir, "working.stitchos");
  const original = get("working.stitchos");
  await press("Both");
  await selectLast();
  await focus();
  await key("ArrowRight", 39);
  await rev(10);
  await ctrl("s");
  await idle();
  assert.equal(await dirty(), false);
  const good = get("working.stitchos");
  assert.ok(!good.equals(original));
  await ctrl("z");
  await rev(9);
  assert.equal(await dirty(), true);
  await ctrl("y");
  await rev(10);
  record("redo to explicit save", false, await dirty());
  await ctrl("z");
  await rev(9);
  await ctrl("s", true);
  dialog(null);
  await idle();
  assert.ok(get("working.stitchos").equals(good));
  record("cancel save retains dirty", true, await dirty());
  const external = get("mixed.stitchos");
  writeFileSync(path, external);
  await ctrl("s");
  await visible(".project-question");
  assert.equal(
    await evaluate("document.querySelector('dialog h2').textContent"),
    "Project changed on disk",
  );
  await option("Cancel");
  record(
    "external modification preserved",
    true,
    get("working.stitchos").equals(external),
  );
  writeFileSync(path, good);
  // Target the titled STITCH OS window found by UI Automation at startup.
  const hwnd = Number(process.argv[6]);
  assert.ok(Number.isInteger(hwnd) && hwnd !== 0);
  execFileSync("powershell.exe", [
    "-NoProfile",
    "-NonInteractive",
    "-Command",
    `Add-Type -AssemblyName UIAutomationClient
     Add-Type -AssemblyName UIAutomationTypes
     $window=[System.Windows.Automation.AutomationElement]::FromHandle([IntPtr]${hwnd})
     if ($window.Current.ProcessId -ne ${Number(pid)} -or $window.Current.Name -ne 'STITCH OS') {throw 'Unexpected close target'}
     $window.GetCurrentPattern([System.Windows.Automation.WindowPattern]::Pattern).Close()`,
  ]);
  await until(
    () => evaluate("!!document.querySelector('.project-question')"),
    "native close guard",
    10000,
  );
  await screenshot("close-guard");
  await option("Cancel");
  record("native close cancel", true, await dirty());
  await until(
    () =>
      drafts().length === 1 &&
      readFileSync(join(root, drafts()[0])).equals(original),
    "last committed autosave",
  );
  assert.ok(get("working.stitchos").equals(good));
  writeFileSync(join(dir, "last-good.stitchos"), good, { flag: "wx" });
  // Leave the valid draft and a partial next temporary file. Destroy only this
  // WebView without running the document's normal save/discard path.
  writeFileSync(
    join(root, `.stitch-${pid}-999999.tmp`),
    good.subarray(0, 127),
    { flag: "wx" },
  );
  record("draft before restart", 1, drafts().length);
  await evaluate(
    `void window.__TAURI_INTERNALS__.invoke("plugin:window|destroy",{label:"main"})`,
  );
  await sleep(1200);
}

async function recover() {
  await visible(".project-question");
  await screenshot("recovery");
  await option("Recover");
  await rev(9);
  assert.ok(await dirty());
  await focus();
  await ctrl("s");
  dialog(null);
  await idle();
  assert.ok(await dirty());
  record(
    "recovered draft retained",
    true,
    readFileSync(join(root, drafts()[0])).equals(get("badge.stitchos")),
  );
  await click("header a");
  await visible(".project-question");
  await option("Discard");
  await visible(".dashboard");
  record("explicit discard", [], drafts());
  record(
    "last good unchanged",
    true,
    get("working.stitchos").equals(get("last-good.stitchos")),
  );
}

try {
  await viewport(1440, 960, 1.25);
  await waitFor('document.body.innerText.split("Connected").length===3');
  assert.ok(existsSync(profile), "Missing isolated application data directory");
  await evaluate("(" + observe.toString() + ")()");
  if (stage === "create") await create();
  else if (stage === "restore") await restore();
  else if (stage === "workload") await workload();
  else if (stage === "limits") await checkLimits();
  else if (stage === "protect") await protect();
  else if (stage === "recover") await recover();
  else if (stage === "reference") {
    const { trace } = await import("./reference.mjs");
    await trace({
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
    });
  } else if (
    [
      "imageedit",
      "imagerecover",
      "enhance",
      "enhancerecover",
      "noise",
      "noiserecover",
      "background",
      "backgroundrecover",
      "quantize",
      "quantizerecover",
      "separate",
      "separaterecover",
    ].includes(stage)
  ) {
    const runImageTest =
      stage.startsWith("quantize") || stage.startsWith("separate")
        ? (await import("./quantize.mjs")).quantize
        : stage.startsWith("background")
          ? (await import("./background.mjs")).background
          : stage.startsWith("noise")
            ? (await import("./noise.mjs")).noise
            : stage.startsWith("enhance")
              ? (await import("./enhance.mjs")).enhance
              : (await import("./imageEdit.mjs")).imageEdit;
    await runImageTest({
      world,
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
    });
  } else if (stage.startsWith("combined") || stage === "versions") {
    const { combined } = await import("./combined.mjs");
    await combined({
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
      option,
      drafts,
      root,
    });
  } else if (stage === "trace") {
    const { traceColor } = await import("./trace.mjs");
    await traceColor({
      dialog,
      press,
      input,
      world,
      saveAs,
      dirty,
      get,
      file,
      pid,
    });
  } else if (referenceStage) {
    const { portable } = await import("./portable.mjs");
    await portable({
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
    });
  } else throw Error("Unknown stage");
} catch (e) {
  console.log(await evaluate("document.body.innerText.slice(0,2000)"));
  await screenshot(stage + "-failure");
  if (await evaluate("!!document.querySelector('dialog')")) await escape();
  if (await evaluate("!!document.querySelector('.image-editor')"))
    await press("Cancel", ".image-editor button");
  if (await dirty()) {
    await click("header a");
    await sleep(300);
    if (await evaluate("!!document.querySelector('.project-question')"))
      await option("Discard");
  }
  throw e;
} finally {
  socket.close();
}
