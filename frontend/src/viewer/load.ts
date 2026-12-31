import { invoke, isTauri } from "@tauri-apps/api/core";
import { blankReplay, type Replay } from "./replay";
import type { Edit } from "./selection";
import type { Reference } from "./reference";
import { unpackProject } from "./portable";

export type NativeInput = { id: string; recover: boolean };
export type Input = "blank" | "motif" | "hole" | "line" | File | NativeInput;
export interface Loaded {
  replay: Replay;
  input: Input;
  snapshot: ArrayBuffer;
  filename?: string;
  embedded?: Reference;
}

export async function load(
  input: Input,
  signal: AbortSignal,
  edit?: Edit,
  restore?: Edit["source"],
): Promise<Loaded | null> {
  if (input === "blank" && !edit && !restore)
    return { input, replay: blankReplay(), snapshot: new ArrayBuffer(0) };
  const native = typeof input === "object" && !(input instanceof File);
  const kind = restore
    ? "restore"
    : edit
      ? "path" in edit
        ? "path"
        : "action" in edit
          ? "layers"
          : "properties" in edit
            ? "properties"
            : "thread_action" in edit
              ? "threads"
              : "profile" in edit
                ? "profile"
                : "transform"
      : typeof input === "string"
        ? input
        : "project";
  if (input instanceof File && input.size > 12 * 1024 * 1024)
    throw Error("Choose a project JSON up to 12 MiB.");
  if (!isTauri())
    throw Error("Use npm run dev to launch the Windows desktop app.");
  const bytes =
    edit || restore
      ? new TextEncoder().encode(JSON.stringify(edit ?? restore))
      : !(input instanceof File)
        ? new Uint8Array(1)
        : new Uint8Array(await input.arrayBuffer());
  signal.throwIfAborted();
  const start = performance.now();
  let filename: string | undefined;
  let response: ArrayBuffer;
  let embedded: Reference | undefined;
  if (native && !edit && !restore) {
    const result = await invoke<ArrayBuffer>("open_project", input);
    if (!result.byteLength) return null;
    const end = new Uint8Array(result).indexOf(10);
    if (end < 0) throw Error("Incomplete project response.");
    filename = new TextDecoder().decode(result.slice(0, end)) || undefined;
    signal.throwIfAborted();
    ({ response, embedded } = await unpackProject(result.slice(end + 1)));
  } else {
    response = await invoke<ArrayBuffer>("stitch_preview", bytes, {
      headers: { "x-preview-kind": kind },
    });
  }
  const roundTripMs = performance.now() - start;
  if (signal.aborted) {
    embedded?.raster.bitmap.close();
    signal.throwIfAborted();
  }
  if (edit && !response.byteLength) return null;
  return new Promise<Loaded>((resolve, reject) => {
    const worker = new Worker(new URL("./preview.worker.ts", import.meta.url), {
      type: "module",
    });
    function finish() {
      signal.removeEventListener("abort", cancel);
      worker.terminate();
    }
    function cancel() {
      finish();
      reject(signal.reason);
    }
    signal.addEventListener("abort", cancel, { once: true });
    worker.onmessage = ({ data }) => {
      finish();
      if (data.error) reject(Error(data.error));
      else {
        if (import.meta.env.DEV) {
          performance.clearMeasures("viewer.load");
          performance.measure("viewer.load", {
            start,
            detail: { roundTripMs, indexMs: data.indexMs },
          });
        }
        resolve({
          replay: data.replay,
          input,
          snapshot: data.snapshot,
          filename,
          embedded,
        });
      }
    };
    worker.onerror = () => {
      finish();
      reject(Error("Cannot read preview. Try reopening the project."));
    };
    worker.postMessage(response, [response]);
  }).catch((err: unknown) => {
    embedded?.raster.bitmap.close();
    throw err;
  });
}
