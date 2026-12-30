import { invoke } from "@tauri-apps/api/core";
import type { Loaded } from "./load";
import type { Timeline } from "./history";
import type { Edit } from "./selection";

export type DocumentState = Loaded & {
  id: number;
  files: ProjectFiles;
  history?: Timeline;
  saved?: Edit["source"];
};

function snapshot(data: Loaded) {
  return data.snapshot.byteLength
    ? data.snapshot.slice(0)
    : new TextEncoder().encode(JSON.stringify(data.replay.source));
}

// One queue per document. Capture bytes at enqueue time; never consult the
// current selection, active path or mutable history cursor in a queued write.
export class ProjectFiles {
  readonly id: string;
  private tail = Promise.resolve();
  private closed = false;
  private timer?: number;
  private first?: number;
  private latest?: Loaded;

  constructor(id: string = crypto.randomUUID()) {
    this.id = id;
  }

  private enqueue<T>(operation: () => Promise<T>) {
    const result = this.tail.then(operation);
    this.tail = result.then(
      () => {},
      () => {},
    );
    return result;
  }

  private release(retire: boolean, discard: boolean) {
    return invoke<void>("release_project", { id: this.id, retire, discard });
  }

  private write(bytes: ArrayBuffer | Uint8Array, mode: "save" | "as" | "auto") {
    return invoke<string | null>("write_project", bytes, {
      headers: { "x-document": this.id, "x-mode": mode },
    });
  }

  save(data: Loaded, saveAs: boolean, warn: (message: string) => void) {
    const bytes = snapshot(data);
    return this.enqueue(async () => {
      if (this.closed) return null;
      const filename = await this.write(bytes, saveAs ? "as" : "save");
      if (!filename || this.closed) return null;
      if (this.latest === data) {
        this.cancel();
        // A cleanup failure cannot roll back a successful Save As binding.
        await this.release(false, true).catch((reason) =>
          warn(`Project saved. ${String(reason)}`),
        );
      }
      return filename;
    });
  }

  observe(data: Loaded, dirty: boolean, error: (message: string) => void) {
    if (this.closed) return;
    this.latest = data;
    window.clearTimeout(this.timer);
    if (!dirty) {
      this.first = undefined;
      return;
    }
    this.first ??= Date.now();
    this.timer = window.setTimeout(
      () => {
        this.first = undefined;
        const bytes = snapshot(data);
        void this.enqueue(async () => {
          if (this.closed || this.latest !== data) return;
          await this.write(bytes, "auto");
        }).catch((reason) => {
          if (!this.closed) error(`Autosave failed. ${String(reason)}`);
        });
      },
      Math.min(1200, Math.max(0, this.first + 6000 - Date.now())),
    );
  }

  cancel() {
    window.clearTimeout(this.timer);
    this.first = undefined;
    this.latest = undefined;
  }

  close(discard: boolean) {
    this.closed = true;
    this.cancel();
    return this.enqueue(() => this.release(true, discard)).catch((reason) => {
      this.closed = false;
      throw reason;
    });
  }
}
