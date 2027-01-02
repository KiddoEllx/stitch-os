import { invoke } from "@tauri-apps/api/core";
import { useLayoutEffect, useRef, useState } from "react";
import { enhanced, neutral, validEnhancement } from "./enhancement";
import {
  suspended,
  validColorLimit,
  validCleanup,
  validColorRule,
  validSeparation,
  rgbBytes,
  validRemoval,
  view,
  type Crop,
} from "./imageGeometry";
import type { Reference, Removal } from "./reference";

export function parameters(image?: Reference, bypass = false, solo?: string) {
  if (!image) return "";
  let settings = image.enhancement ?? neutral;
  const { maxColors } = image;
  if (
    !validEnhancement(settings) ||
    !validSeparation(image) ||
    !validCleanup(image) ||
    !validColorRule(image) ||
    (maxColors !== undefined && !validColorLimit(maxColors)) ||
    (image.removal && !validRemoval(image, image.removal))
  )
    return "invalid";
  const removal = suspended(image) ? undefined : image.removal;
  if (bypass || !settings.noise?.strength)
    settings = { ...settings, noise: undefined };
  if (!enhanced(settings) && !removal && !maxColors) return "";
  return JSON.stringify({
    crop: view(image).crop,
    settings,
    removal,
    max_colors: maxColors,
    hidden_colors: image.hiddenColors?.map(rgbBytes),
    solo: solo ? rgbBytes(solo) : undefined,
    min_width: image.minColorWidth,
    distinct: image.distinctColors,
  });
}
async function preview(original: Blob, params: string, active: () => boolean) {
  if (params === "invalid") throw Error("Invalid settings.");
  const source = await original.arrayBuffer();
  if (!active()) return;
  const packet = await invoke<ArrayBuffer>(
    "enhance_reference",
    new Uint8Array(source),
    { headers: { "x-enhancement": params } },
  );
  if (!active()) return;
  const header = new DataView(packet);
  const w = header.getUint32(0, true),
    h = header.getUint32(4, true);
  const {
    removal,
    crop,
    max_colors,
    min_width,
  }: {
    removal?: Removal;
    crop: Crop;
    max_colors?: number;
    min_width?: number;
  } = JSON.parse(params);
  const color = (index: number) =>
    "#" +
    Array.from(new Uint8Array(packet, index, 3), (c) =>
      c.toString(16).padStart(2, "0"),
    )
      .join("")
      .toUpperCase();
  let offset = removal ? 16 : 8;
  let palette: string[] | undefined;
  let counts: number[] | undefined;
  let cleaned: Cleaned | undefined;
  if (max_colors) {
    const n = header.getUint8(offset++);
    if (n > max_colors || n > crop.width * crop.height)
      throw Error("Invalid palette size.");
    palette = Array.from({ length: n }, (_, i) => color(offset + i * 3));
    if (palette.some((hex, i) => i > 0 && hex <= palette![i - 1]!))
      throw Error("Invalid palette order.");
    offset += n * 3;
    counts = Array.from({ length: n }, (_, i) =>
      header.getUint32(offset + 4 * i, true),
    );
    if (
      counts.some((count) => !count) ||
      counts.reduce((a, b) => a + b, 0) > crop.width * crop.height
    )
      throw Error("Invalid color separation counts.");
    offset += 4 * n;
    if (min_width) {
      cleaned = {
        changed: header.getUint32(offset, true),
        left: header.getUint32(offset + 4, true),
      };
      if (cleaned.changed + cleaned.left > counts.reduce((a, b) => a + b, 0))
        throw Error("Invalid color cleanup counts.");
      offset += 8;
    }
  }
  if (
    !w ||
    !h ||
    Math.max(w, h) > 1536 ||
    packet.byteLength !== offset + 4 * w * h
  )
    throw Error("Incomplete enhancement preview.");
  let sample;
  if (removal) {
    const count = header.getUint32(12, true);
    if (!count || count > crop.width * crop.height || !header.getUint8(11))
      throw Error("Invalid background preview.");
    sample = { hex: color(8), count };
  }
  const bitmap = await createImageBitmap(
    new ImageData(new Uint8ClampedArray(packet, offset), w, h),
  );
  return { bitmap, sample, palette, counts, cleaned };
}

// Source pixels recolored by the minimum width, and thin ones with nothing in reach.
type Cleaned = { changed: number; left: number };
type Frame = {
  key: string;
  area: string;
  bitmap: ImageBitmap;
  sample?: { hex: string; count: number };
  palette?: string[];
  counts?: number[];
  cleaned?: Cleaned;
  upstream: string;
};
// Keep the committed result available for immediate Cancel. No derived pixels
// enter history. A slow render can only be followed by the latest live request.
export function useEnhancement(
  committed?: Reference,
  draft?: Reference,
  bypass = false,
  solo?: string,
) {
  const image = draft ?? committed;
  const original = image?.raster.original;
  const params = parameters(image, bypass, solo);
  const id = image?.raster.id;
  const key = params ? id + params : "";
  const upstream = image?.maxColors
    ? id + parameters({ ...image, hiddenColors: undefined }, bypass)
    : "";
  const area = image && key ? id + JSON.stringify(view(image).crop) : "";
  const drafting = !!draft;
  const saved = parameters(committed);
  const keep = saved ? committed?.raster.id + saved : "";
  const [frames, setFrames] = useState<Frame[]>([]);
  const [failed, fail] = useState<{ key: string; transparent: boolean }>();
  const [attempt, retry] = useState(0);
  const tail = useRef(Promise.resolve());
  const current = frames.find((frame) => frame.key === key);
  const previous = frames.find((frame) => frame.key === keep);
  // Pin the confirmed draft during comparison so returning is immediate.
  const adjusted =
    bypass || solo
      ? frames.find((frame) => frame.key === id + parameters(image))
      : undefined;
  if (!drafting && frames.some((frame) => frame.key !== key))
    setFrames(current ? [current] : []);
  if (failed && failed.key !== key) fail(undefined);
  const owned = useRef(new Set<ImageBitmap>());
  useLayoutEffect(() => {
    const live = new Set(frames.map((frame) => frame.bitmap));
    for (const bitmap of owned.current) if (!live.has(bitmap)) bitmap.close();
    owned.current = live;
  }, [frames]);
  useLayoutEffect(
    () => () => {
      for (const bitmap of owned.current) bitmap.close();
    },
    [],
  );
  useLayoutEffect(() => {
    if (!original || !key || current || failed?.key === key) return;
    let active = true;
    const timer = window.setTimeout(
      () => {
        tail.current = tail.current.then(async () => {
          if (!active) return;
          try {
            const result = await preview(original, params, () => active);
            if (!result) return;
            const { bitmap } = result;
            if (!active) {
              bitmap.close();
              return;
            }
            owned.current.add(bitmap);
            const frame = { key, area, upstream, ...result };
            const next = previous ? [previous] : [];
            if (adjusted && adjusted !== previous) next.push(adjusted);
            setFrames([...next, frame]);
            fail(undefined);
          } catch (reason) {
            if (active)
              fail({
                key,
                transparent:
                  reason === "Pick a nontransparent background pixel.",
              });
          }
        });
      },
      drafting ? 90 : 0,
    );
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [
    original,
    key,
    params,
    current,
    previous,
    adjusted,
    attempt,
    drafting,
    area,
    upstream,
    failed,
  ]);
  const error = !!key && !current && key === failed?.key;
  const last = error ? previous : frames.at(-1);
  // Keep the rows interactive during visibility changes only.
  const planes =
    current ?? (upstream && last?.upstream === upstream ? last : undefined);
  return {
    sample: current?.sample,
    palette: planes?.palette,
    counts: planes?.counts,
    cleaned: planes?.cleaned,
    transparent: error && failed.transparent,
    bitmap: current?.bitmap ?? (last?.area === area ? last.bitmap : undefined),
    pending: !!key && !current && !error,
    error,
    retry: () => {
      fail(undefined);
      retry((n) => n + 1);
    },
  };
}
