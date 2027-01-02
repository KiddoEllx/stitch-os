import { invoke } from "@tauri-apps/api/core";
import { screen, type Camera } from "./draw";
import { extended, mapping, view, type ImageTransform } from "./imageGeometry";
import { controls, neutral, type Enhancement } from "./enhancement";
export { imageBounds } from "./imageGeometry";

export type Raster = Readonly<{
  format: 1 | 2;
  id: string;
  original: Blob;
  bitmap: ImageBitmap;
  pixelsWide: number;
  pixelsHigh: number;
}>;

export type Removal = Readonly<{
  x: number;
  y: number;
  mode: "connected" | "all";
  tolerance: number;
}>;

// Source pixels. Undefined means Off.
export const colorWidths = [3, 5, 7] as const;
export type ColorWidth = (typeof colorWidths)[number];

export type Reference = Partial<ImageTransform> &
  Readonly<{
    raster: Raster;
    x: number;
    y: number;
    width: number;
    opacity: number;
    visible: boolean;
    enhancement?: Enhancement;
    removal?: Removal;
    maxColors?: number;
    // Keeps clearly different colors apart. Unset means the earlier rule of
    // projects saved before version 10.
    distinctColors?: true;
    hiddenColors?: readonly string[];
    minColorWidth?: ColorWidth;
  }>;

export const initialPlacement = { x: 0, y: 0, width: 100 };

export async function pickRaster(): Promise<Raster | null> {
  const packet = await invoke<ArrayBuffer>("import_reference");
  if (!packet.byteLength) return null;
  return readRaster(packet);
}

export async function readRaster(packet: ArrayBuffer): Promise<Raster> {
  const invalid = "Incomplete image preview. Try importing the image again.";
  if (packet.byteLength < 16) throw Error(invalid);
  const header = new DataView(packet);
  const pixelsWide = header.getUint32(0, true);
  const pixelsHigh = header.getUint32(4, true);
  const w = header.getUint32(8, true);
  const h = header.getUint32(12, true);
  const offset = 16 + w * h * 4;
  if (
    !w ||
    !h ||
    !pixelsWide ||
    !pixelsHigh ||
    Math.max(w, h) > 1536 ||
    Math.max(pixelsWide, pixelsHigh) > 8192 ||
    pixelsWide * pixelsHigh > 8388608 ||
    packet.byteLength <= offset ||
    packet.byteLength - offset > 8 * 1024 * 1024
  )
    throw Error(invalid);
  const bytes = new Uint8Array(packet, offset);
  const format = bytes[0] === 0x89 ? 1 : 2;
  const original = new Blob([bytes]);
  const id = Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
    (v) => v.toString(16).padStart(2, "0"),
  ).join("");
  const pixels = new ImageData(
    new Uint8ClampedArray(packet, 16, w * h * 4),
    w,
    h,
  );
  const bitmap = await createImageBitmap(pixels);
  return { original, pixelsWide, pixelsHigh, bitmap, format, id };
}

export function referenceKey(image?: Reference) {
  if (!image) return;
  const { crop, height, angle, flipX, flipY, locked } = view(image);
  return JSON.stringify([
    image.raster.id,
    image.x,
    image.y,
    image.width,
    image.opacity,
    image.visible,
    crop.left,
    crop.top,
    crop.width,
    crop.height,
    height,
    angle,
    flipX,
    flipY,
    locked,
    ...controls.map(([key]) => (image.enhancement ?? neutral)[key]),
    image.enhancement?.noise?.method,
    image.enhancement?.noise?.strength,
    image.removal?.x,
    image.removal?.y,
    image.removal?.mode,
    image.removal?.tolerance,
    image.maxColors,
    image.hiddenColors,
    image.minColorWidth,
    image.distinctColors,
  ]);
}

export function heightMm(image: Reference) {
  return view(image).height;
}

export function paintReference(
  ctx: CanvasRenderingContext2D,
  ref: Reference,
  camera: Camera,
  w: number,
  h: number,
  processed?: ImageBitmap,
) {
  const frame = view(ref);
  const { at, cos, sin, sx, sy } = mapping(frame);
  const p = screen(at(0, 0), camera, w, h);
  ctx.save();
  ctx.globalAlpha = ref.opacity / 100;
  if (extended(ref)) {
    const { crop, raster } = frame;
    const rx = raster.bitmap.width / raster.pixelsWide,
      ry = raster.bitmap.height / raster.pixelsHigh;
    const a = sx * camera.scale,
      b = sy * camera.scale;
    ctx.transform(cos * a, -sin * a, -sin * b, -cos * b, p.x, p.y);
    ctx.drawImage(
      processed ?? raster.bitmap,
      processed ? 0 : crop.left * rx,
      processed ? 0 : crop.top * ry,
      processed?.width ?? crop.width * rx,
      processed?.height ?? crop.height * ry,
      0,
      0,
      crop.width,
      crop.height,
    );
  } else
    ctx.drawImage(
      processed ?? ref.raster.bitmap,
      p.x,
      p.y,
      ref.width * camera.scale,
      heightMm(ref) * camera.scale,
    );
  ctx.restore();
}
