import type { UnderlayPatch } from "./underlay";
import type {
  Bounds,
  Column,
  Point,
  Profile,
  Replay,
  StitchSettings,
  Thread,
} from "./replay";
import type { VectorPath } from "./outlines";

// SVG matrix order. All six coefficients operate in design millimeters.
export type Matrix = [number, number, number, number, number, number];
export type PathChange = {
  target:
    string | { layer_id: string; thread_id: string; stitch_length_mm?: number };
  path:
    VectorPath | Column | { positions: Point[] } | "reverse" | "swap" | Point;
};
export type LayerChange = {
  action:
    | "create"
    | "rename"
    | "duplicate"
    | "delete"
    | "lock"
    | "visibility"
    | "move";
  layer_id?: string;
  object_ids?: string[];
  destination_id?: string;
  before_id?: string;
  name?: string;
};
export type PropertyChange = {
  object_ids: string[];
  properties: Partial<
    Omit<StitchSettings, "repeat_count" | "spacing_mm" | "underlay">
  > & {
    same_side_spacing_mm?: number;
    underlay?: UnderlayPatch[];
  };
  create_tatami?: boolean;
};
export type ThreadChange = {
  thread_action: "create" | "duplicate" | "delete" | "edit" | "fork" | "assign";
  active_id: string;
  thread_id?: string;
  object_ids?: string[];
  details?: Omit<Thread, "id">;
};
export type ProfileChange = { profile: Profile };
export type Change =
  | ProfileChange
  | ThreadChange
  | PathChange
  | LayerChange
  | PropertyChange
  | { object_ids: string[]; matrix: Matrix };
export type Edit = {
  source: NonNullable<Replay["source"]>;
  revision: number;
} & Change;
export interface Shape {
  id: string;
  bounds: Bounds;
  filled: boolean;
  d: string;
}
export const identity: Matrix = [1, 0, 0, 1, 0, 0];
export const unchanged = (m: Matrix) =>
  m.every((n, i) => Math.abs(n - identity[i]!) < 1e-10);
export function valid(m: Matrix) {
  const det = m[0] * m[3] - m[1] * m[2];
  return (
    m.every(Number.isFinite) && Number.isFinite(det) && Math.abs(det) >= 1e-12
  );
}
export const center = (b: Bounds) => ({
  x: (b.left + b.right) / 2,
  y: (b.bottom + b.top) / 2,
});
export const translate = (x: number, y: number): Matrix => [1, 0, 0, 1, x, y];
export const scaleAt = (p: Point, x: number, y: number): Matrix => [
  x,
  0,
  0,
  y,
  p.x * (1 - x),
  p.y * (1 - y),
];
export function direction(degrees: number): Point {
  const angle = ((degrees % 360) * Math.PI) / 180;
  const snap = (v: number) => (Math.abs(v) < 1e-14 ? 0 : v);
  return { x: snap(Math.cos(angle)), y: snap(Math.sin(angle)) };
}
export function rotateAt(p: Point, degrees: number): Matrix {
  const { x: a, y: b } = direction(degrees);
  return [a, b, -b, a, p.x * (1 - a) + p.y * b, p.y * (1 - a) - p.x * b];
}
export function apply(m: Matrix, p: Point): Point {
  return {
    x: m[0] * p.x + m[2] * p.y + m[4],
    y: m[1] * p.x + m[3] * p.y + m[5],
  };
}
function union(a: Bounds, b: Bounds): Bounds {
  return {
    left: Math.min(a.left, b.left),
    right: Math.max(a.right, b.right),
    bottom: Math.min(a.bottom, b.bottom),
    top: Math.max(a.top, b.top),
  };
}
export function shapesFor(design: Replay["design"]): Shape[] {
  const objects = new Map<string, Shape>();
  for (const { target, d } of design?.paths ?? []) {
    // Locked objects and locked layers have outlines but no manipulation target.
    if (!target) continue;
    const { object_id: id, filled, bounds: b } = target;
    const bounds = {
      left: b.min_x,
      right: b.max_x,
      top: b.max_y,
      bottom: b.min_y,
    };
    const prev = objects.get(id);
    if (prev) {
      prev.bounds = union(prev.bounds, bounds);
      prev.d += d;
    } else objects.set(id, { id, filled, bounds, d });
  }
  return [...objects.values()];
}
export function selectionBounds(shapes: Shape[], ids: string[]) {
  const selected = shapes.filter((s) => ids.includes(s.id));
  return selected.length ? selected.map((s) => s.bounds).reduce(union) : null;
}
export function enclosed(shapes: Shape[], a: Point, b: Point) {
  return shapes
    .filter(
      ({ bounds: r }) =>
        r.left >= Math.min(a.x, b.x) &&
        r.right <= Math.max(a.x, b.x) &&
        r.bottom >= Math.min(a.y, b.y) &&
        r.top <= Math.max(a.y, b.y),
    )
    .map((s) => s.id);
}
export function hitTest(shapes: Shape[], p: Point, scale: number) {
  const ctx = document.createElement("canvas").getContext("2d")!;
  // Identity transform in world space. The tolerance is five CSS pixels on any display.
  ctx.lineWidth = 10 / scale;
  ctx.lineJoin = ctx.lineCap = "round";
  for (let i = shapes.length - 1; i >= 0; --i) {
    const s = shapes[i]!;
    const path = new Path2D(s.d);
    if (
      ctx.isPointInStroke(path, p.x, p.y) ||
      (s.filled && ctx.isPointInPath(path, p.x, p.y, "evenodd"))
    )
      return s.id;
  }
  return null;
}
export interface Handle extends Point {
  kind: "rotate" | "resize";
  anchor: Point;
}
export function handles(b: Bounds, scale: number): Handle[] {
  const mid = center(b);
  const result: Handle[] = [
    { kind: "rotate", x: mid.x, y: b.top + 26 / scale, anchor: mid },
  ];
  for (const x of new Set([b.left, mid.x, b.right])) {
    for (const y of new Set([b.bottom, mid.y, b.top])) {
      if (x === mid.x && y === mid.y) continue;
      result.push({
        kind: "resize",
        x,
        y,
        anchor: {
          x: x === mid.x ? x : x === b.left ? b.right : b.left,
          y: y === mid.y ? y : y === b.bottom ? b.top : b.bottom,
        },
      });
    }
  }
  return result;
}
export function dragMatrix(
  handle: Handle | null,
  start: Point,
  end: Point,
  proportional: boolean,
): Matrix {
  const dx = end.x - start.x,
    dy = end.y - start.y;
  if (!handle) return translate(dx, dy);
  const p = handle.anchor;
  if (handle.kind === "rotate") {
    const angle = (q: Point) => Math.atan2(q.y - p.y, q.x - p.x);
    return rotateAt(p, ((angle(end) - angle(start)) * 180) / Math.PI);
  }
  const w = handle.x - p.x,
    h = handle.y - p.y;
  if (proportional) {
    const ratio = 1 + (dx * w + dy * h) / (w * w + h * h);
    return scaleAt(p, ratio, ratio);
  }
  return scaleAt(p, w ? 1 + dx / w : 1, h ? 1 + dy / h : 1);
}
