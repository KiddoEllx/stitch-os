import type { Change, Edit } from "./selection";
import type { Reference } from "./reference";

type Source = Edit["source"];
type Entry = {
  name: string;
  source: Source;
  bytes: number;
  baseline: boolean;
  embedded?: Reference;
};
export type Timeline = {
  entries: readonly Entry[];
  cursor: number;
};

// Reference edits share the unchanged source and one immutable raster. Allow
// two full-size display copies so a maximum-size replacement can be undone.
const maxStates = 51;
const maxBytes = 32 * 1024 * 1024;
const maxPreviews = 18 * 1024 * 1024;

export function retained(entries: readonly Entry[]) {
  const assets = new Set<Reference["raster"]>();
  const sources = new Set<Source>();
  let bytes = 0,
    previews = 0;
  for (const entry of entries) {
    if (!sources.has(entry.source)) {
      bytes += entry.bytes;
      sources.add(entry.source);
    }
    const asset = entry.embedded?.raster;
    if (asset && !assets.has(asset)) {
      bytes += asset.original.size;
      previews += asset.bitmap.width * asset.bitmap.height * 4;
      assets.add(asset);
    }
  }
  return { bytes, previews };
}

// The worker returns a fresh JSON tree. Reuse unchanged subtrees by value,
// including rails, guides and nested parameter data outside the TS view types.
function share(previous: unknown, next: unknown): unknown {
  if (
    previous === next ||
    !previous ||
    !next ||
    typeof previous !== "object" ||
    typeof next !== "object" ||
    Array.isArray(previous) !== Array.isArray(next)
  )
    return next;
  const before = previous as Record<string, unknown>;
  const after = next as Record<string, unknown>;
  const keys = Object.keys(after);
  let same = keys.length === Object.keys(before).length;
  const result = Array.isArray(next) ? [...next] : { ...after };
  for (const key of keys) {
    const child = share(before[key], after[key]);
    if (child !== before[key]) same = false;
    if (child !== after[key]) (result as Record<string, unknown>)[key] = child;
  }
  return same ? previous : result;
}

export function matchesSource(expected: Source, returned: Source) {
  return share(expected, returned) === expected;
}

export function record(
  source: Source,
  name: string,
  history?: Timeline,
  embedded?: Reference,
): Timeline {
  const entries = history ? history.entries.slice(0, history.cursor + 1) : [];
  const previous = entries.at(-1);
  const bytes =
    previous?.source === source
      ? previous.bytes
      : new TextEncoder().encode(JSON.stringify(source)).byteLength;
  entries.push({
    name,
    bytes,
    baseline: !history,
    embedded,
    source: share(entries.at(-1)?.source, source) as Source,
  });
  while (entries.length > 1) {
    const { bytes, previews } = retained(entries);
    if (
      entries.length <= maxStates &&
      bytes <= maxBytes &&
      previews <= maxPreviews
    )
      break;
    entries.shift();
  }
  return { entries, cursor: entries.length - 1 };
}

export function actionName(change: Change) {
  if ("path" in change)
    return typeof change.target === "string" ? "Edit nodes" : "Draw Pen path";
  if ("properties" in change)
    return change.create_tatami
      ? "Create Tatami copy"
      : "Edit stitch properties";
  if ("profile" in change)
    return change.profile === "workspace-v2"
      ? "Turn on lock stitches"
      : "Turn off lock stitches";
  if ("thread_action" in change)
    return {
      create: "Create thread",
      duplicate: "Duplicate thread",
      delete: "Delete thread",
      edit: "Edit shared thread",
      assign: "Assign thread",
      fork: "Create and assign thread",
    }[change.thread_action];
  if ("action" in change) {
    const noun = change.object_ids?.length
      ? change.object_ids.length === 1
        ? "object"
        : "objects"
      : "layer";
    if (change.action === "lock") return "Toggle " + noun + " lock";
    if (change.action === "visibility") return "Toggle " + noun + " visibility";
    return (
      change.action[0]!.toUpperCase() + change.action.slice(1) + " " + noun
    );
  }
  const [a, b, c, d] = change.matrix;
  if (b || c) return "Rotate selection";
  if (a < 0 || d < 0) return "Flip selection";
  return a === 1 && d === 1 ? "Move selection" : "Resize selection";
}
