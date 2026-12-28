import { invoke, isTauri } from "@tauri-apps/api/core";
import type { Replay } from "./replay";

export type Input = "motif" | "hole" | File;
export interface Loaded {
  replay: Replay;
  input: Input;
  snapshot: ArrayBuffer;
}

export async function load(input: Input, signal: AbortSignal): Promise<Loaded> {
  const kind = typeof input === "string" ? input : "project";
  if (typeof input !== "string" && input.size > 12 * 1024 * 1024)
    throw Error("Choose a project JSON up to 12 MiB.");
  if (!isTauri())
    throw Error("Use npm run dev to launch the Windows desktop app.");
  const bytes =
    typeof input === "string"
      ? new Uint8Array(1)
      : new Uint8Array(await input.arrayBuffer());
  signal.throwIfAborted();
  const start = performance.now();
  const response = await invoke<ArrayBuffer>("stitch_preview", bytes, {
    headers: { "x-preview-kind": kind },
  });
  const roundTripMs = performance.now() - start;
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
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
        resolve({ replay: data.replay, input, snapshot: data.snapshot });
      }
    };
    worker.onerror = () => {
      finish();
      reject(Error("Cannot read preview. Try reopening the project."));
    };
    worker.postMessage(response, [response]);
  });
}
