import { screen, type Camera } from "./draw";
import {
  handles,
  mapping,
  type ImageMode,
  type ImageView,
} from "./imageGeometry";

export function ImageFrame({
  image,
  mode,
  c,
  w,
  h,
}: {
  image: ImageView;
  mode: ImageMode;
  c: Camera;
  w: number;
  h: number;
}) {
  const { at, toWorld } = mapping(image);
  const point = (a: number, b: number) => screen(at(a, b), c, w, h);
  const corners = [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ] as const;
  if (
    mode === "Background Removal" ||
    mode === "Color Quantization" ||
    mode === "Color Separation"
  ) {
    const polygon = corners
      .map(([a, b]) => {
        const { x, y } = point(a, b);
        return `${x}px ${y}px`;
      })
      .join(",");
    return (
      <div
        aria-hidden="true"
        className="background-checker"
        style={{ clipPath: `polygon(${polygon})` }}
      />
    );
  }
  const points = (full: boolean) =>
    corners
      .map(([a, b]) => {
        const p = full
          ? screen(
              toWorld(a * image.raster.pixelsWide, b * image.raster.pixelsHigh),
              c,
              w,
              h,
            )
          : point(a, b);
        return `${p.x},${p.y}`;
      })
      .join(" ");
  const crop = mode === "Crop";
  const center = point(0.5, 0.5);
  return (
    <svg
      className={"image-frame " + (crop ? "cropping" : "resizing")}
      aria-hidden="true"
    >
      {crop && <polygon className="image-source" points={points(true)} />}
      <polygon className="image-edge" points={points(false)} />
      {crop &&
        [1 / 3, 2 / 3].flatMap((t) =>
          [true, false].map((vertical) => {
            const a = vertical ? point(t, 0) : point(0, t),
              b = vertical ? point(t, 1) : point(1, t);
            return (
              <line
                key={String(vertical) + t}
                x1={a.x}
                y1={a.y}
                x2={b.x}
                y2={b.y}
              />
            );
          }),
        )}
      <path
        d={`M${center.x - 7},${center.y}h14 M${center.x},${center.y - 7}v14`}
      />
      {handles.map(([a, b], i) => {
        const { x, y } = point(a, b);
        return (
          <rect
            key={i}
            data-handle={i}
            x={x - 5}
            y={y - 5}
            width={10}
            height={10}
            rx={crop ? 1 : 5}
            transform={`rotate(${-image.angle} ${x} ${y})`}
          />
        );
      })}
    </svg>
  );
}
