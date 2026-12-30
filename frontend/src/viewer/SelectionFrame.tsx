import { screen, type Camera } from "./draw";
import { apply, handles, identity, type Matrix } from "./selection";
import type { Bounds, Point } from "./replay";

export function SelectionFrame({
  bounds: b,
  camera,
  w,
  h,
  matrix = identity,
}: {
  bounds: Bounds;
  camera: Camera;
  w: number;
  h: number;
  matrix?: Matrix;
}) {
  const project = (p: Point) => screen(apply(matrix, p), camera, w, h);
  const points = [
    { x: b.left, y: b.top },
    { x: b.right, y: b.top },
    { x: b.right, y: b.bottom },
    { x: b.left, y: b.bottom },
  ]
    .map(project)
    .map((p) => [p.x, p.y].join(","))
    .join(" ");
  const stem = project({ x: (b.left + b.right) / 2, y: b.top });
  return (
    <svg className="selection-frame" aria-hidden="true">
      <polygon points={points} />
      {handles(b, camera.scale).map((handle, i) => {
        const p = project(handle);
        return handle.kind === "rotate" ? (
          <g key={i}>
            <line x1={stem.x} y1={stem.y} x2={p.x} y2={p.y} />
            <circle cx={p.x} cy={p.y} r={5} />
          </g>
        ) : (
          <rect key={i} x={p.x - 4} y={p.y - 4} width={8} height={8} rx={1} />
        );
      })}
    </svg>
  );
}
