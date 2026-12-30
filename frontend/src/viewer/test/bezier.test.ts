import { it, expect } from "vitest";
import {
  anchor,
  fromPath,
  hitNode,
  moveNode,
  nearestSegment,
  problem,
  smoothNode,
  split,
  toPath,
} from "../bezier";
import type { Segment } from "../outlines";
const p = (x: number, y: number) => ({ x, y });
it("takes the closest handle within seven CSS pixels even near an anchor", () => {
  const nodes = [anchor(p(0, 0), p(0.5, 0))];
  for (const scale of [1, 10, 80]) {
    expect(hitNode(nodes, p(0.5, 6 / scale), scale)).toEqual({
      part: "outgoing",
      i: 0,
    });
    expect(hitNode(nodes, p(0.5, 8 / scale), scale)).toBeUndefined();
  }
});
const cubic: Segment = {
  kind: "cubic",
  start: p(0, 0),
  control1: p(0, 10),
  control2: p(10, 10),
  end: p(10, 0),
};
const curve = fromPath({
  kind: "vector_path",
  segments: [cubic],
  closed: false,
});

function sample(s: Segment, t: number) {
  if (s.kind !== "cubic") throw Error("expected cubic");
  const u = 1 - t;
  const at = (axis: "x" | "y") =>
    u ** 3 * s.start[axis] +
    3 * u * u * t * s.control1[axis] +
    3 * u * t * t * s.control2[axis] +
    t ** 3 * s.end[axis];
  return p(at("x"), at("y"));
}

it("splits at the closest interior parameter and preserves both halves exactly", () => {
  const hit = nearestSegment(curve, p(5, 7.6), 20)!;
  expect(hit.t).toBeCloseTo(0.5, 12);
  const result = split(curve, hit.index, 0.5);
  expect(result.nodes[1]!.p).toEqual(p(5, 7.5));
  expect(toPath(curve).segments).toEqual([cubic]);
  const { segments } = toPath(result);
  for (let i = 0; i <= 100; i++) {
    const t = i / 100;
    const point = sample(
      segments[t <= 0.5 ? 0 : 1]!,
      t <= 0.5 ? 2 * t : 2 * t - 1,
    );
    const before = sample(cubic, t);
    expect(point.x).toBeCloseTo(before.x, 12);
    expect(point.y).toBeCloseTo(before.y, 12);
  }
  expect(nearestSegment(curve, p(0, 0), 10)).toBeUndefined();
  for (const t of [0.03, 0.27, 0.67, 0.955])
    expect(nearestSegment(curve, sample(cubic, t), 100)!.t).toBeCloseTo(t, 10);
});

it("elevates quadratic degree without flattening", () => {
  const q = fromPath({
    kind: "vector_path",
    closed: false,
    segments: [
      { kind: "quadratic", start: p(0, 0), control: p(3, 6), end: p(6, 0) },
    ],
  });
  const s = toPath(q).segments[0]!;
  for (const t of [0, 0.25, 0.5, 0.75, 1])
    expect(sample(s, t)).toEqual(p(6 * t, 12 * t * (1 - t)));
});

it("moves both seam handles, preserves linkage and lets corner handles move independently", () => {
  const n = anchor(p(0, 0), p(0, 10));
  const shifted = moveNode(n, "p", p(2, 5));
  expect(shifted.incoming).toEqual(p(2, -5));
  expect(shifted.outgoing).toEqual(p(2, 15));
  expect(moveNode(shifted, "outgoing", p(7, 5)).incoming).toEqual(p(-8, 5));
  expect(
    moveNode({ ...shifted, smooth: false }, "outgoing", p(7, 5)).incoming,
  ).toEqual(p(2, -5));
  const closed = {
    nodes: [shifted, anchor(p(10, 0), p(10, -10))],
    closed: true,
  };
  expect(problem(closed)).toBeNull();
  const { segments } = toPath(split(closed, 1, 0.5));
  expect(segments).toHaveLength(3);
  segments.forEach((s, i) =>
    expect(s.end).toEqual(segments[(i + 1) % 3]!.start),
  );
});

it("validates deletions, smooths line nodes and scales segment tolerance in screen pixels", () => {
  const line = fromPath({
    kind: "polyline",
    points: [p(0, 0), p(20, 0)],
    closed: false,
  });
  for (const scale of [1, 10, 120]) {
    expect(nearestSegment(line, p(11, 5 / scale), scale)!.t).toBeCloseTo(0.55);
    expect(nearestSegment(line, p(11, 7 / scale), scale)).toBeUndefined();
  }
  expect(problem({ ...line, closed: true })).toMatch(/third/);
  expect(problem({ ...line, nodes: line.nodes.slice(1) })).toMatch(/two/);
  expect(problem({ ...line, nodes: [line.nodes[0]!, line.nodes[0]!] })).toMatch(
    /distinct/,
  );
  const middle = split(line, 0, 0.5);
  expect(smoothNode(middle, 1).incoming!.x).toBeLessThan(10);
  expect(smoothNode(middle, 1).outgoing!.x).toBeGreaterThan(10);
});
