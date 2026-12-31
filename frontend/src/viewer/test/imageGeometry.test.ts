import { expect, it, vi } from "vitest";
import { screen, world, fit } from "../draw";
import {
  fullCrop,
  imageBounds,
  imageGesture,
  mapping,
  pickBackground,
  suspended,
  recrop,
  resetTransform,
  resizeImage,
  validView,
  view,
} from "../imageGeometry";
import { editField, type ImageDraft } from "../ImageEditor";
import { paintReference, referenceKey } from "../reference";
import type { Point } from "../replay";

const logo = view({
  raster: {
    pixelsWide: 1200,
    pixelsHigh: 600,
    format: 1,
    id: "logo",
    bitmap: { width: 1200, height: 600 } as ImageBitmap,
    original: new Blob(),
  },
  x: 0,
  y: 0,
  width: 60,
  visible: true,
  opacity: 40,
});
const trimmed = { left: 200, top: 0, width: 1000, height: 600 };
const close = (a: Point, b: Point) => {
  expect(a.x).toBeCloseTo(b.x, 9);
  expect(a.y).toBeCloseTo(b.y, 9);
};

it("removes only the left 10 mm, then rotates around the visible center", () => {
  const crop = recrop(logo, trimmed);
  expect(crop).toMatchObject({ width: 50, height: 30, x: 5, y: 0 });
  expect(imageBounds(crop)).toEqual({
    left: -20,
    right: 30,
    bottom: -15,
    top: 15,
  });
  const turned = { ...crop, angle: 90 };
  const bounds = imageBounds(turned);
  expect(bounds.right - bounds.left).toBeCloseTo(30);
  expect(bounds.top - bounds.bottom).toBeCloseTo(50);
  close(mapping(turned).at(0.5, 0.5), { x: 5, y: 0 });
  close(mapping(turned).toWorld(1100, 80), { x: -6, y: 20 });
  expect(turned.raster).toBe(logo.raster);
});

it.each([0, 90, -90, 37.625, -173])(
  "preserves retained landmarks and inverse handles at %s degrees",
  (angle) => {
    for (const flipX of [true, false])
      for (const flipY of [true, false]) {
        const base = {
          ...logo,
          angle,
          flipX,
          flipY,
          height: 45,
          locked: false,
          x: 7,
          y: -3,
        };
        const transform = mapping(base);
        const landmark = transform.toWorld(917, 146);
        const c = fit(imageBounds(base), 823.75, 517.5);
        const from = world(
          screen(transform.at(0, 0), c, 823.75, 517.5),
          c,
          823.75,
          517.5,
        );
        const crop = imageGesture(base, "Crop", from, c.scale)!(
          transform.toWorld(200, 70),
        );
        expect(crop.crop).toEqual({
          left: 200,
          top: 70,
          width: 1000,
          height: 530,
        });
        close(mapping(crop).toWorld(917, 146), landmark);
        const zoomed = { ...c, scale: c.scale * 3.5 };
        const cursor = screen(
          mapping(crop).toWorld(917.8, 146.2),
          zoomed,
          824,
          518,
        );
        const removal = pickBackground(crop, world(cursor, zoomed, 824, 518))!;
        expect(removal).toEqual({
          x: 917,
          y: 146,
          mode: "connected",
          tolerance: 0,
        });
        expect(
          pickBackground(crop, transform.toWorld(199.9, 140)),
        ).toBeUndefined();
        const cut = recrop({ ...crop, removal }, { ...crop.crop, width: 500 });
        expect(suspended(cut)).toBe(true);
        expect(suspended(recrop(cut, crop.crop))).toBe(false);
        close(mapping(crop).toPixel(landmark), { x: 917, y: 146 });
        const expanded = recrop(crop, fullCrop(crop));
        close(mapping(expanded).toWorld(917, 146), landmark);
        close(expanded, base);
        const reset = resetTransform(crop);
        expect(reset).toMatchObject({
          crop: crop.crop,
          angle: 0,
          flipX: false,
          flipY: false,
          x: 0,
          y: 0,
          width: 100,
          locked: true,
        });
        const drag = imageGesture(
          base,
          "Transform",
          transform.at(1, 1),
          c.scale,
        )!;
        const changed = drag(transform.at(1.5, 1.25));
        close(mapping(changed).at(0, 0), transform.at(0, 0));
        expect(changed.width).toBeCloseTo(90);
        expect(changed.height).toBeCloseTo(56.25);
      }
  },
);
it("locks the visible ratio, moves freely and rejects invalid crop or dimensions", () => {
  const crop = recrop(logo, trimmed);
  expect(resizeImage(crop, "height", 15).width).toBe(25);
  expect(resizeImage({ ...crop, locked: false }, "height", 15).width).toBe(50);
  const resize = imageGesture(crop, "Transform", mapping(crop).at(0, 0.5), 10)!;
  const scaled = resize({ x: -45, y: 0 });
  expect(scaled).toMatchObject({ width: 75, height: 45, x: -7.5 });
  const move = imageGesture(logo, "Crop", { x: 1, y: 2 }, 10)!;
  expect(move({ x: 7, y: 1 })).toMatchObject({ x: 6, y: -1 });
  expect(imageGesture(logo, "Crop", { x: 35, y: 0 }, 10)).toBeUndefined();
  for (const bad of [
    { width: 0 },
    { height: 0 },
    { width: 1001 },
    { left: -1 },
    { top: 1 },
    { left: 0.2 },
    { top: NaN },
  ]) {
    expect(() => recrop(logo, { ...trimmed, ...bad })).toThrow();
  }
  expect(validView({ ...logo, width: 0 })).toBe(false);
  expect(validView({ ...logo, height: Infinity })).toBe(false);
  expect(validView({ ...logo, angle: NaN })).toBe(false);
  const draft: ImageDraft = { image: logo, mode: "Crop" };
  const invalid = editField(draft, "left", "200");
  expect(invalid.problem).toBeTruthy();
  expect(invalid.image).toBe(logo);
  const fixed = editField(invalid, "pixelsX", "1000");
  expect(fixed.problem).toBeUndefined();
  expect(referenceKey(fixed.image)).toBe(referenceKey(crop));
  expect(referenceKey({ ...crop, flipX: true })).not.toBe(referenceKey(crop));
});
it("restores a rotated, mirrored edge by dragging outwards and stops at the source", () => {
  const base = { ...logo, angle: -42, flipX: true, flipY: true };
  const cut = recrop(base, trimmed);
  const { toWorld } = mapping(cut);
  const drag = imageGesture(cut, "Crop", toWorld(200, 175), 16)!;
  const restored = drag(toWorld(-100, 175));
  expect(restored.crop).toEqual(fullCrop(base));
  close(restored, base);
  close(mapping(restored).toWorld(311, 207), toWorld(311, 207));
  expect(drag(toWorld(1600, 175)).crop.width).toBe(1);
});

it("draws from the same reduced bitmap with fractional source coordinates and an aligned matrix", () => {
  const frame = recrop(
    {
      ...logo,
      raster: { ...logo.raster, pixelsWide: 3600, pixelsHigh: 1800 },
      angle: 33,
      flipY: true,
    },
    { left: 401, top: 100, width: 2700, height: 1100 },
  );
  const c = { x: -1, y: 4, scale: 8.25 };
  const drawImage = vi.fn(),
    transform = vi.fn();
  const ctx = {
    drawImage,
    transform,
    save: vi.fn(),
    restore: vi.fn(),
  } as unknown as CanvasRenderingContext2D;
  paintReference(ctx, frame, c, 800, 400);
  const [bitmap, sx, sy, w, h] = drawImage.mock.calls[0]!;
  expect(bitmap).toBe(logo.raster.bitmap);
  expect(sx).toBeCloseTo(401 / 3);
  expect(sy).toBeCloseTo(100 / 3);
  expect(w).toBeCloseTo(900);
  expect(h).toBeCloseTo(1100 / 3);
  const [a, b, d, e, x, y] = transform.mock.calls[0]!;
  close(
    { x: x + 700 * a + 423 * d, y: y + 700 * b + 423 * e },
    screen(mapping(frame).toWorld(1101, 523), c, 800, 400),
  );
  expect(ctx.globalAlpha).toBe(0.4);
  const processed = { width: 1536, height: 626 } as ImageBitmap;
  paintReference(ctx, frame, c, 800, 400, processed);
  expect(transform.mock.calls[1]).toEqual(transform.mock.calls[0]);
  expect(drawImage.mock.calls[1]).toEqual([
    processed,
    0,
    0,
    1536,
    626,
    0,
    0,
    2700,
    1100,
  ]);
  expect(ctx.globalAlpha).toBe(0.4);
});

it("keeps the exact destination when comparing an uncropped reference", () => {
  const drawImage = vi.fn();
  const ctx = {
    drawImage,
    save: vi.fn(),
    restore: vi.fn(),
  } as unknown as CanvasRenderingContext2D;
  const camera = { x: 7.5, y: -4.25, scale: 13.71 };
  const processed = { width: 1200, height: 600 } as ImageBitmap;
  paintReference(ctx, logo, camera, 805, 477);
  paintReference(ctx, logo, camera, 805, 477, processed);
  expect(drawImage.mock.calls[1]).toEqual([
    processed,
    ...drawImage.mock.calls[0]!.slice(1),
  ]);
});
