import type { Bounds, Point } from "./replay";

export type ViewMode = "Stitches" | "Design outlines" | "Both";
export type Segment = { start: Point; end: Point } & (
  | { kind: "line" }
  | { kind: "quadratic"; control: Point }
  | { kind: "cubic"; control1: Point; control2: Point }
);
export type VectorPath = {
  kind: "vector_path";
  segments: Segment[];
  closed: boolean;
};
export type RunningPath =
  VectorPath | { kind: "polyline"; points: Point[]; closed: boolean };
export interface Outline {
  thread_id: string;
  target?: {
    object_id: string;
    filled: boolean;
    can_fill?: boolean;
    bounds: { min_x: number; min_y: number; max_x: number; max_y: number };
  };
  path: RunningPath | { positions: Point[] };
}

// Build independent world-space paths once in the preview worker. Control
// points conservatively bound curves without tessellating the design.
export function indexOutlines(outlines: Outline[], ids: Map<string, number>) {
  if (!outlines.length) return null;
  const bounds: Bounds = {
    left: Infinity,
    right: -Infinity,
    bottom: Infinity,
    top: -Infinity,
  };
  function point({ x, y }: Point) {
    if (!Number.isFinite(x) || !Number.isFinite(y))
      throw Error("Invalid outline point");
    bounds.left = Math.min(bounds.left, x);
    bounds.right = Math.max(bounds.right, x);
    bounds.bottom = Math.min(bounds.bottom, y);
    bounds.top = Math.max(bounds.top, y);
    return x + " " + y;
  }
  const paths = outlines.map(({ thread_id, path, target }) => {
    const thread = ids.get(thread_id);
    if (thread === undefined) throw Error("Unknown outline thread");
    let d: string;
    if ("positions" in path || path.kind === "polyline") {
      const points = "positions" in path ? path.positions : path.points;
      d = "M" + points.map(point).join("L");
      if (points.length === 1) d += "l0 0";
    } else {
      d = "M" + point(path.segments[0]!.start);
      for (const s of path.segments) {
        if (s.kind === "quadratic") d += "Q" + point(s.control) + " ";
        else if (s.kind === "cubic")
          d += "C" + point(s.control1) + " " + point(s.control2) + " ";
        else d += "L";
        d += point(s.end);
      }
    }
    if ("closed" in path && path.closed) d += "Z";
    return { thread, d, target };
  });
  if (Math.max(...Object.values(bounds).map(Math.abs)) > 1e9) return null;
  return { bounds, paths };
}

export function visibleBounds(
  plan: Bounds,
  design: Bounds | undefined,
  mode: ViewMode,
) {
  if (!design || mode === "Stitches") return plan;
  if (mode === "Design outlines") return design;
  return {
    left: Math.min(plan.left, design.left),
    right: Math.max(plan.right, design.right),
    top: Math.max(plan.top, design.top),
    bottom: Math.min(plan.bottom, design.bottom),
  };
}
