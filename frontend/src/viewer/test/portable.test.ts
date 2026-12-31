import { Blob as NodeBlob } from "node:buffer";
import { invoke } from "@tauri-apps/api/core";
import { act, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { record, retained } from "../history";
import type { Loaded } from "../load";
import { portableSnapshot, spaceError, unpackProject } from "../portable";
import { ProjectFiles } from "../projectFiles";
import { referenceKey, type Reference } from "../reference";
import { blankReplay } from "../replay";
import { useReference } from "../useReference";
import { view } from "../imageGeometry";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
afterEach(() => {
  vi.useRealTimers();
  vi.resetAllMocks();
});
function reference(id: string, size = 4, edge = 2): Reference {
  return {
    x: 7,
    y: -4,
    width: 60,
    opacity: 40,
    visible: false,
    raster: {
      format: 1,
      id,
      pixelsWide: 1200,
      pixelsHigh: 600,
      bitmap: { width: edge, height: edge } as ImageBitmap,
      original: new NodeBlob([
        new Uint8Array(size).fill(137),
      ]) as unknown as Blob,
    },
  };
}
const blank = (): Loaded => ({
  input: "blank",
  replay: blankReplay(),
  snapshot: new ArrayBuffer(0),
});

it("budgets retained unique originals and previews, sharing placement edits", () => {
  const source = blankReplay().source!;
  const logo = reference("logo", 8 * 1024 * 1024, 1536);
  let history = record(source, "Blank");
  const base = retained(history.entries).bytes;
  for (let x = 0; x < 12; x++)
    history = record(source, "Move", history, { ...logo, x });
  expect(retained(history.entries)).toEqual({
    bytes: base + 8 * 1024 * 1024,
    previews: 9 * 1024 * 1024,
  });
  history = record(source, "Replace", history, reference("second", 4, 1536));
  history = record(source, "Replace", history, reference("third", 4, 1536));
  expect(history.entries.map((e) => e.embedded?.raster.id)).toEqual([
    "second",
    "third",
  ]);
  expect(retained(history.entries).bytes).toBe(base + 8);
  // With tiny display copies only encoded bytes force the oldest image out.
  let originals = record(source, "Blank");
  for (const id of ["first", "second", "third", "fourth"]) {
    originals = record(
      source,
      "Replace",
      originals,
      reference(id, 8 * 1024 * 1024),
    );
  }
  expect(originals.entries.map((entry) => entry.embedded?.raster.id)).toEqual([
    "second",
    "third",
    "fourth",
  ]);
  expect(retained(originals.entries).bytes).toBe(base + 24 * 1024 * 1024);
  const other = { ...logo, visible: true };
  expect(referenceKey(other)).not.toBe(referenceKey(logo));
  expect(referenceKey({ ...logo })).toBe(referenceKey(logo));
});

it("compares exact durable size, including original and 52-byte header", async () => {
  const data = blank();
  vi.mocked(invoke).mockResolvedValue(
    new TextEncoder().encode(String(16 * 1024 * 1024 - 56)).buffer,
  );
  expect(await spaceError(data, reference("below", 3))).toBe("");
  expect(await spaceError(data, reference("exact"))).toBe("");
  expect(await spaceError(data, reference("above", 5))).toMatch(
    /57 bytes; 56 available/,
  );
  expect(invoke).toHaveBeenCalledOnce();
  expect(vi.mocked(invoke).mock.calls[0]![2]?.headers).toEqual({
    "x-preview-kind": "workspace-size",
  });
});

it("reserves the transformed header before Apply and leaves the previous placement intact on failure", async () => {
  const data = blank();
  const embedded = reference("saved");
  embedded.raster.bitmap.close = vi.fn();
  const history = record(data.replay.source!, "Open", undefined, embedded);
  const files = new ProjectFiles();
  const commit = vi.fn(),
    done = vi.fn();
  const { result } = renderHook(() =>
    useReference({ ...data, embedded, history, files, id: 1 }, commit, false),
  );
  const rotated = { ...view(embedded), angle: 37 };
  const size = (remaining: number) =>
    new TextEncoder().encode(String(16 * 1024 * 1024 - remaining)).buffer;
  vi.mocked(invoke)
    .mockRejectedValueOnce("Size check failed")
    .mockResolvedValueOnce(size(83));
  await act(() => result.current.applyEdit(rotated, done));
  expect(result.current.error).toBe("Size check failed");
  await act(() => result.current.applyEdit(rotated, done));
  expect(result.current.error).toMatch(/84 bytes; 83 available/);
  expect(result.current.image).toBe(embedded);
  expect(result.current.alternative).toBe(rotated);
  expect(commit).not.toHaveBeenCalled();
  expect(done).not.toHaveBeenCalled();
  act(() => result.current.cancel());
  expect(result.current.alternative).toBeUndefined();
  vi.mocked(invoke).mockResolvedValueOnce(size(84));
  expect(await spaceError(blank(), rotated)).toBe("");
});

it("queues the hidden original exactly once, never preview pixels, and retires stale drafts", async () => {
  vi.useFakeTimers();
  vi.mocked(invoke).mockResolvedValue(null);
  const files = new ProjectFiles();
  const data = blank();
  data.embedded = reference("png");
  files.observe(data, true, vi.fn());
  await vi.advanceTimersByTimeAsync(1200);
  const [, payload, options] = vi.mocked(invoke).mock.calls[0]!;
  expect(options?.headers).toMatchObject({ "x-mode": "auto" });
  const bytes = payload as Uint8Array;
  expect([...bytes.slice(8, 12)]).toEqual([2, 1, 0, 40]);
  expect([...bytes.slice(52, 56)]).toEqual([137, 137, 137, 137]);
  expect(new DataView(bytes.buffer).getFloat64(32, true)).toBe(-4);
  expect(JSON.parse(new TextDecoder().decode(bytes.slice(56)))).toEqual(
    data.replay.source,
  );
  files.observe(blank(), false, vi.fn());
  await vi.runAllTimersAsync();
  expect(invoke).toHaveBeenLastCalledWith("release_project", {
    id: files.id,
    retire: false,
    discard: true,
  });
});

it("rejects truncated native frames before the project can be adopted", async () => {
  const bytes = await portableSnapshot(new Uint8Array([1]), reference("logo"));
  await expect(unpackProject(bytes.buffer)).rejects.toThrow("Incomplete");
  const plain = new TextEncoder().encode("{}").buffer;
  expect(await unpackProject(plain)).toEqual({ response: plain });
});

it("retires an in-flight removal draft when Undo restores the saved reference", async () => {
  vi.useFakeTimers();
  const files = new ProjectFiles();
  const image = reference("saved");
  const removed = { ...blank(), savedReference: referenceKey(image) };
  let finish!: () => void;
  vi.mocked(invoke).mockReturnValueOnce(
    new Promise<void>((done) => {
      finish = done;
    }),
  );
  files.observe(removed, true, vi.fn());
  await vi.advanceTimersByTimeAsync(1200);
  const payload = vi.mocked(invoke).mock.calls[0]![1] as Uint8Array;
  expect(JSON.parse(new TextDecoder().decode(payload))).toEqual(
    removed.replay.source,
  );
  files.observe({ ...removed, embedded: image }, false, vi.fn());
  expect(invoke).toHaveBeenCalledOnce();
  finish();
  await vi.runAllTimersAsync();
  expect(invoke).toHaveBeenLastCalledWith("release_project", {
    id: files.id,
    retire: false,
    discard: true,
  });
});

it("ignores a late embed size check after a new history state replaces its source", async () => {
  const data = blank();
  const first = record(data.replay.source!, "Blank");
  const commit = vi.fn();
  const files = new ProjectFiles();
  const { result, rerender, unmount } = renderHook(
    (history) =>
      useReference({ ...data, history, id: 1, files }, commit, false),
    { initialProps: first },
  );
  const image = reference("old");
  image.raster.bitmap.close = vi.fn();
  act(() => result.current.sessionOnly(image));
  let resolve!: (bytes: ArrayBuffer) => void;
  vi.mocked(invoke).mockReturnValueOnce(
    new Promise<ArrayBuffer>((done) => {
      resolve = done;
    }),
  );
  let pending!: Promise<void>;
  act(() => {
    pending = result.current.embed();
  });
  rerender(record(data.replay.source!, "New state", first));
  await act(async () => {
    resolve(new TextEncoder().encode("2000").buffer);
    await pending;
  });
  expect(commit).not.toHaveBeenCalled();
  expect(result.current.embedded).toBe(false);
  expect(result.current.image).toBe(image);
  unmount();
  await Promise.resolve();
  expect(image.raster.bitmap.close).toHaveBeenCalledOnce();
});

it("keeps the live session image when the first embed exceeds the file limit", async () => {
  const data = blank();
  const history = record(data.replay.source!, "Blank");
  const files = new ProjectFiles();
  const commit = vi.fn();
  const { result, unmount } = renderHook(() =>
    useReference({ ...data, history, files, id: 1 }, commit, false),
  );
  const image = reference("session");
  image.raster.bitmap.close = vi.fn();
  act(() => result.current.sessionOnly(image));
  vi.mocked(invoke).mockResolvedValueOnce(
    new TextEncoder().encode(String(16 * 1024 * 1024 - 55)).buffer,
  );
  await act(async () => {
    await result.current.embed();
  });
  expect(result.current.error).toMatch(/56 bytes; 55 available/);
  expect(result.current.image).toBe(image);
  expect(result.current.alternative).toBe(image);
  act(() => result.current.sessionOnly(result.current.alternative));
  expect(result.current.error).toBe("");
  expect(result.current.embedded).toBe(false);
  expect(commit).not.toHaveBeenCalled();
  expect(image.raster.bitmap.close).not.toHaveBeenCalled();
  unmount();
  await Promise.resolve();
  expect(image.raster.bitmap.close).toHaveBeenCalledOnce();
});
