import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { crc32 } from "node:zlib";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import {
  button,
  call,
  click,
  evaluate,
  record,
  screenshot,
  stage,
  until,
  viewport,
  waitFor,
} from "./phase01.mjs";

// Observe the actual bitmap, source rectangle and backing-store matrix.
// The SVG camera is an independent route back to millimeters.
export function inspectImage() {
  const proto = CanvasRenderingContext2D.prototype;
  const draw = proto.drawImage;
  proto.drawImage = function (bitmap, ...args) {
    const result = draw.call(this, bitmap, ...args);
    if (!this.canvas.matches(".surface canvas")) return result;
    const { width: w, height: h } = bitmap;
    const [sx, sy, sw, sh, x, y, dw, dh] =
      args.length === 4 ? [0, 0, w, h, ...args] : args;
    const matrix = this.getTransform(),
      canvas = this.canvas;
    const sample = document.createElement("canvas");
    sample.width = w;
    sample.height = h;
    const context = sample.getContext("2d");
    draw.call(context, bitmap, 0, 0);
    probe.size = [w, h];
    probe.placement = [
      matrix.a,
      matrix.b,
      matrix.c,
      matrix.d,
      matrix.e,
      matrix.f,
      x,
      y,
      dw,
      dh,
      this.globalAlpha,
    ];
    probe.relative = (a, b) =>
      probe.landmark(((sx + sw * a) * 1200) / w, ((sy + sh * b) * 600) / h);
    // Count pixels that are not fully transparent in a relative rectangle.
    probe.opaque = (a, b, c, d) => {
      const left = Math.round(sx + sw * a),
        top = Math.round(sy + sh * b);
      const { data } = context.getImageData(
        left,
        top,
        Math.round(sx + sw * c) - left,
        Math.round(sy + sh * d) - top,
      );
      let count = 0;
      for (let i = 3; i < data.length; i += 4) if (data[i]) count++;
      return count;
    };
    // Identify every pixel of the processed bitmap. Always read it on the CPU:
    // Chromium moves a canvas there after a few reads, and the GPU rounds some
    // partly transparent pixels differently by one level.
    probe.digest = async () => {
      const copy = document.createElement("canvas");
      copy.width = w;
      copy.height = h;
      const exact = copy.getContext("2d", { willReadFrequently: true });
      draw.call(exact, bitmap, 0, 0);
      const { data } = exact.getImageData(0, 0, w, h);
      const hash = await crypto.subtle.digest("SHA-256", data);
      return Array.from(new Uint8Array(hash), (n) =>
        n.toString(16).padStart(2, "0"),
      ).join("");
    };
    probe.landmark = (u, v) => {
      const px = (u * w) / 1200,
        py = (v * h) / 600;
      const target = new DOMPoint(
        x + ((px - sx) * dw) / sw,
        y + ((py - sy) * dh) / sh,
      ).matrixTransform(matrix);
      const rect = canvas.getBoundingClientRect();
      const css = new DOMPoint(
        (target.x * rect.width) / canvas.width,
        (target.y * rect.height) / canvas.height,
      );
      const world = css.matrixTransform(
        document.querySelector(".outlines g").getCTM().inverse(),
      );
      return [world.x, world.y, ...context.getImageData(px, py, 1, 1).data];
    };
    probe.alignment = () => {
      const handles = [...document.querySelectorAll(".image-frame rect")];
      const rect = canvas.getBoundingClientRect();
      return [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ].map(([a, b], i) => {
        const p = new DOMPoint(x + a * dw, y + b * dh).matrixTransform(matrix);
        const handle = handles[i * 2].getBoundingClientRect();
        return Math.hypot(
          handle.left +
            handle.width / 2 -
            rect.left -
            (p.x * rect.width) / canvas.width,
          handle.top +
            handle.height / 2 -
            rect.top -
            (p.y * rect.height) / canvas.height,
        );
      });
    };
    return result;
  };
}
async function drag(from, to) {
  const [start, end] =
    await evaluate(`(${JSON.stringify([from, to])}).map(([x,y])=>{
    const p=new DOMPoint(x,y).matrixTransform(document.querySelector(".outlines g").getScreenCTM());
    return {x:p.x,y:p.y}
  })`);
  for (const [type, p] of [
    ["mousePressed", start],
    ["mouseMoved", end],
    ["mouseReleased", end],
  ]) {
    await call("Input.dispatchMouseEvent", {
      type,
      ...p,
      button: "left",
      buttons: type === "mouseReleased" ? 0 : 1,
      clickCount: 1,
    });
    await sleep(100);
  }
}
export async function imageEdit({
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
  const start = () => press("Edit Image");
  const set = (label, n) => input(`[aria-label="${label}"]`, n);
  const read = (label) =>
    evaluate(`document.querySelector('[aria-label="${label}"]').valueAsNumber`);
  const apply = async () => {
    await press("Apply", ".image-editor button");
    await waitFor("!!document.querySelector('.reference-panel')");
  };
  const undo = async () => {
    await focus();
    await ctrl("z");
  };
  const check = async (name, x, y, jpeg = false) => {
    const [a, b, r, g, blue, alpha] = await evaluate(
      jpeg ? "probe.landmark(1100,80)" : "probe.landmark(600,135)",
    );
    assert.ok(r > 230 && g < 130 && blue < 100 && alpha === 255);
    record(name, true, Math.hypot(a - x, b - y) < 0.001, {
      expected_mm: [x, y],
      actual_mm: [a, b],
      rgba: [r, g, blue, alpha],
    });
  };
  const align = async (name) => {
    const errors = await evaluate("probe.alignment()");
    record(
      name,
      true,
      errors.every((e) => e < 0.01),
      { errors_css_px: errors },
    );
  };
  const compare = async (name) => {
    await pair(name);
    for (const ext of [".dst", ".txt"])
      assert.ok(get(name + ext).equals(get("visible" + ext)));
  };
  const pick = async (name) => {
    await press("Import Reference Image");
    dialog(name, true);
    await waitFor(
      "!!document.querySelector('.reference-import button[title]')",
    );
    const field = '[aria-label="Reference Width (mm)"]';
    await evaluate(`document.querySelector('${field}').focus()`);
    await input(field, 60);
    await evaluate("document.activeElement.blur()");
    await input(".reference-opacity input", 65);
  };
  const verify = async (name, source) => {
    await saveAs(name);
    const data = get(name + ".stitchos"),
      original = get(source);
    assert.equal(data[8], 3);
    const jpeg = source.endsWith(".jpg");
    assert.deepEqual(
      [52, 54, 56, 58].map((offset) => data.readUInt16LE(offset)),
      jpeg ? [400, 0, 2000, 1200] : [300, 0, 900, 600],
    );
    assert.equal(data.readDoubleLE(60), 30);
    assert.equal(data.readDoubleLE(68), jpeg ? -90 : 27);
    assert.equal(data.readUInt32LE(76), jpeg ? 4 : 5);
    assert.equal(
      data.readUInt32LE(48),
      crc32(
        data.subarray(52, 80 + original.length),
        crc32(data.subarray(0, 48)),
      ),
    );
    assert.ok(data.subarray(80, 80 + original.length).equals(original));
    assert.ok(
      data.subarray(80 + original.length).equals(get("visible.stitchos")),
    );
    record(
      name + " original and workspace",
      80 + original.length + get("visible.stitchos").length,
      data.length,
    );
  };
  const rad = (27 * Math.PI) / 180;
  // Horizontal reflection about (5,0): logo landmark (-5,8.25) becomes (5,8.25).
  const rotated = [
    5 + 5 * Math.cos(rad) - 8.25 * Math.sin(rad),
    5 * Math.sin(rad) + 8.25 * Math.cos(rad),
  ];
  if (stage === "imagerecover") {
    await waitFor("!!document.querySelector('.project-question')");
    await option("Recover");
    await rev(1);
    assert.ok(await dirty());
    await check("recovered rotated JPEG", 16, -20, true);
    await saveAs("rescued");
    assert.ok(get("rescued.stitchos").equals(get("photo-edit.stitchos")));
    await file("transformed.stitchos");
    await check("reopened rotated logo", ...rotated);
    await compare("reopened-logo");
    await press("Design outlines");
    await start();
    await align("reopened handles");
    await press("Reset Crop");
    await check("revealed original after restart", ...rotated);
    await press("Reset Transform");
    await check("reset landmark", 0, 13.75);
    await press("Cancel", ".image-editor button");
    await check("cancel restores logo", ...rotated);
    await press("Both");
    assert.equal(await dirty(), false);
    await file("photo-edit.stitchos");
    await check("reopened EXIF once", 16, -20, true);
    assert.deepEqual(await evaluate("probe.size"), [1536, 768]);
    await screenshot("jpeg-reopened");
    await compare("reopened-photo");
    return;
  }
  await click('a[href="#viewer"]');
  await waitFor("probe.loads===1 && !!document.querySelector('canvas')");
  await file("visible.stitchos");
  await pick("flight.png");
  await start();
  await set("Crop X (px)", 200);
  assert.ok(
    await evaluate(
      "document.querySelector('.image-confirm .primary').disabled",
    ),
  );
  await set("Crop width (px)", 1000);
  await apply();
  assert.equal(await dirty(), false);
  await check("session crop", 0, 8.25);
  await start();
  await press("Reset Crop");
  await apply();
  await click(".reference-embed input");
  await waitFor("document.querySelector('.reference-embed input').checked");
  await saveAs("prior");
  assert.equal(get("prior.stitchos")[8], 2);
  await file("prior.stitchos");
  const count = await evaluate("probe.loads");
  await press("Pen");
  await button("Zoom area");
  await start();
  assert.ok(
    await evaluate(
      `document.querySelector('[aria-label="Zoom area"]').disabled`,
    ),
  );
  await drag([-30, 0], [-20, 0]);
  const fields = [
    "Crop X (px)",
    "Crop width (px)",
    "Crop height (px)",
    "Image width (mm)",
    "Image height (mm)",
    "Image center X (mm)",
    "Image center Y (mm)",
  ];
  record(
    "left edge crop",
    [200, 1000, 600, 50, 30, 5, 0],
    await Promise.all(fields.map(read)),
  );
  await check("retained logo", 0, 8.25);
  await align("crop 125%");
  await screenshot("crop-both");
  await button("Rotate +90°");
  await button("Fit design");
  await waitFor(
    "document.querySelector('.image-bounds').textContent.includes('30 × 50 mm')",
  );
  await check("quarter turn", -3.25, -5);
  await press("Flip horizontal");
  await check("horizontal flip", -3.25, 5);
  await press("Flip vertical");
  await check("vertical flip", 13.25, 5);
  await press("Flip vertical");
  await set("Rotation (degrees)", 27);
  await check("arbitrary rotation", ...rotated);
  await set("Crop width (px)", 900);
  await set("Crop X (px)", 300);
  await check("crop after rotation and flip", ...rotated);
  await viewport(1280, 850, 1);
  await button("Zoom in");
  await align("rotated zoom 100%");
  await viewport(1440, 960, 1.25);
  await button("Fit design");
  await press("Transform");
  await align("rotated fit 125%");
  await screenshot("transformed-both");
  await apply();
  await undo();
  await check("single undo", 0, 8.25);
  assert.equal(await dirty(), false);
  await ctrl("y");
  await check("single redo", ...rotated);
  assert.equal(await evaluate("probe.loads"), count);
  await verify("transformed", "flight.png");
  await compare("transformed");
  await start();
  await press("Reset Crop");
  await press("Reset Transform");
  await set("Image width (mm)", 60);
  await press("Transform");
  await button("Fit design");
  await drag([30, 0], [24, 0]);
  assert.ok(Math.abs((await read("Image width (mm)")) - 54) < 0.1);
  assert.ok(Math.abs((await read("Image height (mm)")) - 27) < 0.1);
  await drag([0, 0], [3, 4]);
  assert.ok(Math.abs((await read("Image center Y (mm)")) - 4) < 0.1);
  await click(".image-lock input");
  await set("Image height (mm)", 18);
  assert.ok(Math.abs((await read("Image width (mm)")) - 54) < 0.1);
  await focus();
  await escape();
  await button("Fit design");
  await check("cancel resize and move", ...rotated);
  assert.equal(await dirty(), false);
  await pick("large.jpg");
  assert.deepEqual(await evaluate("probe.size"), [1536, 768]);
  await check("downscaled EXIF original", 25, 11, true);
  await start();
  await set("Crop X (px)", 400);
  await set("Crop width (px)", 2000);
  await button("Rotate −90°");
  await check("downscaled EXIF transformed", 16, -20, true);
  await apply();
  await verify("photo-edit", "large.jpg");
  await compare("photo-edit");
  await undo();
  await ctrl("y");
  assert.equal(await dirty(), false);
  await file("transformed.stitchos");
  await pick("large.jpg");
  await start();
  await set("Crop X (px)", 400);
  await set("Crop width (px)", 2000);
  await button("Rotate −90°");
  await apply();
  await until(
    () =>
      drafts().length === 1 &&
      readFileSync(join(root, drafts()[0])).equals(get("photo-edit.stitchos")),
    "transformed recovery",
  );
  await evaluate(
    `void window.__TAURI_INTERNALS__.invoke("plugin:window|destroy",{label:"main"})`,
  );
  await sleep(1200);
}
