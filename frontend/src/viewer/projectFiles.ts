import { invoke } from "@tauri-apps/api/core";
import type { Loaded } from "./load";
import type { Timeline } from "./history";
import type { Edit } from "./selection";
import { portableSnapshot, snapshot } from "./portable";
import type { Reference } from "./reference";

export type DocumentState = Loaded & {
  id: number;
  files: ProjectFiles;
  history?: Timeline;
  saved?: Edit["source"];
  savedReference?: string;
};

// One queue per document. Capture bytes at enqueue time; never consult the
// current selection, active path or mutable history cursor in a queued write.
export class ProjectFiles {
  readonly id: string;
  private tail = Promise.resolve();
  private closed = false;
  private timer?: number;
  private first?: number;
  private latest?: Loaded;
  private referenceDraft = false;
  // The state still held by an untouched recovery copy on disk.
  private recovered?: Timeline["entries"][number];

  constructor(
    id: string = crypto.randomUUID(),
    recovered?: Timeline["entries"][number],
  ) {
    this.id = id;
    this.recovered = recovered;
    this.referenceDraft = !!recovered?.embedded;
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

  private async write(
    bytes: ArrayBuffer | Uint8Array,
    mode: "save" | "as" | "auto",
    embedded?: Reference,
  ) {
    if (embedded) bytes = await portableSnapshot(bytes, embedded);
    if (this.closed) return null;
    return invoke<string | null>("write_project", bytes, {
      headers: { "x-document": this.id, "x-mode": mode },
    });
  }

  save(data: Loaded, saveAs: boolean, warn: (message: string) => void) {
    const bytes = snapshot(data);
    const image = data.embedded;
    return this.enqueue(async () => {
      if (this.closed) return null;
      const filename = await this.write(bytes, saveAs ? "as" : "save", image);
      if (!filename || this.closed) return null;
      if (this.latest === data) {
        this.cancel();
        this.referenceDraft = false;
        this.recovered = undefined;
        // A cleanup failure cannot roll back a successful Save As binding.
        await this.release(false, true).catch((reason) =>
          warn(`Project saved. ${String(reason)}`),
        );
      }
      return filename;
    });
  }

  observe(
    data: Loaded & Pick<DocumentState, "history" | "savedReference">,
    dirty: boolean,
    error: (message: string) => void,
  ) {
    if (this.closed) return;
    this.latest = data;
    window.clearTimeout(this.timer);
    if (!dirty) {
      this.first = undefined;
      // Undo may restore a saved image or drop a previously autosaved image.
      if (this.referenceDraft) {
        void this.enqueue(async () => {
          if (this.closed || this.latest !== data || !this.referenceDraft)
            return;
          await this.release(false, true);
          this.referenceDraft = false;
        }).catch((reason) => {
          if (!this.closed) error(`Recovery cleanup failed. ${String(reason)}`);
        });
      }
      return;
    }
    this.first ??= Date.now();
    this.timer = window.setTimeout(
      () => {
        this.first = undefined;
        const bytes = snapshot(data);
        void this.enqueue(async () => {
          if (this.closed || this.latest !== data) return;
          // Writing the recovered state again would replace stitches from
          // another version with the regenerated ones. Decide here, once any
          // earlier write has either replaced the copy or failed.
          if (
            this.recovered &&
            data.history?.entries[data.history.cursor] === this.recovered
          )
            return;
          // Set before awaiting I/O: Undo may queue cleanup during the write.
          this.referenceDraft ||= !!(data.embedded || data.savedReference);
          await this.write(bytes, "auto", data.embedded);
          this.recovered = undefined;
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
