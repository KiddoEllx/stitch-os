import type { Point } from "./replay";
import type { RunningPath, Segment, VectorPath } from "./outlines";

export interface Node {
  p: Point;
  incoming?: Point;
  outgoing?: Point;
  smooth: boolean;
}
export type Part = "p" | "incoming" | "outgoing";
export type Curve = { nodes: Node[]; closed: boolean };
export const distance = (a: Point, b: Point) =>
  Math.hypot(b.x - a.x, b.y - a.y);
export function hitNode(nodes: Node[], p: Point, scale: number) {
  let hit: { part: Part; i: number } | undefined;
  let best = Infinity;
  for (const part of ["p", "incoming", "outgoing"] as const) {
    nodes.forEach((node, i) => {
      const q = node[part];
      if (!q) return;
      const d = distance(p, q) * scale;
      if (d <= 7 && d < best) {
        best = d;
        hit = { part, i };
      }
    });
  }
  return hit;
}
const mix = (a: Point, b: Point, t: number) => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
});
export function anchor(p: Point, drag?: Point): Node {
  return drag
    ? { p, outgoing: drag, incoming: mix(p, drag, -1), smooth: true }
    : { p, smooth: false };
}

export function fromPath(path: RunningPath): Curve {
  const { closed } = path;
  if (path.kind === "polyline")
    return { nodes: path.points.map((p) => anchor(p)), closed };
  const nodes = path.segments.map((s) => anchor(s.start));
  if (!closed) nodes.push(anchor(path.segments.at(-1)!.end));
  path.segments.forEach((s, i) => {
    const a = nodes[i]!,
      b = nodes[(i + 1) % nodes.length]!;
    if (s.kind === "line") return;
    a.outgoing =
      s.kind === "quadratic" ? mix(s.start, s.control, 2 / 3) : s.control1;
    b.incoming =
      s.kind === "quadratic" ? mix(s.end, s.control, 2 / 3) : s.control2;
  });
  for (const n of nodes) {
    const { p, incoming: a, outgoing: b } = n;
    if (a && b) {
      const u = distance(p, a),
        v = distance(p, b);
      n.smooth =
        u > 0 &&
        v > 0 &&
        distance(mix(p, a, -v / u), b) < 1e-8 * Math.max(1, v);
    } else n.smooth = distance(p, a ?? b ?? p) > 0;
  }
  return { nodes, closed };
}
export function segment(a: Node, b: Node): Segment {
  const start = a.p,
    end = b.p;
  return a.outgoing || b.incoming
    ? {
        kind: "cubic",
        start,
        end,
        control1: a.outgoing ?? start,
        control2: b.incoming ?? end,
      }
    : { kind: "line", start, end };
}
export function toPath({ nodes, closed }: Curve): VectorPath {
  const segments = nodes
    .slice(closed ? 0 : 1)
    .map((_, i) => segment(nodes[i]!, nodes[(i + 1) % nodes.length]!));
  return { kind: "vector_path", segments, closed };
}
export function problem(curve: Curve) {
  const { nodes, closed } = curve;
  if (nodes.length < 2) return "Place at least two anchors.";
  const { segments } = toPath(curve);
  if (
    segments.some(
      (s) =>
        Math.max(
          Math.abs(s.start.x - s.end.x),
          Math.abs(s.start.y - s.end.y),
        ) <= 1e-9,
    )
  )
    return "Adjacent anchors must be distinct.";
  if (closed) {
    const a = nodes[0]!.p,
      b = nodes[1]!.p;
    const aligned = (p: Point) =>
      Math.abs((p.x - a.x) * (b.y - a.y) - (p.y - a.y) * (b.x - a.x)) <=
      1e-9 * distance(a, b);
    if (
      nodes.every(
        (n) =>
          aligned(n.p) &&
          (!n.incoming || aligned(n.incoming)) &&
          (!n.outgoing || aligned(n.outgoing)),
      )
    )
      return "Add a curve or a third non-collinear anchor to close.";
  } else if (distance(nodes[0]!.p, nodes.at(-1)!.p) <= 1e-9)
    return "Click the first anchor to close.";
  return null;
}

export function moveNode(n: Node, part: Part, to: Point): Node {
  const { p, incoming, outgoing } = n;
  if (part === "p") {
    const shift = (q?: Point) =>
      q && { x: q.x + (to.x - p.x), y: q.y + (to.y - p.y) };
    return {
      ...n,
      p: to,
      incoming: shift(incoming),
      outgoing: shift(outgoing),
    };
  }
  const opposite = part === "incoming" ? "outgoing" : "incoming",
    other = n[opposite];
  const moved = { ...n, [part]: to };
  if (n.smooth && other && distance(p, to) > 0)
    moved[opposite] = mix(p, to, -distance(p, other) / distance(p, to));
  return moved;
}

export function smoothNode({ nodes, closed }: Curve, i: number): Node {
  const n = nodes[i]!,
    p = n.p;
  const prev = (
    closed ? nodes[(i + nodes.length - 1) % nodes.length] : nodes[i - 1]
  )?.p;
  const next = (closed ? nodes[(i + 1) % nodes.length] : nodes[i + 1])?.p;
  const a = prev ?? p,
    b = next ?? p;
  const tangent =
    distance(a, b) > 1e-9 ? { x: p.x + b.x - a.x, y: p.y + b.y - a.y } : b;
  const dir =
    n.outgoing && distance(p, n.outgoing) > 0
      ? n.outgoing
      : n.incoming && distance(p, n.incoming) > 0
        ? mix(p, n.incoming, -1)
        : tangent;
  const size = distance(p, dir);
  return {
    p,
    smooth: true,
    incoming: prev
      ? mix(
          p,
          dir,
          -(distance(p, n.incoming ?? p) || distance(p, prev) / 3) / size,
        )
      : undefined,
    outgoing: next
      ? mix(
          p,
          dir,
          (distance(p, n.outgoing ?? p) || distance(p, next) / 3) / size,
        )
      : undefined,
  };
}

// Repeated linear interpolation gives both exact subcurves, including across the seam.
export function split(curve: Curve, i: number, t: number): Curve {
  const nodes = curve.nodes.slice(),
    j = (i + 1) % nodes.length;
  const a = nodes[i]!,
    b = nodes[j]!,
    s = segment(a, b);
  let added = anchor(mix(a.p, b.p, t));
  if (s.kind === "cubic") {
    const left = mix(a.p, s.control1, t),
      mid = mix(s.control1, s.control2, t),
      right = mix(s.control2, b.p, t);
    const incoming = mix(left, mid, t),
      outgoing = mix(mid, right, t);
    nodes[i] = { ...a, outgoing: left };
    nodes[j] = { ...b, incoming: right };
    added = { p: mix(incoming, outgoing, t), incoming, outgoing, smooth: true };
  }
  nodes.splice(i + 1, 0, added);
  return { ...curve, nodes };
}

// Partition the polynomial at derivative roots. Each interval is monotone,
// so bisection finds every sign change, even on a looping cubic.
function roots(c: number[]): number[] {
  while (c.length && c.at(-1) === 0) c.pop();
  if (c.length < 2) return [];
  const value = (t: number) => c.reduceRight((v, k) => v * t + k, 0);
  const cuts = [0, ...roots(c.slice(1).map((v, i) => v * (i + 1))), 1];
  const result: number[] = [];
  for (let i = 1; i < cuts.length; i++) {
    let lo = cuts[i - 1]!,
      hi = cuts[i]!;
    const start = value(lo);
    if (!start && lo > 0) result.push(lo);
    if (start * value(hi) >= 0) continue;
    for (let n = 0; n < 52; n++) {
      const t = (lo + hi) / 2;
      if (value(t) * start > 0) lo = t;
      else hi = t;
    }
    result.push((lo + hi) / 2);
  }
  return result;
}
export function nearest(s: Segment, p: Point) {
  const coeff = (axis: "x" | "y") => {
    const a = s.start[axis],
      d = s.end[axis];
    if (s.kind !== "cubic") return [a - p[axis], d - a];
    const b = s.control1[axis],
      c = s.control2[axis];
    return [
      a - p[axis],
      3 * (b - a),
      3 * (a - 2 * b + c),
      d - 3 * c + 3 * b - a,
    ];
  };
  const x = coeff("x"),
    y = coeff("y");
  const derivative = Array<number>(2 * x.length - 2).fill(0);
  for (const coords of [x, y])
    coords.forEach((v, i) => {
      for (let j = 1; j < coords.length; j++)
        derivative[i + j - 1]! += v * j * coords[j]!;
    });
  const at = (v: number[], t: number) => v.reduceRight((r, k) => r * t + k, 0);
  return [0, 1, ...roots(derivative)]
    .map((t) => ({ t, d: Math.hypot(at(x, t), at(y, t)) }))
    .sort((a, b) => a.d - b.d)[0]!;
}
export function nearestSegment(curve: Curve, p: Point, scale: number) {
  let best: { index: number; t: number; d: number } | undefined;
  toPath(curve).segments.forEach((s, index) => {
    const { t, d } = nearest(s, p);
    if (d * scale <= 6 && t > 1e-9 && t < 1 - 1e-9 && (!best || d < best.d))
      best = { index, d, t };
  });
  return best;
}
