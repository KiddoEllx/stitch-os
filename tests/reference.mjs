import assert from "node:assert/strict";
import {
  button,
  call,
  click,
  evaluate,
  record,
  screenshot,
  viewport,
  waitFor,
} from "./phase01.mjs";

// Observe the image passed to Canvas and compare its rectangle to the SVG camera.
export function watchRaster() {
  const proto = CanvasRenderingContext2D.prototype;
  const draw = proto.drawImage;
  proto.drawImage = function (bitmap, x, y, w, h) {
    const result = draw.apply(this, arguments);
    if (this.canvas.matches(".surface canvas")) {
      const at = Date.now();
      const sample = document.createElement("canvas");
      sample.width = 12;
      sample.height = 6;
      const c = sample.getContext("2d");
      draw.call(c, bitmap, 0, 0, 12, 6);
      probe.image = {
        x,
        y,
        w,
        h,
        at,
        topRight: [...c.getImageData(11, 0, 1, 1).data],
        opacity: this.globalAlpha,
      };
    }
    return result;
  };
  probe.aligned = (cx, cy, width) => {
    const { x, y, w, h } = probe.image;
    const m = document.querySelector(".outlines g").getCTM();
    return [
      x + w / 2 - m.e - m.a * cx,
      y + h / 2 - m.f - m.d * cy,
      w - m.a * width,
      h + (m.d * width) / 2,
    ].every((n) => Math.abs(n) < 0.001);
  };
}

export async function trace({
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
}) {
  await click('a[href="#viewer"]');
  await waitFor("probe.loads===1 && !!document.querySelector('canvas')");
  await button("New blank design");
  await waitFor("!!document.querySelector('canvas[aria-label^=Untitled]')");
  await evaluate(`(${watchRaster.toString()})()`);
  const blank = await evaluate("probe.loads");
  const original = get("flight.png");
  const jpeg = get("oriented.jpg");
  async function pick(name) {
    await press("Import Reference Image");
    const start = Number(dialog(name, true));
    await waitFor(
      "!!document.querySelector('.reference-import button[title]')",
    );
    if (!name || name === "broken.png" || name === "oversized.png") return;
    assert.equal(
      await evaluate("document.querySelector('[role=alert]')?.innerText??''"),
      "",
    );
    const image = await evaluate("probe.image");
    record(
      name,
      "1200 × 600 px",
      await evaluate(
        "document.querySelector('.reference-size span').textContent",
      ),
      { ...image, import_ms: image.at - start },
    );
    return image;
  }
  async function mm(label, value) {
    const selector = `[aria-label="Reference ${label} (mm)"]`;
    await evaluate(`document.querySelector('${selector}').focus()`);
    await input(selector, value);
    await evaluate("document.activeElement.blur()");
  }
  const rotated = await pick("oriented.jpg");
  assert.ok(rotated.topRight[0] > 240 && rotated.topRight[2] < 20);
  await screenshot("oriented");
  const logo = await pick("flight.png");
  assert.equal(logo.topRight[3], 0);
  await mm("Width", 60);
  await mm("Center X", 7);
  await mm("Center Y", 4);
  await input(".reference-opacity input", 85);
  await button("Zoom in");
  await viewport(1280, 850, 1);
  await waitFor("probe.aligned(7,4,60)");
  await press("Pan");
  const before = await evaluate("probe.image.x");
  for (const [type, x, y] of [
    ["mousePressed", 350, 400],
    ["mouseMoved", 382, 416],
    ["mouseReleased", 382, 416],
  ]) {
    await call("Input.dispatchMouseEvent", {
      type,
      x,
      y,
      button: "left",
      buttons: type === "mouseReleased" ? 0 : 1,
      clickCount: 1,
    });
  }
  await waitFor(
    `Math.abs(probe.image.x-(${before})-32)<0.01 && probe.aligned(7,4,60)`,
  );
  await evaluate(`document.querySelector(".divider").focus()`);
  for (const type of ["keyDown", "keyUp"])
    await call("Input.dispatchKeyEvent", {
      type,
      key: "ArrowLeft",
      code: "ArrowLeft",
      windowsVirtualKeyCode: 37,
    });
  await waitFor(
    `document.querySelector(".divider").getAttribute("aria-valuenow")==="304" && probe.aligned(7,4,60)`,
  );
  record(
    "pan, zoom, inspector resize and DPI",
    true,
    await evaluate("probe.aligned(7,4,60) && probe.image.opacity===0.85"),
  );
  await button("Reset inspector width");
  await press("Design outlines");
  await press("Reset placement");
  await waitFor("probe.aligned(0,0,100)");
  await mm("Width", 60);
  await button("Fit design");
  await viewport(1440, 960, 1.25);
  await press("Both");
  record(
    "60 × 30 mm",
    true,
    await evaluate(
      "probe.aligned(0,0,60) && document.querySelector('.reference-height').innerText.includes('30 mm')",
    ),
  );
  await pick(null);
  await pick("oversized.png");
  assert.match(
    await evaluate(
      "document.querySelector('.reference-import [role=alert]').innerText",
    ),
    /8 MiB/,
  );
  await pick("broken.png");
  assert.match(
    await evaluate(
      "document.querySelector('.reference-import [role=alert]').innerText",
    ),
    /damage/,
  );
  await press("Dismiss");
  record(
    "blank unchanged after cancel and failure",
    [blank, false, true, true],
    [
      await evaluate("probe.loads"),
      await dirty(),
      await evaluate("document.querySelector('header .export').disabled"),
      await evaluate("probe.aligned(0,0,60) && probe.image.topRight[3]===0"),
    ],
  );
  await press("Pen");
  await press("Snap");
  await input(".path-options input", 2.5);
  // Restore the tracing viewport after the native error dialogs and Pen toolbar.
  await button("Fit design");
  await waitFor(
    "probe.aligned(0,0,60) && probe.image.w <= document.querySelector('.surface canvas').clientWidth",
  );
  await world(-10, 0);
  await world(10, 0);
  await press("Finish open");
  await rev(1);
  record(
    "Pen trace",
    // 8 pitch stitches plus a two-stitch tie at each end (workspace-v2 default).
    [12, 4, 2.5, -10, 10],
    await evaluate(`(()=>{
    const p=probe.plan, o=p.source.design.layers[0].objects[0], s=o.source_geometry.segments[0];
    return [p.penetrations.length,p.ties,o.parameters.stitch_length_mm,s.start.x,s.end.x];
  })()`),
  );
  const ties = () =>
    evaluate(
      `[probe.plan.source.profile,probe.plan.penetrations.length,probe.plan.ties,document.querySelector('[role=switch]').checked]`,
    );
  await click("[role=switch]");
  await rev(2);
  record("lock stitches off", ["workspace-v1", 8, 0, false], await ties());
  await button("Undo Turn off lock stitches");
  await rev(1);
  record("lock stitches undo", ["workspace-v2", 12, 4, true], await ties());
  await button("Points");
  await screenshot("trace-both");
  await press("Select");
  await world(0, 0);
  await waitFor(`!!document.querySelector('.outlines .chosen')`);
  await press("Pan");
  await press("Stitches");
  await evaluate("probe.image=null");
  await button("Zoom in");
  assert.equal(await evaluate("probe.image"), null);
  await press("Both");
  await button("Fit design");
  await waitFor("probe.image && probe.aligned(0,0,60)");
  await saveAs("visible");
  const loads = await evaluate("probe.loads");
  await pair("visible");
  await button("Hide reference");
  await waitFor(`!!document.querySelector('[aria-label="Show reference"]')`);
  await pair("hidden");
  await button("Remove reference");
  await waitFor("!document.querySelector('.reference-panel')");
  await pair("removed");
  record(
    "no regeneration or dirty state",
    [loads, false],
    [await evaluate("probe.loads"), await dirty()],
  );
  await saveAs("removed");
  for (const ext of ["dst", "txt", "stitchos"]) {
    const data = get("visible." + ext);
    if (ext !== "stitchos") assert.deepEqual(get("hidden." + ext), data);
    record("identical " + ext, true, get("removed." + ext).equals(data), {
      bytes: data.length,
    });
  }
  await pick("flight.png");
  await file("visible.stitchos");
  record(
    "reopened without reference",
    false,
    await evaluate("!!document.querySelector('.reference-panel')"),
  );
  assert.deepEqual(original, get("flight.png"));
  assert.deepEqual(jpeg, get("oriented.jpg"));
}
