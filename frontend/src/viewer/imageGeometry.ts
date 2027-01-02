import type { Point, Bounds } from "./replay";
import type { ColorWidth, Reference, Removal } from "./reference";
import { neutral, validEnhancement } from "./enhancement";

export type Crop = Readonly<{
  left: number;
  top: number;
  width: number;
  height: number;
}>;
export type ImageTransform = Readonly<{
  crop: Crop;
  height: number;
  angle: number;
  flipX: boolean;
  flipY: boolean;
  locked: boolean;
}>;
export type ImageView = Reference & Required<ImageTransform>;

export function fullCrop({ raster }: Reference): Crop {
  return {
    left: 0,
    top: 0,
    width: raster.pixelsWide,
    height: raster.pixelsHigh,
  };
}
export function view(image: Reference): ImageView {
  return {
    crop: fullCrop(image),
    height: (image.width * image.raster.pixelsHigh) / image.raster.pixelsWide,
    angle: 0,
    flipX: false,
    flipY: false,
    locked: true,
    ...image,
  };
}
export function extended(image: Reference) {
  const { crop, height, angle, flipX, flipY, locked, raster, width } =
    view(image);
  return !!(
    crop.left ||
    crop.top ||
    crop.width !== raster.pixelsWide ||
    crop.height !== raster.pixelsHigh ||
    angle ||
    flipX ||
    flipY ||
    !locked ||
    height !== (width * raster.pixelsHigh) / raster.pixelsWide
  );
}
export function validCrop(image: Reference, c: Crop) {
  return (
    [c.left, c.top, c.width, c.height].every(Number.isInteger) &&
    c.left >= 0 &&
    c.top >= 0 &&
    c.width > 0 &&
    c.height > 0 &&
    c.left + c.width <= image.raster.pixelsWide &&
    c.top + c.height <= image.raster.pixelsHigh
  );
}
function contains(crop: Crop, p: Point) {
  return (
    p.x >= crop.left &&
    p.y >= crop.top &&
    p.x < crop.left + crop.width &&
    p.y < crop.top + crop.height
  );
}
export function validRemoval(image: Reference, pick: Removal) {
  return (
    Number.isInteger(pick.x) &&
    Number.isInteger(pick.y) &&
    contains(fullCrop(image), pick) &&
    (pick.mode === "connected" || pick.mode === "all") &&
    Number.isInteger(pick.tolerance) &&
    pick.tolerance >= 0 &&
    pick.tolerance <= 255
  );
}
export function suspended(image: Reference) {
  return !!image.removal && !contains(view(image).crop, image.removal);
}
export function pickBackground(
  image: ImageView,
  point: Point,
): Removal | undefined {
  const pixel = mapping(image).toPixel(point);
  if (!contains(image.crop, pixel)) return;
  return {
    x: Math.floor(pixel.x),
    y: Math.floor(pixel.y),
    mode: image.removal?.mode ?? "connected",
    tolerance: image.removal?.tolerance ?? 0,
  };
}
export function validColorLimit(limit: number) {
  return Number.isInteger(limit) && limit >= 2 && limit <= 32;
}
export function isColorWidth(n: number): n is ColorWidth {
  return n === 3 || n === 5 || n === 7;
}
export function validCleanup({ minColorWidth, maxColors }: Reference) {
  return (
    minColorWidth === undefined ||
    (maxColors !== undefined && isColorWidth(minColorWidth))
  );
}
export function validColorRule({ distinctColors, maxColors }: Reference) {
  return (
    distinctColors === undefined ||
    (distinctColors === true && maxColors !== undefined)
  );
}
export function validSeparation({ hiddenColors, maxColors }: Reference) {
  return (
    hiddenColors === undefined ||
    (maxColors !== undefined &&
      validColorLimit(maxColors) &&
      Array.isArray(hiddenColors) &&
      hiddenColors.length > 0 &&
      hiddenColors.length <= 32 &&
      hiddenColors.every(
        (hex, i) =>
          /^#[0-9A-F]{6}$/.test(hex) && (i === 0 || hex > hiddenColors[i - 1]!),
      ))
  );
}
export function rgbBytes(hex: string) {
  return [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16));
}
export function validView(image: ImageView) {
  return (
    validCrop(image, image.crop) &&
    (image.maxColors === undefined || validColorLimit(image.maxColors)) &&
    validSeparation(image) &&
    validCleanup(image) &&
    validColorRule(image) &&
    (image.removal === undefined || validRemoval(image, image.removal)) &&
    validEnhancement(image.enhancement ?? neutral) &&
    Math.abs(image.x) <= 1e6 &&
    Math.abs(image.y) <= 1e6 &&
    image.width >= 0.001 &&
    image.width <= 1e6 &&
    image.height >= 0.001 / 8192 &&
    image.height <= 8192e6 &&
    Math.abs(image.angle) <= 180
  );
}
export function normalizeAngle(angle: number) {
  const a = angle % 360;
  return a > 180 ? a - 360 : a <= -180 ? a + 360 : a;
}

// Pixel edges in the already oriented original. Y runs down in source space,
// up in the design. Positive rotation is counterclockwise in design space.
export function mapping(image: ImageView) {
  const { x, y, width, height, crop, angle, flipX, flipY } = image;
  const radians = (normalizeAngle(angle) * Math.PI) / 180;
  const cos = Math.cos(radians),
    sin = Math.sin(radians);
  const sx = (flipX ? -width : width) / crop.width,
    sy = (flipY ? height : -height) / crop.height;
  const u = crop.left + crop.width / 2,
    v = crop.top + crop.height / 2;
  function toWorld(px: number, py: number): Point {
    const a = (px - u) * sx,
      b = (py - v) * sy;
    return { x: x + cos * a - sin * b, y: y + sin * a + cos * b };
  }
  function toPixel(p: Point): Point {
    const dx = p.x - x,
      dy = p.y - y;
    return {
      x: u + (dx * cos + dy * sin) / sx,
      y: v + (dy * cos - dx * sin) / sy,
    };
  }
  // Normalized coordinates on the visible rectangle, also used by handles.
  const at = (a: number, b: number) =>
    toWorld(crop.left + a * crop.width, crop.top + b * crop.height);
  return { toWorld, toPixel, at, sx, sy, cos, sin };
}
export function imageBounds(image: Reference): Bounds {
  const frame = view(image);
  const { at } = mapping(frame);
  const corners = [at(0, 0), at(1, 0), at(1, 1), at(0, 1)];
  const xs = corners.map((p) => p.x),
    ys = corners.map((p) => p.y);
  return {
    left: Math.min(...xs),
    right: Math.max(...xs),
    top: Math.max(...ys),
    bottom: Math.min(...ys),
  };
}
export function recrop(image: ImageView, crop: Crop): ImageView {
  if (!validCrop(image, crop))
    throw Error("Crop must be inside the original image.");
  if (
    crop.left === image.crop.left &&
    crop.top === image.crop.top &&
    crop.width === image.crop.width &&
    crop.height === image.crop.height
  )
    return image;
  const { toWorld, sx, sy } = mapping(image);
  const center = toWorld(
    crop.left + crop.width / 2,
    crop.top + crop.height / 2,
  );
  return {
    ...image,
    ...center,
    crop,
    width: Math.abs(sx) * crop.width,
    height: Math.abs(sy) * crop.height,
  };
}
export function resizeImage(
  image: ImageView,
  key: "width" | "height",
  value: number,
): ImageView {
  if (!image.locked) return { ...image, [key]: value };
  if (!extended(image) && key === "width")
    return {
      ...image,
      width: value,
      height: (value * image.raster.pixelsHigh) / image.raster.pixelsWide,
    };
  return key === "width"
    ? { ...image, width: value, height: (value * image.height) / image.width }
    : { ...image, height: value, width: (value * image.width) / image.height };
}
export function resetTransform(image: ImageView): ImageView {
  const { raster, visible, opacity, crop } = image;
  return view({
    enhancement: image.enhancement,
    removal: image.removal,
    maxColors: image.maxColors,
    hiddenColors: image.hiddenColors,
    minColorWidth: image.minColorWidth,
    distinctColors: image.distinctColors,
    raster,
    visible,
    opacity,
    crop,
    x: 0,
    y: 0,
    width: 100,
    height: (100 * crop.height) / crop.width,
  });
}
export const handles = [
  [0, 0],
  [0.5, 0],
  [1, 0],
  [1, 0.5],
  [1, 1],
  [0.5, 1],
  [0, 1],
  [0, 0.5],
] as const;
export type Handle = (typeof handles)[number];
export type ImageMode =
  | "Crop"
  | "Transform"
  | "Enhance"
  | "Background Removal"
  | "Color Quantization"
  | "Color Separation";
const clamp = (n: number, min: number, max: number) =>
  Math.max(min, Math.min(max, n));

// All deltas are relative to the press, never to the previous mouse sample.
export function imageGesture(
  image: ImageView,
  mode: ImageMode,
  start: Point,
  scale: number,
) {
  if (mode !== "Crop" && mode !== "Transform") return;
  const { at, toPixel, sx, sy } = mapping(image);
  const origin = toPixel(start);
  const { left, top, width, height } = image.crop;
  let nearest = 10 / scale;
  let handle: Handle | undefined;
  for (const candidate of handles) {
    const p = at(candidate[0], candidate[1]);
    const distance = Math.hypot(p.x - start.x, p.y - start.y);
    if (distance <= nearest) {
      handle = candidate;
      nearest = distance;
    }
  }
  // The whole edge is draggable; the corner targets take precedence.
  if (!handle) {
    const x = (origin.x - left) * Math.abs(sx) * scale;
    const y = (origin.y - top) * Math.abs(sy) * scale;
    const right = image.width * scale - x,
      bottom = image.height * scale - y;
    const distance = Math.min(x, y, right, bottom);
    if (distance < -5) return;
    if (distance < 5) {
      if (distance === x) handle = handles[7];
      else if (distance === right) handle = handles[3];
      else if (distance === y) handle = handles[1];
      else handle = handles[5];
    }
  }
  if (!handle) {
    return (p: Point) => ({
      ...image,
      x: image.x + (p.x - start.x),
      y: image.y + (p.y - start.y),
    });
  }
  const [a, b] = handle;
  return (p: Point): ImageView => {
    const pixel = toPixel(p);
    const dx = pixel.x - origin.x,
      dy = pixel.y - origin.y;
    if (mode === "Crop") {
      const x =
        a === 0 ? clamp(left + Math.round(dx), 0, left + width - 1) : left;
      const y =
        b === 0 ? clamp(top + Math.round(dy), 0, top + height - 1) : top;
      const right =
        a === 1
          ? clamp(
              left + width + Math.round(dx),
              left + 1,
              image.raster.pixelsWide,
            )
          : left + width;
      const bottom =
        b === 1
          ? clamp(
              top + height + Math.round(dy),
              top + 1,
              image.raster.pixelsHigh,
            )
          : top + height;
      return recrop(image, {
        left: x,
        top: y,
        width: right - x,
        height: bottom - y,
      });
    }
    // Keep the opposite corner or edge midpoint stationary.
    const dw = (2 * a - 1) * dx * Math.abs(sx),
      dh = (2 * b - 1) * dy * Math.abs(sy);
    let w = image.width + dw,
      h = image.height + dh;
    if (image.locked) {
      const factor =
        a === 0.5
          ? h / image.height
          : b === 0.5
            ? w / image.width
            : (w * image.width + h * image.height) /
              (image.width ** 2 + image.height ** 2);
      w = image.width * factor;
      h = image.height * factor;
    }
    const anchor = at(1 - a, 1 - b);
    const next = { ...image, width: w, height: h };
    const moved = mapping(next).at(1 - a, 1 - b);
    return {
      ...next,
      x: image.x + (anchor.x - moved.x),
      y: image.y + (anchor.y - moved.y),
    };
  };
}
