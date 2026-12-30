import { increment, screen, world, type Camera } from "./draw";
import { center, handles, type Shape } from "./selection";
import { distance } from "./bezier";
import type { Bounds, Layer, Point } from "./replay";
import type { RunningPath } from "./outlines";

export type Axis = "x" | "y";
export type Guide = {
  id: number;
  axis: Axis;
  value: number;
  hidden?: boolean;
  locked?: boolean;
};
export const defaults = {
  rulers: false,
  enabled: false,
  spacing: 5,
  tolerance: 6,
  grid: true,
  guides: true,
  anchors: true,
  centers: true,
  bounds: true,
};
export type Settings = typeof defaults;
export type Match = { point: Point; label: string };
type Options = { exclude?: Set<string>; direction?: Point; offsets?: Point[] };
export type Snap = (p: Point, options?: Options) => Point;

export function gridPixels(spacing: number, scale: number) {
  const px = spacing * scale;
  if (px >= 10) return px;
  const multiple = Math.ceil(10 / px);
  return Number.isFinite(multiple) ? multiple * px : 10;
}

export function ticks(axis: Axis, c: Camera, w: number, h: number) {
  const size = axis === "x" ? w : h;
  const start = world({ x: 0, y: h }, c, w, h)[axis];
  const step = increment(c.scale / 1.5) / 5;
  const first = Math.ceil(start / step);
  const result = [];
  for (let i = 0; i <= Math.ceil(size / (step * c.scale)); i++) {
    const index = first + i;
    const value = index * step;
    const pixel = screen({ x: value, y: value }, c, w, h)[axis];
    if (pixel >= 0 && pixel <= size)
      result.push({
        pixel,
        label: index % 5 === 0 ? String(Number(value.toPrecision(13))) : null,
      });
  }
  return result;
}

export function boxPoints(b: Bounds) {
  return [
    center(b),
    ...handles(b, 1)
      .slice(1)
      .map(({ x, y }) => ({ x, y })),
  ];
}

// Locked outlines have no manipulation bounds. Include interior Bézier
// extrema so that their centers still match the editable selection frame.
function lockedBounds(paths: RunningPath[], anchors: Point[]) {
  const b = {
    left: Infinity,
    right: -Infinity,
    bottom: Infinity,
    top: -Infinity,
  };
  function include({ x, y }: Point) {
    b.left = Math.min(b.left, x);
    b.right = Math.max(b.right, x);
    b.bottom = Math.min(b.bottom, y);
    b.top = Math.max(b.top, y);
  }
  anchors.forEach(include);
  for (const path of paths) {
    if (path.kind !== "vector_path") continue;
    for (const s of path.segments) {
      if (s.kind === "line") continue;
      for (const axis of ["x", "y"] as const) {
        const p = s.start[axis],
          q = s.end[axis];
        const u =
          s.kind === "quadratic"
            ? (p + 2 * s.control[axis]) / 3
            : s.control1[axis];
        const v =
          s.kind === "quadratic"
            ? (q + 2 * s.control[axis]) / 3
            : s.control2[axis];
        const a = q - 3 * v + 3 * u - p,
          d = 2 * (p - 2 * u + v),
          e = u - p;
        const root = Math.sqrt(d * d - 4 * a * e);
        for (const t of a === 0
          ? [-e / d]
          : [(-d + root) / (2 * a), (-d - root) / (2 * a)]) {
          if (t > 0 && t < 1)
            include({
              ...s.start,
              [axis]: p + t * (3 * e + t * (1.5 * d + t * a)),
            });
        }
      }
    }
  }
  return b;
}

export function objectTargets(layers: Layer[], shapes: Shape[]) {
  const boxes = new Map(shapes.map((s) => [s.id, s.bounds]));
  const targets = [];
  for (const layer of layers) {
    if (!layer.visible) continue;
    for (const obj of layer.objects) {
      const g = obj.source_geometry;
      if (!obj.visible) continue;
      if (!g) {
        const anchors = obj.parameters.path?.positions;
        if (anchors?.length) {
          const bounds = boxes.get(obj.id) ?? lockedBounds([], anchors);
          targets.push({ id: obj.id, anchors, center: center(bounds), bounds });
        }
        continue;
      }
      const paths =
        g.kind === "polygon"
          ? [g.exterior, ...g.holes]
          : g.kind === "satin_column"
            ? [g.left_rail, g.right_rail]
            : [g];
      const anchors: Point[] = [];
      for (const path of paths) {
        if (path.kind === "polyline")
          path.points.forEach((p) => anchors.push(p));
        else if (path.kind === "vector_path") {
          for (const s of path.segments) anchors.push(s.start);
          if (!path.closed) anchors.push(path.segments.at(-1)!.end);
        }
      }
      if (!anchors.length) continue;
      const b = boxes.get(obj.id) ?? lockedBounds(paths, anchors);
      targets.push({ id: obj.id, anchors, center: center(b), bounds: b });
    }
  }
  return targets;
}

export function nearest(
  p: Point,
  scale: number,
  settings: Settings,
  guides: Guide[],
  objects: ReturnType<typeof objectTargets>,
  { exclude, direction, offsets = [{ x: 0, y: 0 }] }: Options = {},
) {
  if (!settings.enabled) return;
  let best:
    | {
        match: Match;
        result: Point;
        distance: number;
        rank: number;
        id: string;
      }
    | undefined;
  const limit = settings.tolerance / scale;
  const round = (v: number) =>
    Math.round(v / settings.spacing) * settings.spacing || 0;
  for (const offset of offsets) {
    const q = { x: p.x + offset.x, y: p.y + offset.y };
    function consider(
      point: Point,
      rank: number,
      id: string,
      label: string,
      axis?: Axis,
    ) {
      const d = distance(q, point);
      if (!Number.isFinite(d) || d > limit) return;
      if (
        direction &&
        Math.abs(
          (point.x - q.x) * direction.y - (point.y - q.y) * direction.x,
        ) >
          1e-9 * Math.hypot(direction.x, direction.y)
      )
        return;
      if (best) {
        const tie = Math.abs(d - best.distance) < 1e-10;
        if (
          tie
            ? rank > best.rank || (rank === best.rank && id >= best.id)
            : d > best.distance
        )
          return;
      }
      // A winning guide fixes one coordinate. Use the exact grid intersection
      // on that guide when it too is in reach, avoiding fractional pointer noise.
      if (
        axis &&
        settings.grid &&
        !direction &&
        round(q[axis]) === point[axis]
      ) {
        const intersection = { x: round(q.x), y: round(q.y) };
        if (distance(q, intersection) <= limit) {
          point = intersection;
          label += " + Grid";
        }
      }
      best = {
        match: { point, label },
        result: { x: point.x - offset.x, y: point.y - offset.y },
        distance: d,
        rank,
        id,
      };
    }
    function onAxis(axis: Axis, value: number) {
      const other = axis === "x" ? "y" : "x";
      if (direction && !direction[axis]) return;
      const delta = direction
        ? ((value - q[axis]) * direction[other]) / direction[axis]
        : 0;
      return { ...q, [axis]: value, [other]: q[other] + delta };
    }
    if (settings.guides)
      for (const g of guides) {
        if (g.hidden) continue;
        const point = onAxis(g.axis, g.value);
        if (point)
          consider(
            point,
            0,
            String(g.id).padStart(16, "0"),
            "Guide " + g.id,
            g.axis,
          );
      }
    for (const obj of objects) {
      const { id, bounds: b } = obj;
      if (
        exclude?.has(id) ||
        q.x < b.left - limit ||
        q.x > b.right + limit ||
        q.y < b.bottom - limit ||
        q.y > b.top + limit
      )
        continue;
      if (settings.anchors)
        for (const a of obj.anchors) consider(a, 1, id, "Anchor · " + id);
      if (settings.centers) consider(obj.center, 1, id, "Center · " + id);
      if (settings.bounds) {
        for (const x of [b.left, b.right]) {
          const hit = onAxis("x", x);
          if (hit)
            consider(
              { ...hit, y: Math.max(b.bottom, Math.min(b.top, hit.y)) },
              1,
              id,
              "Bounds · " + id,
            );
        }
        for (const y of [b.bottom, b.top]) {
          const hit = onAxis("y", y);
          if (hit)
            consider(
              { ...hit, x: Math.max(b.left, Math.min(b.right, hit.x)) },
              1,
              id,
              "Bounds · " + id,
            );
        }
      }
    }
    if (settings.grid) {
      if (direction) {
        for (const axis of ["x", "y"] as const) {
          const hit = onAxis(axis, round(q[axis]));
          if (hit) consider(hit, 2, "", "Grid");
        }
      } else consider({ x: round(q.x), y: round(q.y) }, 2, "", "Grid");
    }
  }
  return best;
}
