import { invoke } from "@tauri-apps/api/core";
import type { Loaded } from "./load";
import { readRaster, type Reference, type Removal } from "./reference";
import {
  extended,
  view,
  validRemoval,
  validColorLimit,
  validSeparation,
  validCleanup,
  validColorRule,
  isColorWidth,
  rgbBytes,
} from "./imageGeometry";
import { controls, enhanced, neutral, validEnhancement } from "./enhancement";

const headers = [0, 0, 52, 80, 120, 122, 128, 129, 130, 131, 131] as const;
function version(image: Reference) {
  if (image.distinctColors) return 10;
  if (image.minColorWidth) return 9;
  if (image.hiddenColors) return 8;
  if (image.maxColors !== undefined) return 7;
  if (image.removal) return 6;
  if (image.enhancement?.noise) return 5;
  if (enhanced(image.enhancement)) return 4;
  return extended(image) ? 3 : 2;
}
export const headerSize = (image: Reference) =>
  headers[version(image)] + 3 * (image.hiddenColors?.length ?? 0);
const magic = new TextEncoder().encode("STITCHOS");
const maxProject = 16 * 1024 * 1024;

export function snapshot(data: Loaded) {
  return data.snapshot.byteLength
    ? data.snapshot.slice(0)
    : new TextEncoder().encode(JSON.stringify(data.replay.source));
}

// A reference-only edit never changes the canonical embroidery serialization.
const sizes = new WeakMap<Loaded["replay"], number>();
export async function spaceError(data: Loaded, image: Reference) {
  let base = sizes.get(data.replay);
  if (base === undefined) {
    const result = await invoke<ArrayBuffer>("stitch_preview", snapshot(data), {
      headers: { "x-preview-kind": "workspace-size" },
    });
    base = Number(new TextDecoder().decode(result));
    if (!Number.isSafeInteger(base) || base < 1)
      throw Error("Cannot measure project size.");
    sizes.set(data.replay, base);
  }
  const needed = headerSize(image) + image.raster.original.size;
  if (base + needed <= maxProject) return "";
  return `Reference requires ${needed.toLocaleString()} bytes; ${Math.max(0, maxProject - base).toLocaleString()} available. Project requires ${(base + needed).toLocaleString()} bytes (16 MiB limit). Choose Session only or a smaller image.`;
}

export async function portableSnapshot(
  bytes: ArrayBuffer | Uint8Array,
  image: Reference,
) {
  const { raster, x, y, width, opacity, visible } = image;
  if (!validSeparation(image)) throw Error("Invalid color separation.");
  if (!validCleanup(image)) throw Error("Invalid minimum color width.");
  if (!validColorRule(image)) throw Error("Invalid color rule.");
  const headerBytes = headerSize(image);
  const prefix = new Uint8Array(headerBytes);
  prefix.set(magic);
  const header = new DataView(prefix.buffer);
  header.setUint8(8, version(image));
  header.setUint8(9, raster.format);
  header.setUint8(10, Number(visible));
  header.setUint8(11, opacity);
  header.setUint32(12, raster.pixelsWide, true);
  header.setUint32(16, raster.pixelsHigh, true);
  header.setUint32(20, raster.original.size, true);
  header.setFloat64(24, x, true);
  header.setFloat64(32, y, true);
  header.setFloat64(40, width, true);
  if (headerBytes >= 80) {
    const { crop, height, angle, flipX, flipY, locked } = view(image);
    [crop.left, crop.top, crop.width, crop.height].forEach((value, i) =>
      header.setUint16(52 + 2 * i, value, true),
    );
    header.setFloat64(60, height, true);
    header.setFloat64(68, angle, true);
    header.setUint32(
      76,
      Number(flipX) + 2 * Number(flipY) + 4 * Number(locked),
      true,
    );
  }
  if (headerBytes >= 120) {
    const settings = image.enhancement ?? neutral;
    if (!validEnhancement(settings))
      throw Error("Invalid reference enhancement settings.");
    controls.forEach(([key], i) =>
      header.setFloat64(80 + i * 8, settings[key], true),
    );
    if (settings.noise) {
      header.setUint8(120, settings.noise.method === "bilateral" ? 1 : 2);
      header.setUint8(121, settings.noise.strength);
    }
  }
  if (image.removal) {
    if (!validRemoval(image, image.removal))
      throw Error("Invalid background removal settings.");
    const { x, y, mode, tolerance } = image.removal;
    header.setUint16(122, x, true);
    header.setUint16(124, y, true);
    header.setUint8(126, mode === "connected" ? 1 : 2);
    header.setUint8(127, tolerance);
  }
  if (image.maxColors !== undefined) {
    if (!validColorLimit(image.maxColors)) throw Error("Invalid color limit.");
    header.setUint8(128, image.maxColors);
  }
  if (image.hiddenColors) {
    prefix[129] = image.hiddenColors.length;
    prefix.set(image.hiddenColors.flatMap(rgbBytes), 130);
  }
  // Last header byte in versions 9 and 10. A zero hidden count is allowed there,
  // and in version 10 a zero width means Off.
  if (image.minColorWidth) prefix[headerBytes - 1] = image.minColorWidth;
  // The native writer validates the original and fills the CRC before replacement.
  const packet = new Uint8Array(
    headerBytes + raster.original.size + bytes.byteLength,
  );
  packet.set(prefix);
  packet.set(new Uint8Array(await raster.original.arrayBuffer()), headerBytes);
  packet.set(new Uint8Array(bytes), headerBytes + raster.original.size);
  return packet;
}

// Native Open has verified the disk header, raster and workspace. Its binary
// response includes display pixels only for the renderer, before the JSON.
export async function unpackProject(
  result: ArrayBuffer,
): Promise<{ response: ArrayBuffer; embedded?: Reference }> {
  const bytes = new Uint8Array(result);
  if (!magic.every((b, i) => bytes[i] === b)) return { response: result };
  const base = headers[bytes[8] ?? 0];
  if (!base) throw Error("Invalid embedded image.");
  const count = base >= 130 ? (bytes[129] ?? 0) : 0;
  if (count > 32 || (base === 130 && !count))
    throw Error("Invalid color separation.");
  const headerBytes = base + 3 * count;
  if (result.byteLength < headerBytes + 16)
    throw Error("Incomplete embedded image.");
  const header = new DataView(result);
  const w = header.getUint32(headerBytes + 8, true),
    h = header.getUint32(headerBytes + 12, true);
  const end = headerBytes + 16 + 4 * w * h + header.getUint32(20, true);
  if (end >= result.byteLength) throw Error("Invalid embedded image.");
  const flags = headerBytes >= 80 ? header.getUint32(76, true) : 0;
  const enhancement = { ...neutral };
  if (
    headerBytes === 122 ||
    (headerBytes >= 128 && (bytes[120] || bytes[121]))
  ) {
    const method = bytes[120];
    if (method !== 1 && method !== 2)
      throw Error("Invalid noise reduction method.");
    enhancement.noise = {
      method: method === 1 ? "bilateral" : "median",
      strength: header.getUint8(121),
    };
  }
  if (headerBytes >= 120) {
    controls.forEach(([key], i) => {
      enhancement[key] = header.getFloat64(80 + i * 8, true);
    });
    if (!validEnhancement(enhancement))
      throw Error("Invalid reference enhancement settings.");
  }
  let removal: Removal | undefined;
  const maxColors = headerBytes >= 129 ? header.getUint8(128) : undefined;
  if (maxColors !== undefined && !validColorLimit(maxColors))
    throw Error("Invalid color limit.");
  if (
    headerBytes === 128 ||
    (headerBytes >= 129 && bytes.subarray(122, 128).some(Boolean))
  ) {
    const x = header.getUint16(122, true),
      y = header.getUint16(124, true);
    if (
      x >= header.getUint32(12, true) ||
      y >= header.getUint32(16, true) ||
      (bytes[126] !== 1 && bytes[126] !== 2)
    )
      throw Error("Invalid background removal settings.");
    removal = {
      x,
      y,
      mode: bytes[126] === 1 ? "connected" : "all",
      tolerance: header.getUint8(127),
    };
  }
  const hiddenColors = count
    ? Array.from(
        { length: count },
        (_, i) =>
          "#" +
          Array.from(bytes.subarray(130 + 3 * i, 133 + 3 * i), (n) =>
            n.toString(16).padStart(2, "0"),
          )
            .join("")
            .toUpperCase(),
      )
    : undefined;
  if (hiddenColors?.some((hex, i) => i > 0 && hex <= hiddenColors[i - 1]!))
    throw Error("Invalid color separation.");
  const distinctColors = bytes[8] === 10 || undefined;
  const width = base === 131 ? bytes[headerBytes - 1] : undefined;
  const minColorWidth = distinctColors && !width ? undefined : width;
  if (minColorWidth !== undefined && !isColorWidth(minColorWidth))
    throw Error("Invalid minimum color width.");
  const transform =
    headerBytes >= 80
      ? {
          crop: {
            left: header.getUint16(52, true),
            top: header.getUint16(54, true),
            width: header.getUint16(56, true),
            height: header.getUint16(58, true),
          },
          height: header.getFloat64(60, true),
          angle: header.getFloat64(68, true),
          flipX: !!(flags & 1),
          flipY: !!(flags & 2),
          locked: !!(flags & 4),
        }
      : {};
  const raster = await readRaster(result.slice(headerBytes, end));
  return {
    response: result.slice(end),
    embedded: {
      ...transform,
      enhancement,
      removal,
      maxColors,
      hiddenColors,
      minColorWidth,
      distinctColors,
      raster,
      x: header.getFloat64(24, true),
      y: header.getFloat64(32, true),
      width: header.getFloat64(40, true),
      opacity: header.getUint8(11),
      visible: header.getUint8(10) === 1,
    },
  };
}
