import { expect, it } from "vitest";
import { distance, fromPath, toPath } from "../bezier";
import { defaults, dragValues, makeShape, type ShapeTool } from "../shapes";

function path(tool: ShapeTool, values: Partial<typeof defaults> = {}) {
  const shape = makeShape(tool, { ...defaults, ...values });
  if (typeof shape === "string") throw Error(shape);
  const result = toPath(shape);
  const { segments } = result;
  for (const [i, segment] of segments.entries()) {
    expect(segment.start).not.toEqual(segment.end);
    if (result.closed)
      expect(segment.end).toEqual(segments[(i + 1) % segments.length]!.start);
  }
  return result;
}

it("keeps lines open and constrains all eight directions without axis drift", () => {
  const start = { x: -4, y: -8 };
  for (const x of [-10, 0, 10])
    for (const y of [-10, 0, 10]) {
      if (!x && !y) continue;
      const end = { x: start.x + x, y: start.y + y };
      const line = path(
        "Line",
        dragValues("Line", defaults, start, end, false),
      );
      expect(line.closed).toBe(false);
      expect(line.segments).toEqual([{ kind: "line", start, end }]);
      const snapped = dragValues(
        "Line",
        defaults,
        start,
        { x: end.x + 1, y: end.y - 1 },
        true,
      );
      const dx = snapped.endX - start.x,
        dy = snapped.endY - start.y;
      expect([Math.sign(dx), Math.sign(dy)]).toEqual([
        Math.sign(x),
        Math.sign(y),
      ]);
      if (x && y) expect(Math.abs(dx)).toBeCloseTo(Math.abs(dy));
    }
});

it("normalizes reversed corners and constrains the box in every quadrant", () => {
  for (const x of [-40, 40])
    for (const y of [-30, 30]) {
      const start = { x: -5, y: -5 },
        end = { x: x - 5, y: y - 5 };
      const box = dragValues("Rectangle", defaults, start, end, false);
      const { segments } = path("Rectangle", box);
      expect(segments[0]!.start).toEqual({
        x: Math.min(start.x, end.x),
        y: Math.min(start.y, end.y),
      });
      expect(segments.map((s) => distance(s.start, s.end))).toEqual([
        40, 30, 40, 30,
      ]);
      for (const tool of [
        "Circle",
        "Ellipse",
        "Rounded rectangle",
        "Rectangle",
      ] as const)
        expect(
          dragValues(tool, defaults, start, end, tool !== "Circle"),
        ).toMatchObject({ width: 40, height: 40 });
    }
});

it("makes a 20 mm circle with four tangent cubics and one closed seam", () => {
  const circle = path("Circle", { x: -10, y: -10, diameter: 20 });
  expect(circle.closed).toBe(true);
  expect(circle.segments.map((s) => s.start)).toEqual([
    { x: 0, y: -10 },
    { x: 10, y: 0 },
    { x: 0, y: 10 },
    { x: -10, y: 0 },
  ]);
  expect(circle.segments.every((s) => s.kind === "cubic")).toBe(true);
  expect(fromPath(circle).nodes.every((n) => n.smooth)).toBe(true);
  expect(path("Ellipse", { x: -10, y: -10, width: 20, height: 20 })).toEqual(
    circle,
  );
  expect(
    path("Rounded rectangle", {
      x: -10,
      y: -10,
      width: 20,
      height: 20,
      corner: 100,
    }),
  ).toEqual(circle);
});

it("omits collapsed sides at maximum radius and preserves straight edges", () => {
  for (const [width, height] of [
    [20, 40],
    [40, 20],
  ] as const) {
    const capsule = path("Rounded rectangle", { width, height, corner: 10 });
    expect(capsule.segments).toHaveLength(6);
    expect(capsule.segments.filter((s) => s.kind === "line")).toHaveLength(2);
    expect(path("Rounded rectangle", { width, height, corner: 60 })).toEqual(
      capsule,
    );
  }
  expect(path("Rounded rectangle").segments).toHaveLength(8);
  expect(path("Rounded rectangle", { corner: 0 })).toEqual(path("Rectangle"));
});

it("preserves exact shared endpoints for sequencing", () => {
  const line = path("Line", { x: -5.75, endX: -5.75, endY: 20 });
  const polygon = path("Polygon", { x: -5.75, sides: 7, angle: 90 });
  expect(polygon.segments[0]!.start).toEqual(line.segments[0]!.end);
  const end = { x: 0.123, y: -0.15 };
  const v = dragValues("Star", defaults, { x: -38, y: -42 }, end, false);
  expect(path("Star", v).segments[0]!.start).toEqual(end);
});

it("alternates distinct inner and outer vertices in angular order from the dragged tip", () => {
  const center = { x: -10, y: -5 };
  for (const count of [3, 8, 64]) {
    for (const tool of ["Star", "Polygon"] as const) {
      const v = dragValues(
        tool,
        { ...defaults, tips: count, sides: count, ratio: 0.65 },
        center,
        { x: -30, y: -5 },
        false,
      );
      const { segments } = path(tool, v);
      const n = tool === "Star" ? 2 * count : count;
      expect(new Set(segments.map((s) => JSON.stringify(s.start))).size).toBe(
        n,
      );
      segments.forEach(({ start, end }, i) => {
        const radius = tool === "Star" && i % 2 ? 13 : 20;
        const angle = Math.PI + (i * 2 * Math.PI) / n;
        expect(start.x).toBeCloseTo(center.x + radius * Math.cos(angle));
        expect(start.y).toBeCloseTo(center.y + radius * Math.sin(angle));
        expect(distance(end, center)).toBeGreaterThan(0);
      });
    }
  }
});

it("rejects degenerate geometry, incomplete fields, bad counts and ratios", () => {
  const invalid = (tool: ShapeTool, values: Partial<typeof defaults>) =>
    expect(typeof makeShape(tool, { ...defaults, ...values })).toBe("string");
  invalid("Line", { endX: 0 });
  invalid("Rectangle", { height: 0 });
  invalid("Rounded rectangle", { corner: -1 });
  invalid("Rounded rectangle", { corner: Infinity });
  invalid("Ellipse", { width: NaN });
  invalid("Circle", { diameter: -1 });
  invalid("Polygon", { radius: 0 });
  invalid("Star", { angle: Infinity });
  for (const count of [2, 3.1, 65, NaN]) {
    invalid("Polygon", { sides: count });
    invalid("Star", { tips: count });
  }
  for (const ratio of [-1, 0, 1, 1.01, NaN]) invalid("Star", { ratio });
});
