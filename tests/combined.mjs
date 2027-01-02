// One project through every Phase 03 operation, then old containers and timings.
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { crc32 } from "node:zlib";
import {
  button,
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

// Oriented source pixels of the traced rectangle in combined.jpg.
const corners = [
  [500, 400],
  [1500, 400],
  [1500, 900],
  [500, 900],
];
// Crop (200, 100) 1700 x 1000 px at 85 x 50 mm, centered at (3, -2), turned 30°.
// Written out here so the check does not share code with the editor.
function millimeters([px, py]) {
  const a = (px - 1050) / 20,
    b = (600 - py) / 20;
  const cos = Math.sqrt(3) / 2,
    sin = 0.5;
  return [3 + cos * a - sin * b, -2 + sin * a + cos * b];
}
const orange = [255, 108, 70];

export async function combined({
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
  key,
  idle,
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
  const rendered = (label) =>
    waitFor(
      `document.querySelector('.reference-panel')?.innerText.includes('${label}')`,
    );
  const mode = async (name) => {
    await press(name);
    await ready();
  };
  const set = (label, n) => input(`[aria-label="${label}"]`, n);
  const apply = async (label) => {
    await ready();
    await press("Apply", ".image-confirm button");
    await rendered(label);
  };
  const pick = async (name) => {
    await press("Import Reference Image");
    const confirmed = Number(dialog(name, true));
    await waitFor("!!document.querySelector('.reference-panel')");
    return (await evaluate("Date.now()")) - confirmed;
  };
  const embed = async () => {
    await click(".reference-embed input");
    await waitFor("document.querySelector('.reference-embed input')?.checked");
  };
  const blank = async () => {
    await button("New blank design");
    await waitFor("!!document.querySelector('canvas[aria-label^=Untitled]')");
  };
  const palette = () =>
    evaluate(
      "[...document.querySelectorAll('.output-colors li')].map(li=>li.title)",
    );
  // Landmarks as [x mm, y mm, r, g, b, a], relative to the crop.
  const sample = (px, py) =>
    evaluate(`probe.relative(${(px - 200) / 1700},${(py - 100) / 1000})`);
  const label = "minimum width 5 px";

  async function create() {
    await click('a[href="#viewer"]');
    await waitFor("probe.loads===1 && !!document.querySelector('canvas')");
    await blank();
    const source = get("combined.jpg");
    await pick("combined.jpg");
    assert.equal(
      await evaluate(
        "document.querySelector('.reference-size span').textContent",
      ),
      "2000 × 1200 px",
    );
    await press("Edit Image");
    for (const [name, n] of [
      ["Crop X (px)", 200],
      ["Crop width (px)", 1700],
      ["Crop Y (px)", 100],
      ["Crop height (px)", 1000],
      ["Image width (mm)", 85],
      ["Image center X (mm)", 3],
      ["Image center Y (mm)", -2],
      ["Rotation (degrees)", 30],
    ])
      await set(name, n);
    await button("Fit design");
    await mode("Enhance");
    await input("#noise-method", "median");
    await input("#noise-strength", 100);
    await ready();
    await screenshot("combined-before");
    await mode("Background Removal");
    const [x, y] = await sample(230, 130);
    await world(x, y);
    await ready();
    await input("#background-tolerance", 40);
    await ready();
    await mode("Color Quantization");
    await click("#limit-colors");
    await input("#max-colors", 4);
    await ready();
    const line = await sample(1000, 651);
    await input("#min-color-width", "5");
    await ready();
    const cleaned = await sample(1000, 651);
    const colors = await palette();
    // The thin navy line takes the turquoise around it.
    record(
      "thin line before and after cleanup",
      [true, true],
      [line[3] < 130, cleaned[3] > 180],
      { line, cleaned, colors },
    );
    const distance = (hex, rgb) =>
      Math.hypot(
        ...rgb.map((c, i) => c - parseInt(hex.slice(1 + 2 * i, 3 + 2 * i), 16)),
      );
    const closest = (rgb) =>
      colors.toSorted((a, b) => distance(a, rgb) - distance(b, rgb))[0];
    // Defect P3-1: navy and turquoise shared a color and orange was grey-green.
    const shapes = [[29, 211, 187], [0, 0, 128], orange].map(closest);
    record(
      "shapes keep their own colors",
      [3, true],
      [
        new Set(shapes).size,
        distance(shapes[0], [29, 211, 187]) < 20 &&
          distance(shapes[1], [0, 0, 128]) < 20 &&
          distance(shapes[2], orange) < 20,
      ],
      { shapes },
    );
    await mode("Color Separation");
    const hidden = shapes[2];
    assert.equal((await sample(1720, 650))[5], 255);
    await button(`Visible ${hidden}`);
    await ready();
    const alphas = [];
    for (const point of [
      [230, 130],
      [700, 500],
      [320, 650],
      [1720, 650],
    ])
      alphas.push((await sample(...point))[5]);
    record(
      "background, turquoise, navy and hidden orange",
      [0, 255, 255, 0],
      alphas,
      { colors, hidden },
    );
    await apply(label);
    const errors = [];
    for (const corner of corners) {
      const [a, b] = await sample(...corner);
      const [u, v] = millimeters(corner);
      errors.push(Math.hypot(a - u, b - v));
    }
    record("image landmarks in mm", true, Math.max(...errors) < 0.001, {
      errors,
    });
    await embed();
    assert.ok(await dirty());
    record(
      "image alone cannot be exported",
      true,
      await evaluate("document.querySelector('header .export').disabled"),
    );
    await press("Pen");
    await button("Fit design");
    for (const corner of [...corners, corners[0]])
      await world(...millimeters(corner));
    await rev(1);
    await press("Pan");
    const traced = await evaluate(`(()=>{
      const p=probe.plan,o=p.source.design.layers.flatMap(l=>l.objects);
      const g=o[0].source_geometry;
      return {profile:p.source.profile,objects:o.length,closed:g.closed,ties:p.ties,
        points:(g.points??g.segments.map(s=>s.start)).map(q=>[q.x,q.y])};
    })()`);
    const drift = corners.map((corner, i) => {
      const [u, v] = millimeters(corner);
      return Math.hypot(traced.points[i][0] - u, traced.points[i][1] - v);
    });
    // One CSS pixel is about 0.1 mm at this zoom.
    record(
      "traced shape and lock stitches",
      ["workspace-v2", 1, true, 4, 4, true],
      [
        traced.profile,
        traced.objects,
        traced.closed,
        traced.points.length,
        traced.ties,
        Math.max(...drift) < 0.15,
      ],
      { drift },
    );
    await screenshot("combined-traced");
    await saveAs("combined");
    const saved = get("combined.stitchos");
    const rgb = [1, 3, 5].map((i) => parseInt(hidden.slice(i, i + 2), 16));
    record(
      "version 10 settings",
      [
        [10, 2, 1, 65],
        [2000, 1200, source.length],
        [3, -2, 85],
        [200, 100, 1700, 1000],
        [50, 30],
        4,
        [2, 100],
        [1, 40, 4, 1, ...rgb, 5],
      ],
      [
        [...saved.subarray(8, 12)],
        [12, 16, 20].map((i) => saved.readUInt32LE(i)),
        [24, 32, 40].map((i) => saved.readDoubleLE(i)),
        [52, 54, 56, 58].map((i) => saved.readUInt16LE(i)),
        [60, 68].map((i) => saved.readDoubleLE(i)),
        saved.readUInt32LE(76),
        [...saved.subarray(120, 122)],
        [...saved.subarray(126, 134)],
      ],
    );
    const end = 134 + source.length;
    assert.equal(
      saved.readUInt32LE(48),
      crc32(saved.subarray(52, end), crc32(saved.subarray(0, 48))),
    );
    record("embedded original", true, saved.subarray(134, end).equals(source), {
      bytes: source.length,
    });
    await pair("combined");
    record("saved pixels", true, true, {
      digest: await evaluate("probe.digest()"),
    });
    // Leave an unsaved edit, so the restart offers a recovery copy.
    await press("Select");
    await world(...millimeters([1000, 400]));
    await waitFor("!!document.querySelector('.outlines .chosen')");
    await focus();
    await key("ArrowRight", 39, 8);
    await rev(2);
    await press("Pan");
    let draft;
    await until(() => {
      if (drafts().length !== 1) return false;
      draft = readFileSync(join(root, drafts()[0]));
      return (
        draft.length > end &&
        JSON.parse(draft.subarray(end)).source.design.revision === 2
      );
    }, "combined autosave");
    writeFileSync(join(dir, "draft.stitchos"), draft, { flag: "wx" });
    record(
      "draft keeps settings and original",
      true,
      draft.subarray(52, end).equals(saved.subarray(52, end)),
    );
    assert.ok(get("combined.stitchos").equals(saved));
    const closed = new Promise((resolve) =>
      socket.addEventListener("close", resolve, { once: true }),
    );
    await evaluate(
      'void window.__TAURI_INTERNALS__.invoke("plugin:window|destroy",{label:"main"})',
    );
    await closed;
  }

  async function recover() {
    const { digest } = JSON.parse(get("combined/viewer.json")).find(
      (row) => row.id === "saved pixels",
    );
    await waitFor("!!document.querySelector('.project-question')");
    await option("Recover");
    await rev(2);
    await rendered(label);
    assert.ok(await dirty());
    record("recovered pixels", digest, await evaluate("probe.digest()"));
    await screenshot("combined-recovered");
    await pair("recovered");
    await saveAs("recovered");
    record(
      "recovered project",
      true,
      get("recovered.stitchos").equals(get("draft.stitchos")),
    );
    assert.deepEqual(drafts(), []);
    await file("combined.stitchos");
    await rendered(label);
    record("reopened pixels", digest, await evaluate("probe.digest()"));
    await press("Edit Image");
    const settings = [
      await evaluate(
        `["Crop X (px)","Crop Y (px)","Crop width (px)","Crop height (px)","Image width (mm)","Rotation (degrees)"].map(n=>document.querySelector('[aria-label="'+n+'"]').valueAsNumber)`,
      ),
    ];
    for (const [name, expression] of [
      [
        "Enhance",
        "[document.querySelector('#noise-method').value,document.querySelector('#noise-strength').valueAsNumber]",
      ],
      [
        "Background Removal",
        "document.querySelector('#background-tolerance').valueAsNumber",
      ],
      [
        "Color Quantization",
        "[document.querySelector('#max-colors').valueAsNumber,document.querySelector('#min-color-width').value]",
      ],
      [
        "Color Separation",
        "document.querySelectorAll('.separations li button:first-of-type[aria-pressed=false]').length",
      ],
    ]) {
      await mode(name);
      settings.push(await evaluate(expression));
    }
    record(
      "reopened settings",
      [[200, 100, 1700, 1000, 85, 30], ["median", 100], 40, [4, "5"], 1],
      settings,
    );
    await press("Cancel", ".image-confirm button");
    await rendered(label);
    assert.equal(await dirty(), false);
    await pair("reopened");
    for (const ext of [".dst", ".txt"])
      record(
        "reopened" + ext,
        true,
        get("reopened" + ext).equals(get("combined" + ext)),
      );
    await saveAs("resaved");
    record(
      "resaved project",
      true,
      get("resaved.stitchos").equals(get("combined.stitchos")),
    );
  }

  // Files written by earlier builds, named v1.stitchos to v9.stitchos.
  async function versions() {
    await click('a[href="#viewer"]');
    await waitFor("probe.loads===1 && !!document.querySelector('canvas')");
    const names = readdirSync(dir).filter((n) => /^v\d\.stitchos$/.test(n));
    assert.equal(names.length, 9);
    for (const name of names.sort()) {
      const version = Number(name[1]);
      const before = get(name);
      assert.equal(
        before.subarray(0, 8).toString() === "STITCHOS" ? before[8] : 1,
        version,
      );
      await file(name);
      await idle();
      if (version > 1)
        await waitFor(
          "document.querySelector('.reference-panel') && !document.querySelector('.reference-panel').innerText.includes('Updating')",
        );
      const [warning, panel] = await evaluate(
        "[document.querySelector('.notice')?.innerText??'',document.querySelector('.reference-panel')?.innerText??'']",
      );
      const state = panel
        .split("\n")
        .filter((s) => /applied|minimum|^Crop/.test(s));
      const modified = statSync(join(dir, name)).mtimeMs;
      await focus();
      await ctrl("s");
      await until(() => statSync(join(dir, name)).mtimeMs > modified, "Save");
      await idle();
      record(
        `version ${version} opens and saves`,
        ["", version > 1, true, false],
        [warning, !!panel, get(name).equals(before), await dirty()],
        { bytes: before.length, state },
      );
      await screenshot("open-" + name.slice(0, 2));
      if (version >= 7) await upgrade(name.slice(0, 2), before);
    }
  }

  // The button alone moves a saved limit to the current color rule.
  async function upgrade(name, before) {
    const digest = () => evaluate("probe.digest()");
    const earlier = await digest();
    await press("Edit Image");
    await mode("Color Quantization");
    const notice = () =>
      evaluate("document.body.innerText.includes('earlier color rule')");
    const offered = await notice();
    await press("Keep different colors apart");
    await ready();
    const kept = await notice();
    await press("Apply", ".image-confirm button");
    await waitFor(
      "!document.querySelector('.image-confirm') && !document.querySelector('.reference-panel').innerText.includes('Updating')",
    );
    await saveAs(name + "-upgraded");
    const current = await digest();
    // Version 10 built by hand: absent hidden colors and width become zeros.
    const count = before[8] >= 8 ? before[129] : 0;
    const end = before[8] === 7 ? 129 : 130 + 3 * count + (before[8] - 8);
    const expected = Buffer.concat([
      before.subarray(0, end),
      Buffer.alloc(9 - before[8]),
      before.subarray(end),
    ]);
    expected[8] = 10;
    const original = 131 + 3 * count + before.readUInt32LE(20);
    expected.writeUInt32LE(
      crc32(expected.subarray(52, original), crc32(expected.subarray(0, 48))),
      48,
    );
    record(
      name + " upgrades to version 10 and keeps everything else",
      [true, false, true],
      [offered, kept, get(name + "-upgraded.stitchos").equals(expected)],
      { pixels_changed: current !== earlier },
    );
    await focus();
    await ctrl("z");
    await until(async () => (await digest()) === earlier, "earlier pixels");
    await saveAs(name + "-undone");
    record(
      name + " upgrade is undone exactly",
      true,
      get(name + "-undone.stitchos").equals(before),
    );
    await file(name + "-upgraded.stitchos");
    await until(async () => (await digest()) === current, "upgraded pixels");
    record(name + " upgraded pixels after reopening", current, await digest());
  }

  async function limit() {
    await click('a[href="#viewer"]');
    await waitFor("probe.loads===1 && !!document.querySelector('canvas')");
    await blank();
    const imported = await pick("limit.jpg");
    await press("Edit Image");
    await mode("Background Removal");
    const [x, y] = await evaluate("probe.relative(.05,.05)");
    await world(x, y);
    await ready();
    await input("#background-tolerance", 40);
    await mode("Color Quantization");
    await click("#limit-colors");
    await input("#max-colors", 32);
    await input("#min-color-width", "7");
    await ready();
    await mode("Enhance");
    for (const [name, n] of [
      ["brightness", 0.05],
      ["contrast", 1.1],
      ["saturation", 1.1],
      ["sharpness", 1],
    ])
      await input("#enhance-" + name, n);
    await input("#noise-method", "bilateral");
    await input("#noise-strength", 100);
    await ready();
    // From the field change to the next usable preview, including the debounce.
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
      return Math.round(await evaluate("probe.elapsed"));
    };
    const all = {};
    for (const method of ["bilateral", "median"]) {
      await input("#noise-method", method);
      await ready();
      all[method] = [];
      // Each gamma value repeats decoding and every later operation.
      for (const gamma of [1.1, 1.2, 1.3])
        all[method].push(await time(`probe.input("#enhance-gamma",${gamma});`));
    }
    record(
      "all operations at the pixel limit",
      [768, 1536],
      await evaluate("probe.size"),
      { imported, all },
    );
    await apply("minimum width 7 px");
    await embed();
    const start = performance.now();
    await saveAs("limit");
    const save_as = Math.round(performance.now() - start);
    const confirmed = await file("limit.stitchos");
    await rendered("minimum width 7 px");
    const reopened = (await evaluate("Date.now()")) - confirmed;
    record("largest image saves and reopens", 10, get("limit.stitchos")[8], {
      bytes: get("limit.stitchos").length,
      save_as,
      reopened,
    });
  }

  await {
    combined: create,
    combinedrecover: recover,
    combinedlimit: limit,
    versions,
  }[stage]();
}
