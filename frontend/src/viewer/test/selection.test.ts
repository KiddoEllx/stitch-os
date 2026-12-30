import { afterEach, expect, it, vi } from "vitest";
import {
  apply,
  center,
  dragMatrix,
  enclosed,
  handles,
  hitTest,
  rotateAt,
  scaleAt,
  selectionBounds,
  shapesFor,
  unchanged,
  valid,
} from "../selection";

const bounds = { left: -5, right: 15, top: 8, bottom: -2 };
function contour(id: string, left: number, right: number) {
  return {
    thread: 0,
    d: "M" + left + " 0L" + right + " 0",
    target: {
      object_id: id,
      bounds: { min_x: left, max_x: right, min_y: -2, max_y: 8 },
      filled: true,
    },
  };
}
const objects = shapesFor({
  bounds,
  paths: [
    contour("back", -5, 10),
    contour("front", 0, 15),
    contour("front", 4, 8),
    { d: "M0 0L1 1", thread: 0, target: undefined },
  ],
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("groups contours, skips locked paths and requires full enclosure in either direction", () => {
  expect(objects.map((o) => o.id)).toEqual(["back", "front"]);
  expect(enclosed(objects, { x: 11, y: 9 }, { x: -5, y: -2 })).toEqual([
    "back",
  ]);
  expect(enclosed(objects, { x: -5, y: -2 }, { x: 15, y: 8 })).toEqual([
    "back",
    "front",
  ]);
  expect(selectionBounds(objects, ["front", "back"])).toEqual(bounds);
});

it("hits in reverse order and falls through a hole, keeping a 5px stroke tolerance", () => {
  vi.stubGlobal(
    "Path2D",
    class {
      constructor(public path: string) {}
    },
  );
  const ctx = {
    lineWidth: 0,
    isPointInStroke: vi.fn(() => false),
    isPointInPath: vi
      .fn()
      .mockReturnValueOnce(true)
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(true),
  };
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
    ctx as unknown as CanvasRenderingContext2D,
  );
  const p = { x: 5, y: 0 };
  expect(hitTest(objects, p, 2)).toBe("front");
  expect(ctx.lineWidth).toBe(5);
  expect(ctx.isPointInPath).toHaveBeenCalledWith(
    { path: "M0 0L15 0M4 0L8 0" },
    5,
    0,
    "evenodd",
  );
  expect(hitTest(objects, p, 50)).toBe("back");
  expect(ctx.lineWidth).toBe(0.2);
});

it("shares opposite anchors, proportional scaling and CCW rotation across a group", () => {
  const [rotation, ...resize] = handles(bounds, 2);
  const corner = resize.find((h) => h.x === 15 && h.y === 8)!;
  expect(resize).toHaveLength(8);
  const end = { x: 40, y: 8 };
  for (const lock of [true, false]) {
    const m = dragMatrix(corner, corner, end, lock);
    expect(apply(m, corner.anchor)).toEqual(corner.anchor);
    expect(apply(m, corner)).toEqual(lock ? { x: 35, y: 18 } : end);
  }
  const mid = center(bounds);
  const spin = dragMatrix(rotation!, rotation!, { x: -13, y: 3 }, false);
  expect(apply(spin, mid)).toEqual(mid);
  expect(apply(spin, { x: 10, y: 3 })).toEqual({ x: 5, y: 8 });
  expect(apply(scaleAt(mid, -1, 1), { x: 10, y: 3 })).toEqual({ x: 0, y: 3 });
  expect(unchanged(rotateAt(mid, 360))).toBe(true);
  expect(valid(scaleAt(mid, 0, 1))).toBe(false);
  expect(valid(scaleAt(mid, 1, Infinity))).toBe(false);
});

it("offers only the two useful resize handles on a flat axis", () => {
  for (const flat of [
    { ...bounds, top: -2 },
    { ...bounds, left: 15 },
  ]) {
    const controls = handles(flat, 5);
    expect(controls).toHaveLength(3);
    for (const h of controls.slice(1)) {
      expect(valid(dragMatrix(h, h, { x: 50, y: 50 }, false))).toBe(true);
    }
  }
});
