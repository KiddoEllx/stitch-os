// Step 4.1: outlines of one color, measured on the path that the app draws.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { crc32 } from "node:zlib";
import {
  button,
  click,
  dir,
  evaluate,
  record,
  screenshot,
  stage,
  waitFor,
} from "./phase01.mjs";
import { inspectImage } from "./imageEdit.mjs";

// The navy L and its hole in corners.png, in source pixels.
const navy = [
  [10, 5],
  [30, 5],
  [30, 20],
  [45, 20],
  [45, 30],
  [10, 30],
];
const hole = [
  [14, 9],
  [18, 9],
  [18, 13],
  [14, 13],
];
// Crop (5, 2) 50 x 36 px at 100 x 72 mm, centered at (3, -2).
// Written out here so the check does not share code with the editor.
function millimeters([px, py], { angle = 0, flipX = 1, flipY = 1 }) {
  const a = flipX * 2 * (px - 30),
    b = flipY * 2 * (20 - py);
  const cos = Math.cos((angle * Math.PI) / 180),
    sin = Math.sin((angle * Math.PI) / 180);
  return [3 + cos * a - sin * b, -2 + sin * a + cos * b];
}
// Signed area of a ring. A hole runs the other way around.
const shoelace = (ring) =>
  ring.reduce((sum, [x, y], i) => {
    const [u, v] = ring[(i + 1) % ring.length];
    return sum + (x * v - u * y) / 2;
  }, 0);

export async function traceColor({
  dialog,
  press,
  input,
  saveAs,
  dirty,
  get,
  file,
  world,
  pid,
}) {
  await evaluate(`(${inspectImage.toString()})()`);
  const alert = () =>
    evaluate("document.querySelector('[role=alert]')?.innerText??''");
  const ready = async () => {
    await waitFor(
      "!!document.querySelector('.image-confirm .primary:enabled, [role=alert]')",
    );
    assert.equal(await alert(), "");
  };
  const mode = async (name) => {
    await press(name);
    await ready();
  };
  const set = (label, n) => input(`[aria-label="${label}"]`, n);
  const start = async (name) => {
    if (await evaluate("!!document.querySelector('.image-confirm')"))
      await press("Cancel", ".image-confirm button");
    if (await evaluate("!!document.querySelector('.reference-panel')"))
      await press("Remove", ".reference-panel button");
    await press("Import Reference Image");
    dialog(name, true);
    await waitFor("!!document.querySelector('.reference-panel')");
    await press("Edit Image");
  };
  const limit = async (n, width) => {
    await mode("Color Quantization");
    if (!(await evaluate("document.querySelector('#limit-colors').checked")))
      await click("#limit-colors");
    await input("#max-colors", n);
    if (width) await input("#min-color-width", width);
    await ready();
    await mode("Color Separation");
  };
  // Palette with the exact number of source pixels that each color has.
  const layers = () =>
    evaluate(
      `[...document.querySelectorAll('.separations li')].map(li=>({
        hex:li.querySelector('b').innerText,
        pixels:Number(li.querySelector('small').innerText.split(' px')[0].replace(/\\D/g,''))
      }))`,
    );
  const settings = async (area, tolerance) => {
    await input("#trace-minArea", area);
    await input("#trace-tolerance", tolerance);
  };
  const capture = async (name) => {
    await evaluate(
      "[...document.querySelectorAll('.image-editor h4')].at(-1).nextElementSibling.nextElementSibling.scrollIntoView({block:'center'})",
    );
    await screenshot(name);
  };
  const choose = (hex) => input('[aria-label="Color to trace"]', hex);
  const drawn = () =>
    evaluate(
      "document.querySelector('.outlines.trace path')?.getAttribute('d')??null",
    );
  const finished =
    "!!document.querySelector('.trace-result b, .image-editor [role=alert]')";
  const run = async (hex) => {
    await choose(hex);
    await press("Trace color");
    await waitFor(finished);
    assert.equal(await alert(), "");
    const text = await evaluate(
      "document.querySelector('.trace-result').innerText",
    );
    const rings = [...((await drawn()) ?? "").matchAll(/M([^Z]+)Z/g)].map((m) =>
      m[1].split("L").map((p) => p.split(" ").map(Number)),
    );
    const number = (pattern) =>
      Number((text.match(pattern)?.[1] ?? "0").replace(/\D/g, ""));
    const shown = {
      areas: number(/([\d.,\s]+) areas?\b/),
      holes: number(/([\d.,\s]+) holes?\b/),
      points: number(/([\d.,\s]+) points?\b/),
      ignored: number(/([\d.,\s]+) smaller areas? ignored/),
      faint: number(/([\d.,\s]+) pixels? less than half opaque/),
      filled: number(/([\d.,\s]+) tiny holes? filled/),
    };
    assert.equal(rings.length, shown.areas + shown.holes);
    assert.equal(rings.flat().length, shown.points);
    return { hex, rings, text, ...shown };
  };
  // Square millimeters of one source pixel. A new reference is 100 mm wide.
  const pixel = (width) => (100 / width) ** 2;
  const near = (layers, rgb) => {
    const distance = ({ hex }) =>
      Math.hypot(
        ...rgb.map((c, i) => c - parseInt(hex.slice(1 + 2 * i, 3 + 2 * i), 16)),
      );
    return layers.toSorted((a, b) => distance(a) - distance(b))[0];
  };
  const shapes = {
    turquoise: [29, 211, 187],
    navy: [0, 0, 128],
    orange: [255, 108, 70],
  };
  // Areas in source pixels, largest first. Rust sends the exterior of each
  // area before its holes, so a change of direction marks a hole.
  const sizes = ({ rings }, scale) => {
    const areas = [];
    const sign = Math.sign(shoelace(rings[0]));
    for (const ring of rings) {
      const area = (sign * shoelace(ring)) / scale;
      if (area > 0) areas.push(area);
      else areas[areas.length - 1] += area;
    }
    return areas.sort((a, b) => b - a).map((n) => Math.round(n * 100) / 100);
  };
  // Without simplification and a smallest area, nothing may be lost or added.
  const exact = async (name, width) => {
    await settings("0", "0");
    const scale = pixel(width);
    const rows = [];
    for (const { hex, pixels } of await layers()) {
      const result = await run(hex);
      const sum = result.rings.reduce((n, r) => n + shoelace(r), 0);
      const traced = Math.abs(sum) / scale;
      rows.push({
        hex,
        pixels,
        traced: Math.round(traced),
        off: Math.abs(traced - pixels),
        areas: result.areas,
        holes: result.holes,
        points: result.points,
      });
    }
    record(
      name + ": every color keeps its pixels",
      rows.map((r) => r.pixels),
      rows.map((r) => r.traced),
      { rows },
    );
    assert.ok(rows.every((r) => r.off < 0.01));
  };

  await click('a[href="#viewer"]');
  await waitFor("probe.loads===1 && !!document.querySelector('canvas')");
  await file("visible.stitchos");

  // Known corners through crop, size, position, rotation and flips.
  await start("corners.png");
  for (const [name, n] of [
    ["Crop X (px)", 5],
    ["Crop width (px)", 50],
    ["Crop Y (px)", 2],
    ["Crop height (px)", 36],
    ["Image width (mm)", 100],
    ["Image center X (mm)", 3],
    ["Image center Y (mm)", -2],
  ])
    await set(name, n);
  await button("Fit design");
  await limit(4);
  const mark = near(await layers(), shapes.navy);
  assert.equal(mark.pixels, 20 * 25 + 15 * 10 - 16);
  await settings("0", "0");
  const placements = [
    {},
    { angle: 90 },
    { angle: 30 },
    { angle: 30, flipX: -1 },
    { angle: 30, flipX: -1, flipY: -1 },
    { flipY: -1 },
  ];
  let last = { angle: 0, flipX: 1, flipY: 1 };
  for (const placement of placements) {
    const next = { angle: 0, flipX: 1, flipY: 1, ...placement };
    await mode("Transform");
    await set("Rotation (degrees)", next.angle);
    for (const [axis, label] of [
      ["flipX", "Flip horizontal"],
      ["flipY", "Flip vertical"],
    ])
      if (next[axis] !== last[axis]) await press(label);
    last = next;
    await mode("Color Separation");
    assert.equal(await drawn(), null);
    const { rings, areas, holes } = await run(mark.hex);
    const drift = [
      [navy, rings[0]],
      [hole, rings[1]],
    ].map(([corners, ring]) => {
      assert.equal(ring.length, corners.length);
      return Math.max(
        ...corners.map((c) => {
          const [x, y] = millimeters(c, next);
          return Math.min(...ring.map(([u, v]) => Math.hypot(u - x, v - y)));
        }),
      );
    });
    // The same corners on the image that the canvas really drew.
    const image = await evaluate(
      `${JSON.stringify(navy)}.map(([x,y])=>probe.relative((x-5)/50,(y-2)/36).slice(0,2))`,
    );
    const overlay = Math.max(
      ...image.map(([x, y]) =>
        Math.min(...rings[0].map(([u, v]) => Math.hypot(u - x, v - y))),
      ),
    );
    record(
      "corners in mm " + JSON.stringify(placement),
      [1, 1, true, true],
      [areas, holes, Math.max(...drift) < 1e-6, overlay < 1e-3],
      { drift, overlay },
    );
  }
  await capture("trace-corners");

  // Every change drops the outline at once, and returning does not revive it.
  const redo = async () => {
    await run(mark.hex);
    assert.notEqual(await drawn(), null);
  };
  const dropped = [];
  const other = (await layers()).find(({ hex }) => hex !== mark.hex).hex;
  for (const [name, change, back] of [
    [
      "smallest area",
      () => input("#trace-minArea", 2),
      () => input("#trace-minArea", 0),
    ],
    [
      "simplification",
      () => input("#trace-tolerance", 1),
      () => input("#trace-tolerance", 0),
    ],
    ["color", () => choose(other), () => choose(mark.hex)],
    [
      "position",
      async () => {
        await press("Transform");
        await set("Image center X (mm)", 4);
      },
      async () => {
        await press("Transform");
        await set("Image center X (mm)", 3);
      },
    ],
    ["color limit", () => limit(3), () => limit(4)],
  ]) {
    await redo();
    await change();
    await press("Color Separation");
    const after = await drawn();
    await back();
    await mode("Color Separation");
    dropped.push([name, after, await drawn()]);
  }
  record(
    "a changed image, color or setting drops the outline",
    dropped.map(([name]) => [name, null, null]),
    dropped,
  );
  await redo();
  await press("Cancel", ".image-confirm button");
  await waitFor("!document.querySelector('.image-confirm')");
  assert.equal(await drawn(), null);
  assert.equal(await dirty(), false);
  await saveAs("traced");
  record(
    "tracing adds no edit and no saved byte",
    [true, 0],
    [
      get("traced.stitchos").equals(get("visible.stitchos")),
      await evaluate(
        "document.querySelectorAll('header [aria-label^=\"Undo \"]:enabled').length",
      ),
    ],
  );

  // A ring of 60 and 44 px and a bar of 40.5 x 60.3 px with soft edges on
  // transparency. Counting every visible pixel would make both too large.
  await start("soft.png");
  await limit(2);
  await settings("0", "0");
  const [ink, ...others] = await layers();
  assert.deepEqual(others, []);
  const soft = await run(ink.hex);
  const ideal = [40.5 * 60.3, Math.PI * (30 ** 2 - 22 ** 2)];
  const traced = sizes(soft, pixel(200));
  await capture("trace-soft");
  record(
    "soft edges keep the true size",
    [2, 2, true, true, 0],
    [
      soft.areas,
      soft.holes,
      traced.every((n, i) => Math.abs(n / ideal[i] - 1) < 0.03),
      ink.pixels > (ideal[0] + ideal[1]) * 1.03,
      Math.round(ink.pixels - soft.faint - traced[0] - traced[1]),
    ],
    { traced, ideal, visible: ink.pixels, faint: soft.faint },
  );

  // At 50 mm the missing pixel of the bar has 0.0625 mm².
  await mode("Transform");
  await set("Image width (mm)", 50);
  await mode("Color Separation");
  const pinhole = [];
  for (const area of ["0", "1"]) {
    await settings(area, "0");
    const { areas, holes, filled } = await run(ink.hex);
    pinhole.push([areas, holes, filled]);
  }
  await capture("trace-pinhole");
  record(
    "a pinhole is filled and the ring stays open",
    [
      [2, 2, 0],
      [2, 1, 1],
    ],
    pinhole,
  );

  // The logo of defect P3-1.
  await start("logo.png");
  await limit(4);
  const logo = {};
  const examine = async (report, width, name) => {
    const scale = pixel(width);
    for (const [shape, rgb] of Object.entries(shapes)) {
      const { hex } = near(await layers(), rgb);
      await settings("0", "0");
      const areas = sizes(await run(hex), scale);
      await settings("1", "0.1");
      const simple = await run(hex);
      if (shape === "turquoise") await capture(name);
      report[shape] = {
        hex,
        areas: areas.length,
        largest: areas[0],
        extra: areas.slice(1, 21),
        defaults: simple.text.split("\n"),
      };
    }
    return Object.values(report).map(
      ({ largest, extra }) => largest > 5000 && extra.every((n) => n < 1000),
    );
  };
  record(
    "logo at limit 4 has one large area per shape",
    [true, true, true],
    await examine(logo, 1000, "trace-logo"),
    { logo },
  );
  await exact("logo", 1000);
  await limit(4, "3");
  const clean = {};
  await examine(clean, 1000, "trace-logo-clean");
  record(
    "logo with minimum width 3 has one area per shape",
    [1, 1, 1],
    Object.values(clean).map(({ areas }) => areas),
    { clean },
  );

  // The scan of -Combined with its crop. The dark border outside it would need
  // a fifth color, and shares one with navy at this limit.
  await start("combined.jpg");
  for (const [name, n] of [
    ["Crop X (px)", 200],
    ["Crop width (px)", 1700],
    ["Crop Y (px)", 100],
    ["Crop height (px)", 1000],
  ])
    await set(name, n);
  await mode("Enhance");
  await input("#noise-method", "median");
  await input("#noise-strength", 100);
  await ready();
  await limit(4, "5");
  const scan = {};
  record(
    "scan has one large area per shape",
    [true, true, true],
    await examine(scan, 2000, "trace-scan"),
    { scan },
  );

  await start("large.jpg");
  await mode("Background Removal");
  await world(...(await evaluate("probe.relative(.05,.05)")).slice(0, 2));
  await ready();
  await input("#background-tolerance", 24);
  await ready();
  for (const n of [4, 8, 32]) {
    await limit(n);
    await exact("large.jpg at limit " + n, 2400);
  }
  await settings("1", "0.1");
  await run((await layers())[0].hex);
  await capture("trace-large");

  // A project of version 7, made from version 10 by removing its two empty fields.
  await start("logo.png");
  await limit(4);
  await press("Apply", ".image-confirm button");
  await waitFor("!document.querySelector('.image-confirm')");
  await click(".reference-embed input");
  await waitFor("document.querySelector('.reference-embed input')?.checked");
  await saveAs("v10");
  const current = get("v10.stitchos");
  assert.deepEqual([current[8], current[129], current[130]], [10, 0, 0]);
  const earlier = Buffer.concat([
    current.subarray(0, 129),
    current.subarray(131),
  ]);
  earlier[8] = 7;
  earlier.writeUInt32LE(
    crc32(
      earlier.subarray(52, 129 + earlier.readUInt32LE(20)),
      crc32(earlier.subarray(0, 48)),
    ),
    48,
  );
  writeFileSync(join(dir, "v7.stitchos"), earlier, { flag: "wx" });
  await file("v7.stitchos");
  await press("Edit Image");
  await mode("Color Separation");
  const offers = () =>
    evaluate(
      `["Trace color","Use new color rule…","Keep different colors apart"].map(t=>[...document.querySelectorAll('.image-editor button')].some(b=>b.textContent.trim()===t))`,
    );
  const before = await offers();
  await capture("trace-earlier-rule");
  await press("Use new color rule…");
  await ready();
  const after = await offers();
  await press("Cancel", ".image-confirm button");
  await saveAs("v7-kept");
  record(
    "the earlier rule is explained, never switched",
    [[false, true, false], [false, false, true], true],
    [before, after, get("v7-kept.stitchos").equals(earlier)],
  );

  // The largest image. Only the trace may run again after a trace setting.
  await file("visible.stitchos");
  await start("limit.jpg");
  const passes = () => {
    const log = readFileSync(join(dir, stage, "desktop.err.log"), "utf8");
    return ["Denoising", "Masking", "Quantizing"].map(
      (word) => log.split(word + " reference crop").length - 1,
    );
  };
  const memory = (peak) =>
    Math.round(
      Number(
        execFileSync(
          "powershell.exe",
          [
            "-NoProfile",
            "-Command",
            `(Get-Process -Id ${Number(pid)}).${peak ? "PeakWorkingSet64" : "WorkingSet64"}`,
          ],
          { encoding: "utf8" },
        ),
      ) / 1048576,
    );
  // Also the longest gap between two frames while the answer is pending.
  const time = async (action, done) => {
    await evaluate(`void (async()=>{
      probe.elapsed=null;
      const start=performance.now();
      let last=start,gap=0;
      ${action}
      do {
        await new Promise(requestAnimationFrame);
        const now=performance.now();
        gap=Math.max(gap,now-last);
        last=now;
      } while(!(${done}));
      probe.elapsed=[performance.now()-start,gap].map(Math.round);
    })()`);
    await waitFor("probe.elapsed!==null");
    assert.equal(await alert(), "");
    return evaluate("probe.elapsed");
  };
  await limit(8, "3");
  await mode("Enhance");
  const preview = await time(
    'probe.input("#noise-method","bilateral");await Promise.resolve();probe.input("#noise-strength",100);await new Promise(r=>setTimeout(r,50));',
    "document.querySelector('.image-confirm .primary:enabled, [role=alert]')",
  );
  await mode("Color Separation");
  assert.deepEqual(await evaluate("probe.size"), [768, 1536]);
  const counts = (await layers()).sort((a, b) => b.pixels - a.pixels);
  const initial = [passes(), memory(), memory(true)];
  const traces = [];
  for (const [hex, area, tolerance] of [
    [counts[0].hex, 1, 0.1],
    [counts[0].hex, 1, 0.3],
    [counts[0].hex, 20, 0.3],
    [counts[1].hex, 20, 0.3],
    [counts[2].hex, 1, 0.1],
  ]) {
    await choose(hex);
    await settings(area, tolerance);
    const [ms, gap] = await time(
      "[...document.querySelectorAll('.image-editor button')].find(b=>b.textContent.trim()==='Trace color').click();",
      finished,
    );
    traces.push({
      hex,
      area,
      tolerance,
      ms,
      longest_frame_ms: gap,
      result: await evaluate(
        "document.querySelector('.trace-result').innerText",
      ),
    });
  }
  record(
    "trace settings repeat no earlier step at the pixel limit",
    [0, 0, 0],
    passes().map((n, i) => n - initial[0][i]),
    {
      preview_ms: preview,
      traces,
      memory_mib: {
        before: initial[1],
        after: memory(),
        peak_before: initial[2],
        peak_after: memory(true),
      },
    },
  );
  await capture("trace-limit");
  // Leave nothing unsaved, so the window closes without a question.
  await press("Cancel", ".image-confirm button");
  await file("visible.stitchos");
  assert.equal(await dirty(), false);
}
