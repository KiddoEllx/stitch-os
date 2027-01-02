import "@testing-library/jest-dom/vitest";
import { Blob as NodeBlob } from "node:buffer";
import { webcrypto } from "node:crypto";
import { invoke } from "@tauri-apps/api/core";
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
} from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { controls, neutral, validEnhancement } from "../enhancement";
import { view, resetTransform, validView } from "../imageGeometry";
import { referenceKey, type Reference } from "../reference";
import {
  headerSize,
  portableSnapshot,
  spaceError,
  unpackProject,
} from "../portable";
import { blankReplay } from "../replay";
import { useEnhancement } from "../useEnhancement";
import { useTrace } from "../useTrace";
import { ImageEditor, previewImage, type ImageDraft } from "../ImageEditor";
import type { useReference } from "../useReference";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
const original = new NodeBlob([
  new Uint8Array([137, 1, 2, 3]),
]) as unknown as Blob;
const image = view({
  x: 4,
  y: -2,
  width: 50,
  height: 30,
  angle: 36,
  opacity: 41,
  visible: true,
  flipX: true,
  crop: { left: 200, top: 0, width: 1000, height: 600 },
  raster: {
    id: "one",
    original,
    format: 1,
    pixelsWide: 1200,
    pixelsHigh: 600,
    bitmap: {} as ImageBitmap,
  },
});
const adjust = (gamma: number) => ({
  ...image,
  enhancement: { ...neutral, gamma },
});
const packet = new Uint32Array([1, 1, 0xff808080]).buffer;
const pick = { x: 250, y: 599, mode: "connected", tolerance: 0 } as const;
const masked = new Uint32Array([1, 1, 0xff332211, 56, 0]).buffer;
const create = vi.fn();
const frame = () => ({ width: 1, height: 1, close: vi.fn() });
const advance = async (ms = 100) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("crypto", webcrypto);
  vi.stubGlobal("Blob", NodeBlob);
  vi.stubGlobal("ImageData", class {});
  vi.stubGlobal("createImageBitmap", create);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

it("validates all ranges without clamping or changing neutral identity", async () => {
  expect(referenceKey(image)).toBe(referenceKey(adjust(1)));
  expect(referenceKey(image)).not.toBe(referenceKey(adjust(2)));
  expect(resetTransform(adjust(2)).enhancement).toEqual(adjust(2).enhancement);
  for (const [key, , min, max] of controls) {
    for (const n of [min, max])
      expect(validEnhancement({ ...neutral, [key]: n })).toBe(true);
    for (const n of [min - 0.01, max + 0.01, NaN, Infinity, -Infinity]) {
      const invalid = { ...image, enhancement: { ...neutral, [key]: n } };
      expect(validView(invalid)).toBe(false);
      await expect(
        portableSnapshot(new Uint8Array([0]), invalid),
      ).rejects.toThrow(/Invalid/);
    }
  }
});

it("writes the smallest compatible header and rejects corrupt enhancements and noise", async () => {
  const settings = {
    brightness: -0.23,
    contrast: 1.25,
    saturation: 0,
    gamma: 4,
    sharpness: 1.3,
  };
  const enhanced = { ...image, enhancement: settings };
  const noise = { method: "median", strength: 77 } as const;
  const filtered = { ...image, enhancement: { ...settings, noise } };
  const removal = { ...pick, mode: "all", tolerance: 255 } as const;
  expect(referenceKey(filtered)).not.toBe(referenceKey(enhanced));
  expect(resetTransform(filtered).enhancement).toEqual(filtered.enhancement);
  const plain: Reference = {
    raster: image.raster,
    x: 0,
    y: 0,
    width: 60,
    opacity: 65,
    visible: true,
  };
  const tail = new Uint8Array([123, 125]);
  const size = (remaining: number) =>
    new TextEncoder().encode(String(16 * 1024 * 1024 - remaining)).buffer;
  vi.mocked(invoke)
    .mockResolvedValueOnce(size(124))
    .mockResolvedValueOnce(size(123))
    .mockResolvedValueOnce(size(126))
    .mockResolvedValueOnce(size(125))
    .mockResolvedValueOnce(size(132))
    .mockResolvedValueOnce(size(131))
    .mockResolvedValueOnce(size(133))
    .mockResolvedValueOnce(size(132))
    .mockResolvedValueOnce(size(140))
    .mockResolvedValueOnce(size(139));
  const data = () => ({
    snapshot: new ArrayBuffer(0),
    input: "blank" as const,
    replay: blankReplay(),
  });
  expect(await spaceError(data(), enhanced)).toBe("");
  expect(await spaceError(data(), enhanced)).toMatch(
    /124 bytes; 123 available/,
  );
  expect(await spaceError(data(), filtered)).toBe("");
  expect(await spaceError(data(), filtered)).toMatch(
    /126 bytes; 125 available/,
  );
  expect(await spaceError(data(), { ...image, removal })).toBe("");
  expect(await spaceError(data(), { ...image, removal })).toMatch(
    /132 bytes; 131 available/,
  );
  const limited = { ...image, maxColors: 8 };
  expect(referenceKey(limited)).not.toBe(referenceKey(image));
  expect(resetTransform(limited).maxColors).toBe(8);
  expect(await spaceError(data(), limited)).toBe("");
  expect(await spaceError(data(), limited)).toMatch(/133 bytes; 132 available/);
  const separated = { ...limited, hiddenColors: ["#000000", "#AB12FF"] };
  expect(referenceKey(separated)).not.toBe(referenceKey(limited));
  expect(resetTransform(separated).hiddenColors).toEqual(
    separated.hiddenColors,
  );
  expect(await spaceError(data(), separated)).toBe("");
  expect(await spaceError(data(), separated)).toMatch(
    /140 bytes; 139 available/,
  );
  for (const hiddenColors of [
    [],
    ["#ffffff"],
    ["#123"],
    ["#000000", "#000000"],
    ["#FFFFFF", "#000000"],
    Array(33).fill("#FF0000"),
  ]) {
    const invalid = { ...limited, hiddenColors };
    expect(validView(invalid)).toBe(false);
    await expect(portableSnapshot(tail, invalid)).rejects.toThrow(/Invalid/);
  }
  await expect(
    portableSnapshot(tail, { ...separated, maxColors: undefined }),
  ).rejects.toThrow(/Invalid/);
  for (const maxColors of [0, 1, 2.5, 33, NaN, Infinity]) {
    const invalid = { ...image, maxColors };
    expect(validView(invalid)).toBe(false);
    await expect(portableSnapshot(tail, invalid)).rejects.toThrow(/Invalid/);
  }
  for (const delta of [
    { x: 1200 },
    { y: -1 },
    { x: 0.2 },
    { tolerance: 256 },
    { tolerance: -1 },
    { tolerance: 1.5 },
  ]) {
    const invalid = { ...image, removal: { ...removal, ...delta } };
    expect(validView(invalid)).toBe(false);
    await expect(portableSnapshot(tail, invalid)).rejects.toThrow(/Invalid/);
  }
  for (const strength of [-1, 2.5, 101, NaN, Infinity]) {
    const invalid = {
      ...image,
      enhancement: { ...settings, noise: { ...noise, strength } },
    };
    expect(validView(invalid)).toBe(false);
    await expect(portableSnapshot(tail, invalid)).rejects.toThrow(/Invalid/);
  }
  create.mockImplementation(frame);
  for (const [source, h, version] of [
    [plain, 52, 2],
    [image, 80, 3],
    [enhanced, 120, 4],
    [filtered, 122, 5],
    [{ ...filtered, removal }, 128, 6],
    [{ ...image, removal }, 128, 6],
    [{ ...filtered, removal, maxColors: 32 }, 129, 7],
    [{ ...plain, maxColors: 2 }, 129, 7],
    [separated, 136, 8],
    [
      { ...filtered, removal, maxColors: 32, hiddenColors: ["#010203"] },
      133,
      8,
    ],
  ] as const) {
    const bytes = await portableSnapshot(tail, source);
    expect(headerSize(source)).toBe(h);
    expect(bytes[8]).toBe(version);
    expect([...bytes.slice(h)]).toEqual([137, 1, 2, 3, 123, 125]);
    const response = new Uint8Array(bytes.length + 20);
    response.set(bytes.slice(0, h));
    response.set(
      new Uint8Array(new Uint32Array([1200, 600, 1, 1, 0]).buffer),
      h,
    );
    response.set(bytes.slice(h), h + 20);
    const opened = await unpackProject(response.buffer);
    expect(opened.embedded?.enhancement).toEqual(
      (source as Reference).enhancement ?? neutral,
    );
    expect(opened.embedded?.removal).toEqual((source as Reference).removal);
    expect(opened.embedded?.maxColors).toBe((source as Reference).maxColors);
    expect(opened.embedded?.hiddenColors).toEqual(
      (source as Reference).hiddenColors,
    );
    expect([...new Uint8Array(opened.response)]).toEqual([...tail]);
    expect(await portableSnapshot(tail, opened.embedded!)).toEqual(bytes);
    if (version === 8) {
      expect(bytes[129]).toBe((h - 130) / 3);
      if (h === 136) {
        expect([...bytes.slice(130, 136)]).toEqual([0, 0, 0, 171, 18, 255]);
        response.fill(0, 133, 136);
        await expect(unpackProject(response.buffer)).rejects.toThrow(/Invalid/);
      }
      for (const n of [0, 33]) {
        response[129] = n;
        await expect(unpackProject(response.buffer)).rejects.toThrow(/Invalid/);
      }
    }
    if (version === 7) {
      expect(bytes[128]).toBe((source as Reference).maxColors);
      response[128] = 1;
      await expect(unpackProject(response.buffer)).rejects.toThrow(/Invalid/);
      response[128] = 8;
      response[126] = 0;
      response[127] = 1;
      await expect(unpackProject(response.buffer)).rejects.toThrow(/Invalid/);
    }
    if (version === 6) {
      expect([...bytes.slice(122, 128)]).toEqual([250, 0, 87, 2, 2, 255]);
      response[126] = 3;
      await expect(unpackProject(response.buffer)).rejects.toThrow(/Invalid/);
    }
    if (version === 5) {
      expect([...bytes.slice(120, 122)]).toEqual([2, 77]);
      response[121] = 101;
      await expect(unpackProject(response.buffer)).rejects.toThrow(/Invalid/);
      response[121] = 0;
      response[120] = 3;
      await expect(unpackProject(response.buffer)).rejects.toThrow(/Invalid/);
    }
    if (version === 4) {
      new DataView(response.buffer).setFloat64(104, NaN, true);
      await expect(unpackProject(response.buffer)).rejects.toThrow(/Invalid/);
    }
  }
});

it("coalesces rapid changes, ignores late replies, reuses placement and closes discarded previews", async () => {
  let finish!: (result: ArrayBuffer) => void;
  vi.mocked(invoke)
    .mockReturnValueOnce(
      new Promise<ArrayBuffer>((resolve) => {
        finish = resolve;
      }),
    )
    .mockResolvedValue(packet);
  const first = frame(),
    second = frame();
  create.mockResolvedValueOnce(first).mockResolvedValueOnce(second);
  const { result, rerender, unmount } = renderHook(
    ({ committed, draft }: { committed: Reference; draft?: Reference }) =>
      useEnhancement(committed, draft),
    {
      initialProps: { committed: image } as {
        committed: Reference;
        draft?: Reference;
      },
    },
  );
  for (const gamma of [1.1, 1.4, 1.9]) {
    rerender({ committed: image, draft: adjust(gamma) });
    await advance(20);
  }
  expect(invoke).not.toHaveBeenCalled();
  await advance();
  expect(invoke).toHaveBeenCalledOnce();
  rerender({ committed: image, draft: adjust(2) });
  await advance();
  expect(invoke).toHaveBeenCalledOnce();
  finish(packet);
  await advance();
  expect(invoke).toHaveBeenCalledTimes(2);
  expect(create).toHaveBeenCalledOnce();
  expect(result.current.bitmap).toBe(first);
  const [, payload, options] = vi.mocked(invoke).mock.calls[1]!;
  expect(payload).toEqual(new Uint8Array([137, 1, 2, 3]));
  expect(options?.headers).toEqual({
    "x-enhancement": JSON.stringify({
      crop: image.crop,
      settings: adjust(2).enhancement,
    }),
  });
  rerender({
    committed: adjust(2),
    draft: { ...adjust(2), angle: 90, x: -11, flipY: true },
  });
  await advance();
  expect(invoke).toHaveBeenCalledTimes(2);
  rerender({ committed: adjust(2), draft: adjust(3) });
  await advance();
  expect(result.current.bitmap).toBe(second);
  rerender({ committed: adjust(2) });
  expect(result.current.bitmap).toBe(first);
  expect(second.close).toHaveBeenCalledOnce();
  unmount();
  expect(first.close).toHaveBeenCalledOnce();
});

it.each(["cancel", "replace"])(
  "drops a bitmap completed after %s",
  async (reason) => {
    let finish!: (bitmap: ReturnType<typeof frame>) => void;
    vi.mocked(invoke).mockResolvedValue(packet);
    create.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const { result, rerender } = renderHook(
      (committed: Reference) =>
        useEnhancement(committed, committed === image ? adjust(2) : undefined),
      { initialProps: image as Reference },
    );
    await advance();
    expect(create).toHaveBeenCalledOnce();
    rerender(
      reason === "cancel"
        ? { ...image }
        : { ...image, raster: { ...image.raster, id: "new" } },
    );
    const late = frame();
    finish(late);
    await advance();
    expect(late.close).toHaveBeenCalledOnce();
    expect(result.current.bitmap).toBeUndefined();
    expect(result.current.pending).toBe(false);
  },
);

it("renders a new crop from the same original and recovers the committed preview on failure", async () => {
  const committed = adjust(2);
  const smaller = {
    ...committed,
    crop: { ...committed.crop, width: 800 },
  };
  vi.mocked(invoke)
    .mockResolvedValueOnce(packet)
    .mockResolvedValueOnce(new ArrayBuffer(8));
  const good = frame();
  create.mockResolvedValueOnce(good);
  const { result, rerender } = renderHook(
    (draft: Reference | undefined) => useEnhancement(committed, draft),
    { initialProps: undefined as Reference | undefined },
  );
  await advance();
  expect(result.current.bitmap).toBe(good);
  rerender(smaller);
  expect(result.current.bitmap).toBeUndefined();
  await advance();
  expect(result.current.error).toBe(true);
  expect(vi.mocked(invoke).mock.calls[1]![1]).toEqual(
    vi.mocked(invoke).mock.calls[0]![1],
  );
  expect(vi.mocked(invoke).mock.calls[1]![2]?.headers).toEqual({
    "x-enhancement": JSON.stringify({
      crop: smaller.crop,
      settings: committed.enhancement,
    }),
  });
  rerender(undefined);
  expect(result.current.bitmap).toBe(good);
  expect(result.current.error).toBe(false);
  expect(good.close).not.toHaveBeenCalled();
});

function renderEditor(initial: ImageDraft = { image, mode: "Enhance" }) {
  const applyEdit = vi.fn(),
    cancel = vi.fn();
  const session = { applyEdit, embedded: true } as unknown as ReturnType<
    typeof useReference
  >;
  function Editor() {
    const [draft, set] = useState<ImageDraft>(initial);
    const enhancement = useEnhancement(
      image,
      previewImage(draft),
      draft.bypass,
      draft.solo,
    );
    return (
      <ImageEditor
        tool={{
          draft,
          set,
          cancel,
          blocked: false,
          enhancement,
          trace: useTrace(draft.image),
        }}
        session={session}
        done={vi.fn()}
      />
    );
  }
  render(<Editor />);
  return { applyEdit, cancel };
}

it("separates full-resolution colors, coalesces visibility and keeps Solo temporary", async () => {
  const source = { ...image, maxColors: 8 };
  const bytes = new Uint8Array(27);
  bytes.set([
    1, 0, 0, 0, 1, 0, 0, 0, 2, 1, 1, 1, 253, 253, 253, 3, 0, 0, 0, 1, 0, 0, 0,
  ]);
  vi.mocked(invoke).mockResolvedValue(bytes.buffer);
  create.mockImplementation(frame);
  const { applyEdit } = renderEditor({
    image: source,
    mode: "Color Separation",
  });
  await advance();
  expect(screen.getByText("3 px · 75.0%")).toBeInTheDocument();
  const eye = screen.getByLabelText("Visible #010101");
  const solo = screen.getByLabelText("Solo #010101");
  for (let n = 0; n < 3; n++) fireEvent.click(eye);
  expect(eye).toHaveAttribute("aria-pressed", "false");
  expect(screen.getByText("Apply")).toBeDisabled();
  await advance();
  expect(invoke).toHaveBeenCalledTimes(2);
  fireEvent.click(solo);
  await advance();
  expect(solo).toHaveAttribute("aria-pressed", "true");
  expect(vi.mocked(invoke).mock.calls[2]![2]?.headers).toEqual({
    "x-enhancement": JSON.stringify({
      crop: source.crop,
      settings: neutral,
      max_colors: 8,
      hidden_colors: [[1, 1, 1]],
      solo: [1, 1, 1],
    }),
  });
  fireEvent.click(screen.getByText("Apply"));
  expect(applyEdit).toHaveBeenCalledWith(
    { ...source, hiddenColors: ["#010101"] },
    expect.any(Function),
  );
  fireEvent.click(solo);
  expect(screen.getByText("Apply")).toBeEnabled();
  fireEvent.click(screen.getByText("Reset Color Separation"));
  await advance();
  expect(eye).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(screen.getByText("Apply"));
  expect(applyEdit).toHaveBeenLastCalledWith(source, expect.any(Function));
});

it("offers quantization explicitly and rejects invalid separation counts", async () => {
  const { applyEdit } = renderEditor({ image, mode: "Color Separation" });
  expect(invoke).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Set up Color Quantization"));
  vi.mocked(invoke).mockResolvedValue(
    new Uint8Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 1, 2, 3, 0, 0, 0, 0, 0, 0, 0, 0])
      .buffer,
  );
  fireEvent.click(screen.getByLabelText("Limit colors"));
  fireEvent.click(screen.getByText("Color Separation"));
  await advance();
  expect(screen.getByRole("alert")).toHaveTextContent(
    /Cannot preview color separation/,
  );
  expect(screen.getByText("Apply")).toBeDisabled();
  expect(applyEdit).not.toHaveBeenCalled();
});

it("coalesces color limits, reports used swatches and resets only quantization", async () => {
  const source = { ...adjust(2), removal: pick };
  const reply = (palette: number[]) => {
    const bytes = new Uint8Array(16 + palette.length + 4);
    bytes.set(new Uint8Array(masked, 0, 16));
    bytes.set(palette, 16);
    return bytes.buffer;
  };
  vi.mocked(invoke)
    .mockResolvedValueOnce(masked)
    .mockResolvedValueOnce(
      reply([2, 1, 1, 1, 253, 253, 253, 1, 0, 0, 0, 1, 0, 0, 0]),
    )
    .mockResolvedValueOnce(reply([0]))
    .mockResolvedValueOnce(reply([2, 2, 2, 2, 1, 1, 1, 1, 0, 0, 0, 1, 0, 0, 0]))
    .mockResolvedValue(masked);
  create.mockImplementation(frame);
  const { applyEdit } = renderEditor({
    image: source,
    mode: "Color Quantization",
  });
  await advance();
  const check = screen.getByLabelText("Limit colors");
  const field = screen.getByLabelText("Maximum colors");
  const slider = screen.getByLabelText("Maximum colors slider");
  const apply = screen.getByText("Apply");
  expect(check).not.toBeChecked();
  expect(field).toHaveValue(8);
  expect(field).toBeDisabled();
  fireEvent.click(check);
  for (const value of ["", "0", "1", "33", "5.5"]) {
    fireEvent.change(field, { target: { value } });
    expect(field).toHaveAttribute("aria-invalid", "true");
    expect(apply).toBeDisabled();
  }
  fireEvent.change(slider, { target: { value: "32" } });
  expect(field).toHaveValue(32);
  for (const value of [3, 9, 7, 2])
    fireEvent.change(field, { target: { value } });
  expect(slider).toHaveValue("2");
  await advance();
  expect(invoke).toHaveBeenCalledTimes(2);
  expect(vi.mocked(invoke).mock.calls[1]![2]?.headers).toEqual({
    "x-enhancement": JSON.stringify({
      crop: source.crop,
      settings: source.enhancement,
      removal: pick,
      max_colors: 2,
      distinct: true,
    }),
  });
  expect(
    screen.getAllByRole("listitem").map((li) => li.getAttribute("aria-label")),
  ).toEqual(["#010101", "#FDFDFD"]);
  fireEvent.click(screen.getByText("Show Original"));
  expect(screen.getByText("Show Original")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  fireEvent.change(slider, { target: { value: "32" } });
  expect(screen.queryByRole("list")).toBeNull();
  await advance();
  expect(screen.getByText(/No visible pixels/)).toBeInTheDocument();
  fireEvent.change(field, { target: { value: "4" } });
  await advance();
  expect(screen.getByRole("alert")).toHaveTextContent(
    "Cannot preview color quantization.",
  );
  expect(apply).toBeDisabled();
  fireEvent.click(screen.getByText("Reset Color Quantization"));
  await advance();
  expect(check).not.toBeChecked();
  expect(field).toHaveValue(8);
  fireEvent.click(apply);
  expect(applyEdit).toHaveBeenCalledWith(source, expect.any(Function));
});

it("samples before applying, validates tolerance and resets only the mask", async () => {
  vi.mocked(invoke).mockResolvedValue(masked);
  create.mockImplementation(frame);
  const source = adjust(2);
  const { applyEdit } = renderEditor({
    image: source,
    mode: "Background Removal",
    pick,
  });
  const apply = screen.getByText("Apply");
  expect(apply).toBeDisabled();
  await advance();
  expect(screen.getByText("#112233")).toBeInTheDocument();
  expect(screen.getByText("56 source pixels removed")).toBeInTheDocument();
  const field = screen.getByLabelText("Tolerance");
  const slider = screen.getByLabelText("Tolerance slider");
  expect(screen.getByLabelText("Removal mode")).toHaveValue("connected");
  fireEvent.change(screen.getByLabelText("Removal mode"), {
    target: { value: "all" },
  });
  expect(screen.getByText(/erase interior details/)).toBeInTheDocument();
  for (const value of ["", "-1", "256", "1.5"]) {
    fireEvent.change(field, { target: { value } });
    expect(apply).toBeDisabled();
    expect(field).toHaveAttribute("aria-invalid", "true");
  }
  fireEvent.change(slider, { target: { value: "25" } });
  expect(field).toHaveValue(25);
  for (let value = 26; value <= 35; value++)
    fireEvent.change(field, { target: { value } });
  expect(slider).toHaveValue("35");
  await advance();
  expect(invoke).toHaveBeenCalledTimes(2);
  expect(vi.mocked(invoke).mock.calls[1]![2]?.headers).toEqual({
    "x-enhancement": JSON.stringify({
      crop: image.crop,
      settings: source.enhancement,
      removal: { ...pick, mode: "all", tolerance: 35 },
    }),
  });
  vi.mocked(invoke).mockResolvedValue(packet);
  fireEvent.click(screen.getByText("Reset Background Removal"));
  await advance();
  expect(field).toBeDisabled();
  fireEvent.click(apply);
  expect(applyEdit).toHaveBeenCalledWith(source, expect.any(Function));
});

it("discards a late swatch and blocks Apply on an invalid mask count", async () => {
  let finish!: (result: ArrayBuffer) => void;
  vi.mocked(invoke)
    .mockResolvedValueOnce(masked)
    .mockReturnValueOnce(
      new Promise<ArrayBuffer>((resolve) => {
        finish = resolve;
      }),
    )
    .mockResolvedValueOnce(
      new Uint32Array([1, 1, 0xff332211, 600001, 0]).buffer,
    );
  create.mockImplementation(frame);
  const { applyEdit } = renderEditor({
    image,
    mode: "Background Removal",
    pick,
  });
  await advance();
  const change = (value: number) =>
    fireEvent.change(screen.getByLabelText("Tolerance"), { target: { value } });
  change(7);
  await advance();
  change(8);
  await advance();
  expect(invoke).toHaveBeenCalledTimes(2);
  finish(masked);
  await advance();
  expect(invoke).toHaveBeenCalledTimes(3);
  expect(create).toHaveBeenCalledOnce();
  expect(screen.queryByText("#112233")).toBeNull();
  expect(screen.getByRole("alert")).toHaveTextContent(
    /Cannot preview background removal/,
  );
  expect(screen.getByText("Apply")).toBeDisabled();
  expect(applyEdit).not.toHaveBeenCalled();
});

it("rejects a transparent repick and restores the previous mask", async () => {
  vi.mocked(invoke)
    .mockRejectedValueOnce("Pick a nontransparent background pixel.")
    .mockResolvedValue(masked);
  create.mockImplementation(frame);
  const source = { ...image, removal: pick };
  const { applyEdit } = renderEditor({
    image: source,
    mode: "Background Removal",
    pick: { ...pick, x: 300 },
  });
  await advance();
  expect(screen.getByRole("alert")).toHaveTextContent(/transparent/);
  await advance();
  expect(screen.getByText("Pixel 250, 599")).toBeInTheDocument();
  fireEvent.click(screen.getByText("Apply"));
  expect(applyEdit).toHaveBeenCalledWith(source, expect.any(Function));
});

it("syncs sliders and fields, isolates comparison and blocks Apply on invalid or failed previews", async () => {
  const { applyEdit, cancel } = renderEditor();
  vi.mocked(invoke)
    .mockRejectedValueOnce(Error("Decode failed"))
    .mockResolvedValue(packet);
  create.mockImplementation(frame);
  const field = screen.getByLabelText("Gamma"),
    slider = screen.getByLabelText("Gamma slider");
  const apply = screen.getByText("Apply");
  fireEvent.change(slider, { target: { value: "2" } });
  expect(field).toHaveValue(2);
  fireEvent.change(field, { target: { value: "3" } });
  expect(slider).toHaveValue("3");
  fireEvent.change(field, { target: { value: "0" } });
  expect(apply).toBeDisabled();
  fireEvent.click(screen.getByLabelText("Reset gamma"));
  expect(field).toHaveValue(1);
  await advance();
  expect(invoke).not.toHaveBeenCalled();
  fireEvent.change(field, { target: { value: "1.5" } });
  expect(apply).toBeDisabled();
  await advance();
  expect(screen.getByRole("alert")).toHaveTextContent(/Cannot enhance/);
  expect(apply).toBeDisabled();
  fireEvent.click(screen.getByText("Retry"));
  await advance();
  expect(apply).toBeEnabled();
  const compare = screen.getByText("Show Original");
  fireEvent.click(compare);
  expect(compare).toHaveAttribute("aria-pressed", "true");
  expect(field).toHaveValue(1.5);
  fireEvent.click(screen.getByText("Reset Enhancements"));
  expect(field).toHaveValue(1);
  expect(compare).toBeDisabled();
  fireEvent.keyDown(field, { key: "Escape" });
  expect(cancel).toHaveBeenCalledOnce();
  expect(applyEdit).not.toHaveBeenCalled();
});

it("coalesces strength edits, validates both controls and keeps the resets independent", async () => {
  vi.mocked(invoke).mockResolvedValue(packet);
  create.mockImplementation(frame);
  const { applyEdit } = renderEditor();
  const method = screen.getByLabelText("Noise Reduction"),
    strength = screen.getByLabelText("Strength (%)"),
    slider = screen.getByLabelText("Strength slider"),
    apply = screen.getByText("Apply");
  const change = (field: HTMLElement, value: string) =>
    fireEvent.change(field, { target: { value } });
  expect(method).toHaveValue("off");
  expect(strength).toBeDisabled();
  change(method, "median");
  expect(screen.getByText(/erase fine details/)).toBeVisible();
  change(slider, "75");
  expect(strength).toHaveValue(75);
  for (const value of ["", "-1", "101", "2.5"]) {
    change(strength, value);
    expect(apply).toBeDisabled();
    expect(strength).toHaveAttribute("aria-invalid", "true");
  }
  change(strength, "0");
  await advance();
  expect(invoke).not.toHaveBeenCalled();
  change(strength, "100");
  expect(slider).toHaveValue("100");
  change(screen.getByLabelText("Gamma"), "2");
  await advance();
  expect(invoke).toHaveBeenCalledOnce();
  const bypass = screen.getByText("Bypass Noise Reduction");
  fireEvent.click(bypass);
  await advance();
  expect(vi.mocked(invoke).mock.calls[1]![2]?.headers).toEqual({
    "x-enhancement": JSON.stringify({
      crop: image.crop,
      settings: adjust(2).enhancement,
    }),
  });
  fireEvent.click(bypass);
  expect(apply).toBeEnabled();
  fireEvent.click(screen.getByText("Show Original"));
  fireEvent.click(apply);
  expect(applyEdit).toHaveBeenCalledWith(
    {
      ...adjust(2),
      enhancement: {
        ...adjust(2).enhancement,
        noise: { method: "median", strength: 100 },
      },
    },
    expect.any(Function),
  );
  fireEvent.click(screen.getByText("Reset Enhancements"));
  expect(method).toHaveValue("median");
  expect(strength).toHaveValue(100);
  change(screen.getByLabelText("Gamma"), "2");
  fireEvent.click(screen.getByText("Reset Noise Reduction"));
  expect(screen.getByLabelText("Gamma")).toHaveValue(2);
  expect(method).toHaveValue("off");
  await advance();
  expect(invoke).toHaveBeenCalledTimes(2);
});

it("discards pending noise results on document teardown before reopening the same source", async () => {
  const filtered = {
    ...image,
    enhancement: {
      ...neutral,
      noise: { method: "bilateral" as const, strength: 90 },
    },
  };
  let finish!: (value: ArrayBuffer) => void;
  vi.mocked(invoke)
    .mockReturnValueOnce(
      new Promise<ArrayBuffer>((resolve) => {
        finish = resolve;
      }),
    )
    .mockResolvedValue(packet);
  const first = renderHook(() => useEnhancement(filtered));
  await advance();
  first.unmount();
  const current = frame();
  create.mockResolvedValue(current);
  const reopened = renderHook(() => useEnhancement(filtered));
  await advance();
  finish(packet);
  await advance();
  expect(create).toHaveBeenCalledOnce();
  expect(reopened.result.current.bitmap).toBe(current);
});
