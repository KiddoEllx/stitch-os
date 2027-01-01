import { invoke } from "@tauri-apps/api/core";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { record } from "../history";
import type { Loaded } from "../load";
import { ProjectFiles } from "../projectFiles";
import { blankReplay } from "../replay";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));

const blank = (): Loaded => ({
  snapshot: new ArrayBuffer(0),
  input: "blank",
  replay: blankReplay(),
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(invoke).mockResolvedValue(null);
});
afterEach(() => {
  vi.useRealTimers();
  vi.resetAllMocks();
});

it("debounces committed untitled copies with a maximum wait and cancels pending timers", async () => {
  const files = new ProjectFiles();
  const error = vi.fn();
  for (let i = 0; i < 6; i++) {
    const data = blank();
    data.replay.source!.design.revision = i;
    files.observe(data, true, error);
    expect(invoke).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1000);
  }
  expect(invoke).toHaveBeenCalledTimes(1);
  const [, bytes, options] = vi.mocked(invoke).mock.calls[0]!;
  expect(options?.headers).toEqual({
    "x-document": files.id,
    "x-mode": "auto",
  });
  expect(
    JSON.parse(new TextDecoder().decode(bytes as Uint8Array)).design.revision,
  ).toBe(5);
  files.observe(blank(), true, error);
  files.observe(blank(), false, error);
  await vi.runAllTimersAsync();
  expect(invoke).toHaveBeenCalledTimes(1);
  expect(error).not.toHaveBeenCalled();
});

it("serializes writes, freezes queued bytes and leaves newer edits recoverable", async () => {
  let finish!: () => void;
  vi.mocked(invoke)
    .mockReturnValueOnce(
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
    )
    .mockResolvedValueOnce("A.stitchos");
  const files = new ProjectFiles();
  const older = blank();
  files.observe(older, true, vi.fn());
  await vi.advanceTimersByTimeAsync(1200);
  const save = files.save(older, true, vi.fn());
  older.replay.source!.design.revision = 77;
  files.observe(blank(), true, vi.fn());
  await vi.advanceTimersByTimeAsync(1200);
  expect(invoke).toHaveBeenCalledTimes(1);
  finish();
  expect(await save).toBe("A.stitchos");
  await vi.runAllTimersAsync();
  expect(
    vi
      .mocked(invoke)
      .mock.calls.map(([cmd, , options]) => [cmd, options?.headers]),
  ).toEqual(
    ["auto", "as", "auto"].map((mode) => [
      "write_project",
      { "x-document": files.id, "x-mode": mode },
    ]),
  );
  const bytes = vi.mocked(invoke).mock.calls[1]![1];
  expect(
    JSON.parse(new TextDecoder().decode(bytes as Uint8Array)).design.revision,
  ).toBe(0);
});

it("retires only after an in-flight autosave and skips queued drafts after discard", async () => {
  const files = new ProjectFiles();
  let finish!: () => void;
  vi.mocked(invoke).mockReturnValueOnce(
    new Promise<void>((resolve) => {
      finish = resolve;
    }),
  );
  files.observe(blank(), true, vi.fn());
  await vi.advanceTimersByTimeAsync(1200);
  files.observe(blank(), true, vi.fn());
  await vi.advanceTimersByTimeAsync(1200);
  const leaving = files.close(true);
  expect(invoke).toHaveBeenCalledTimes(1);
  finish();
  await leaving;
  files.observe(blank(), true, vi.fn());
  await vi.runAllTimersAsync();
  expect(invoke).toHaveBeenCalledTimes(2);
  expect(invoke).toHaveBeenLastCalledWith("release_project", {
    id: files.id,
    retire: true,
    discard: true,
  });
});

it("distinguishes successful Save As from a recovery cleanup error and keeps the queue usable", async () => {
  const files = new ProjectFiles();
  const data = blank();
  const warn = vi.fn();
  files.observe(data, true, warn);
  vi.mocked(invoke)
    .mockResolvedValueOnce("new.stitchos")
    .mockRejectedValueOnce("Recovery copy locked");
  expect(await files.save(data, true, warn)).toBe("new.stitchos");
  expect(warn).toHaveBeenCalledWith("Project saved. Recovery copy locked");
  await vi.runAllTimersAsync();
  expect(invoke).toHaveBeenCalledTimes(2);
  await files.close(true);
  expect(invoke).toHaveBeenLastCalledWith("release_project", {
    id: files.id,
    retire: true,
    discard: true,
  });
});

it("does not publish a delayed save after session retirement", async () => {
  const files = new ProjectFiles();
  const replacement = new ProjectFiles();
  expect(replacement.id).not.toBe(files.id);
  const data = blank();
  let finish!: (name: string) => void;
  vi.mocked(invoke).mockReturnValueOnce(
    new Promise<string>((resolve) => {
      finish = resolve;
    }),
  );
  const pending = files.save(data, false, vi.fn());
  await vi.advanceTimersByTimeAsync(0);
  const closed = files.close(true);
  finish("previous.stitchos");
  expect(await pending).toBeNull();
  await closed;
  expect(invoke).toHaveBeenLastCalledWith("release_project", {
    id: files.id,
    retire: true,
    discard: true,
  });
});

// A recovered copy, one edit on top of it, and the same document after Undo.
function recovery() {
  const open = blank();
  const first = record(open.replay.source!, "Opened design");
  const changed = structuredClone(open.replay.source!);
  changed.design.revision = 1;
  const history = record(changed, "Edit", first);
  const edit = blank();
  edit.replay.source!.design.revision = 1;
  return {
    files: new ProjectFiles("recovered", first.entries[0]),
    open: { ...open, history: first },
    edit: { ...edit, history },
    undone: { ...blank(), history: { ...history, cursor: 0 } },
  };
}
const revisions = () =>
  vi
    .mocked(invoke)
    .mock.calls.filter(([cmd]) => cmd === "write_project")
    .map(
      ([, bytes]) =>
        JSON.parse(new TextDecoder().decode(bytes as Uint8Array)).design
          .revision,
    );

it("leaves a recovered copy on disk untouched until the document changes", async () => {
  const { files, open, edit, undone } = recovery();
  files.observe(open, true, vi.fn());
  await vi.runAllTimersAsync();
  // An edit undone before its autosave leaves nothing to write either.
  files.observe(edit, true, vi.fn());
  await vi.advanceTimersByTimeAsync(1000);
  files.observe(undone, true, vi.fn());
  await vi.runAllTimersAsync();
  expect(invoke).not.toHaveBeenCalled();
  files.observe(edit, true, vi.fn());
  await vi.runAllTimersAsync();
  expect(revisions()).toEqual([1]);
  // The copy now holds the edit, so Undo has to be written.
  files.observe(undone, true, vi.fn());
  await vi.runAllTimersAsync();
  expect(revisions()).toEqual([1, 0]);
});

it("writes Undo when it arrives during the first autosave of a recovered copy", async () => {
  const { files, open, edit, undone } = recovery();
  let finish!: () => void;
  vi.mocked(invoke).mockReturnValueOnce(
    new Promise<void>((resolve) => {
      finish = resolve;
    }),
  );
  files.observe(open, true, vi.fn());
  files.observe(edit, true, vi.fn());
  await vi.advanceTimersByTimeAsync(1200);
  files.observe(undone, true, vi.fn());
  finish();
  await vi.runAllTimersAsync();
  expect(revisions()).toEqual([1, 0]);
});

it("keeps the recovered copy when Undo follows a failed first autosave", async () => {
  const { files, open, edit, undone } = recovery();
  const error = vi.fn();
  let fail!: (reason: string) => void;
  vi.mocked(invoke).mockReturnValueOnce(
    new Promise<void>((_, reject) => {
      fail = reject;
    }),
  );
  files.observe(open, true, error);
  files.observe(edit, true, error);
  await vi.advanceTimersByTimeAsync(1200);
  files.observe(undone, true, error);
  await vi.advanceTimersByTimeAsync(1200);
  fail("Disk full");
  await vi.runAllTimersAsync();
  expect(error).toHaveBeenCalledWith("Autosave failed. Disk full");
  expect(revisions()).toEqual([1]);
});

it("protects the recovered state again after saving removed its copy", async () => {
  const { files, open, edit, undone } = recovery();
  files.observe(open, true, vi.fn());
  files.observe(edit, true, vi.fn());
  vi.mocked(invoke).mockResolvedValueOnce("Saved.stitchos");
  expect(await files.save(edit, true, vi.fn())).toBe("Saved.stitchos");
  expect(invoke).toHaveBeenLastCalledWith("release_project", {
    id: "recovered",
    retire: false,
    discard: true,
  });
  files.observe(undone, true, vi.fn());
  await vi.runAllTimersAsync();
  expect(revisions()).toEqual([1, 0]);
});
