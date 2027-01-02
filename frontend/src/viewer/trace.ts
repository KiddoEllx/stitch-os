import { mapping, type ImageView } from "./imageGeometry";
import type { Point } from "./replay";

// Closed boundaries in design millimeters. The last point joins the first.
export type TracedArea = Readonly<{
  exterior: readonly Point[];
  holes: readonly (readonly Point[])[];
}>;
export type Trace = Readonly<{
  areas: readonly TracedArea[];
  holes: number;
  points: number;
  ignored: number;
  repaired: number;
  // Pixels of the color that are less than half opaque.
  faint: number;
  // See-through holes that were too small to keep.
  filled: number;
}>;

// Starting values for a preview, not sewing recommendations.
export const traceDefaults = { minArea: "1", tolerance: "0.1" };
export const traceLimits = { minArea: 10000, tolerance: 10 } as const;
export type TraceField = keyof typeof traceLimits;

export function traceValue(field: TraceField, text: string) {
  const n = text.trim() ? Number(text) : NaN;
  return n >= 0 && n <= traceLimits[field] ? n : undefined;
}

// Rust returns whole pixel edges of the crop. Only the placement turns them
// into millimeters, with the same mapping that draws the image.
export function readTrace(packet: ArrayBuffer, image: ImageView): Trace {
  const invalid = () => Error("Incomplete trace. Try again.");
  if (packet.byteLength < 20 || packet.byteLength % 4) throw invalid();
  const data = new DataView(packet);
  const words = packet.byteLength / 4;
  const word = (i: number) => data.getUint32(4 * i, true);
  const count = word(0);
  let next = 5;
  const shapes: number[][] = [];
  let holes = 0,
    points = 0;
  for (let i = 0; i < count; i++) {
    const rings = next < words ? word(next++) : 0;
    if (!rings || next + rings > words) throw invalid();
    const lengths = Array.from({ length: rings }, () => word(next++));
    if (lengths.some((n) => n < 3)) throw invalid();
    shapes.push(lengths);
    holes += rings - 1;
    points += lengths.reduce((a, b) => a + b, 0);
  }
  if (next + points !== words) throw invalid();
  const { crop } = image;
  const { toWorld } = mapping(image);
  let offset = 4 * next;
  const ring = (length: number) =>
    Array.from({ length }, () => {
      const x = data.getUint16(offset, true),
        y = data.getUint16(offset + 2, true);
      offset += 4;
      if (x > crop.width || y > crop.height) throw invalid();
      return toWorld(crop.left + x, crop.top + y);
    });
  const areas = shapes.map(([exterior, ...rest]) => ({
    exterior: ring(exterior!),
    holes: rest.map(ring),
  }));
  return {
    areas,
    holes,
    points,
    ignored: word(1),
    repaired: word(2),
    faint: word(3),
    filled: word(4),
  };
}

export function tracePath({ areas }: Trace) {
  const ring = (points: readonly Point[]) =>
    "M" + points.map(({ x, y }) => x + " " + y).join("L") + "Z";
  return areas
    .flatMap(({ exterior, holes }) => [exterior, ...holes].map(ring))
    .join("");
}
