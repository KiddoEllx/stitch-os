import { anchor, distance, problem, type Node } from "./bezier";
import type { Point } from "./replay";
import type { Snap } from "./precision";
import { direction } from "./selection";

export const shapeTools = [
  "Line",
  "Rectangle",
  "Rounded rectangle",
  "Ellipse",
  "Circle",
  "Polygon",
  "Star",
] as const;
export type ShapeTool = (typeof shapeTools)[number];
export const defaults = {
  x: 0,
  y: 0,
  endX: 20,
  endY: 0,
  width: 40,
  height: 30,
  diameter: 20,
  corner: 5,
  radius: 20,
  angle: 90,
  sides: 6,
  tips: 5,
  ratio: 0.5,
};
type Values = typeof defaults & { tip?: Point };
const mm = (n: number) => Number(n.toFixed(3));

export function dragValues(
  tool: ShapeTool,
  values: Values,
  start: Point,
  end: Point,
  shift: boolean,
  snap: Snap = (p) => p,
): Values {
  let dx = end.x - start.x,
    dy = end.y - start.y;
  const { x, y } = start;
  const radius = distance(start, end);
  const angle = Math.atan2(dy, dx);
  if (tool === "Line") {
    if (!shift) {
      const point = snap(end);
      return { ...values, x, y, endX: point.x, endY: point.y };
    }
    const octant = Math.round(angle / (Math.PI / 4));
    const step = radius / (octant % 2 ? Math.SQRT2 : 1);
    dx = Math.round(Math.cos((octant * Math.PI) / 4)) * step;
    dy = Math.round(Math.sin((octant * Math.PI) / 4)) * step;
    const point = snap(
      { x: x + dx, y: y + dy },
      { direction: { x: dx, y: dy } },
    );
    return { ...values, x, y, endX: point.x, endY: point.y };
  }
  if (tool === "Star" || tool === "Polygon") {
    const tip = snap(end);
    return {
      ...values,
      x,
      y,
      radius: distance(start, tip),
      angle: (Math.atan2(tip.y - y, tip.x - x) * 180) / Math.PI,
      tip,
    };
  }
  const diameter = Math.max(Math.abs(dx), Math.abs(dy));
  if (shift || tool === "Circle") {
    dx = dx < 0 ? -diameter : diameter;
    dy = dy < 0 ? -diameter : diameter;
  }
  const corner = snap(
    { x: x + dx, y: y + dy },
    { direction: shift || tool === "Circle" ? { x: dx, y: dy } : undefined },
  );
  dx = corner.x - x;
  dy = corner.y - y;
  return {
    ...values,
    x: x + Math.min(0, dx),
    y: y + Math.min(0, dy),
    width: Math.abs(dx),
    height: Math.abs(dy),
    diameter: Math.max(Math.abs(dx), Math.abs(dy)),
  };
}

// Four tangent quarter arcs. Merge touching tangencies into a single anchor.
function rounded(
  x: number,
  y: number,
  w: number,
  h: number,
  rx: number,
  ry: number,
) {
  const nodes: Node[] = [];
  const k = (4 / 3) * Math.tan(Math.PI / 8);
  function arc(
    cx: number,
    cy: number,
    ax: number,
    ay: number,
    bx: number,
    by: number,
  ) {
    const start = { x: cx + ax, y: cy + ay };
    const end = { x: cx + bx, y: cy + by };
    if (!nodes.length || distance(nodes.at(-1)!.p, start) > 1e-9)
      nodes.push({ p: start, smooth: true });
    nodes.at(-1)!.outgoing = { x: start.x + k * bx, y: start.y + k * by };
    const incoming = { x: end.x + k * ax, y: end.y + k * ay };
    if (distance(nodes[0]!.p, end) <= 1e-9) nodes[0]!.incoming = incoming;
    else nodes.push({ p: end, incoming, smooth: true });
  }
  arc(x + w - rx, y + ry, 0, -ry, rx, 0);
  arc(x + w - rx, y + h - ry, rx, 0, 0, ry);
  arc(x + rx, y + h - ry, 0, ry, -rx, 0);
  arc(x + rx, y + ry, -rx, 0, 0, -ry);
  return nodes;
}

export function makeShape(tool: ShapeTool, values: Values) {
  const { x, y, endX, endY, radius, angle, tips, sides, ratio, corner } =
    values;
  let nodes: Node[], dimensions: string;
  if (tool === "Line") {
    const end = { x: endX, y: endY };
    nodes = [anchor({ x, y }), anchor(end)];
    dimensions = mm(distance({ x, y }, end)) + " mm";
  } else if (tool === "Polygon" || tool === "Star") {
    const star = tool === "Star";
    const count = star ? tips : sides;
    if (!Number.isInteger(count) || count < 3 || count > 64)
      return "Enter a whole number from 3 to 64.";
    if (star && !(ratio > 0 && ratio < 1))
      return "Inner ratio must be greater than 0 and less than 1.";
    if (!(radius > 0)) return "Enter a positive radius.";
    const n = star ? count * 2 : count;
    nodes = Array.from({ length: n }, (_, i) => {
      // A shared endpoint must match exactly for sequencing.
      if (!i && values.tip) return anchor(values.tip);
      const unit = direction((angle % 360) + (i * 360) / n);
      const r = star && i % 2 ? radius * ratio : radius;
      return anchor({ x: x + r * unit.x, y: y + r * unit.y });
    });
    dimensions = `R ${mm(radius)} mm · ${mm(angle)}°`;
  } else {
    const circle = tool === "Circle";
    const w = circle ? values.diameter : values.width;
    const h = circle ? values.diameter : values.height;
    if (!(w > 0 && h > 0)) return "Enter positive dimensions.";
    if (
      tool === "Rounded rectangle" &&
      (!Number.isFinite(corner) || corner < 0)
    )
      return "Enter a nonnegative corner radius.";
    const r = tool === "Rounded rectangle" ? Math.min(corner, w / 2, h / 2) : 0;
    if (tool === "Rounded rectangle" && r !== corner)
      values = { ...values, corner: r };
    dimensions = circle ? `Ø ${mm(w)} mm` : `${mm(w)} × ${mm(h)} mm`;
    if (circle || tool === "Ellipse") nodes = rounded(x, y, w, h, w / 2, h / 2);
    else if (r) {
      nodes = rounded(x, y, w, h, r, r);
      dimensions += ` · R ${mm(r)} mm`;
    } else
      nodes = [
        anchor({ x, y }),
        anchor({ x: x + w, y }),
        anchor({ x: x + w, y: y + h }),
        anchor({ x, y: y + h }),
      ];
  }
  if (
    nodes.some((n) =>
      [n.p, n.incoming, n.outgoing].some(
        (p) => p && (!Number.isFinite(p.x) || !Number.isFinite(p.y)),
      ),
    )
  )
    return "Enter finite coordinates and dimensions.";
  const curve = {
    nodes,
    closed: tool !== "Line",
    shape: { dimensions, values },
  };
  return problem(curve) ?? curve;
}
