import "@testing-library/jest-dom/vitest";
import { Blob as NodeBlob } from "node:buffer";
import { createHash, webcrypto } from "node:crypto";
import { invoke } from "@tauri-apps/api/core";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { neutral } from "../enhancement";
import { resetTransform, validView, view } from "../imageGeometry";
import { ImageEditor, type ImageDraft } from "../ImageEditor";
import { headerSize, portableSnapshot, unpackProject } from "../portable";
import { referenceKey, type Reference } from "../reference";
import { useEnhancement } from "../useEnhancement";
import { useTrace } from "../useTrace";
import type { useReference } from "../useReference";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
const original = new NodeBlob([
  new Uint8Array([137, 1, 2, 3]),
]) as unknown as Blob;
const plain: Reference = {
  x: 4,
  y: -2,
  width: 50,
  opacity: 41,
  visible: true,
  raster: {
    id: "one",
    original,
    format: 1,
    pixelsWide: 1200,
    pixelsHigh: 600,
    bitmap: {} as ImageBitmap,
  },
};
const cropped = view({
  ...plain,
  angle: 36,
  crop: { left: 200, top: 0, width: 1000, height: 600 },
});
const enhancement = {
  ...neutral,
  gamma: 2,
  noise: { method: "median", strength: 77 } as const,
};
const removal = { x: 250, y: 599, mode: "connected", tolerance: 24 } as const;
const tail = new TextEncoder().encode("{}");
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("Blob", NodeBlob);
  vi.stubGlobal("crypto", webcrypto);
  vi.stubGlobal("ImageData", class {});
  vi.stubGlobal("createImageBitmap", () =>
    Promise.resolve({ width: 1, height: 1, close: vi.fn() }),
  );
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

// Recorded from the version 8 writer before Step 3.9 existed.
it("keeps every saved byte of versions 2-8 while the cleanup is Off", async () => {
  const digests = [];
  for (const image of [
    plain,
    cropped,
    { ...cropped, enhancement: { ...neutral, gamma: 2 } },
    { ...cropped, enhancement },
    { ...cropped, enhancement, removal },
    { ...cropped, enhancement, removal, maxColors: 4 },
    { ...plain, maxColors: 4, hiddenColors: ["#010203", "#FF4B07"] },
  ]) {
    const bytes = await portableSnapshot(tail, image);
    digests.push(
      `${bytes[8]} ${createHash("sha256").update(bytes).digest("hex").slice(0, 16)}`,
    );
  }
  expect(digests).toEqual([
    "2 700fc7da6b2c0fc6",
    "3 a3af744100daa34c",
    "4 fb3d76ae0e09aac7",
    "5 7a3603523369e8fb",
    "6 e3c3633b382be43d",
    "7 593dcfde695c1edd",
    "8 6cdf9babb99688c6",
  ]);
});

it("round trips version 9 and rejects damaged widths", async () => {
  const quantized = { ...cropped, maxColors: 4 };
  const cleaned = { ...quantized, minColorWidth: 5 } as const;
  const hiddenColors = ["#010203", "#FF4B07"];
  for (const [image, size] of [
    [cleaned, 131],
    [{ ...plain, maxColors: 4, minColorWidth: 3 }, 131],
    [{ ...cleaned, enhancement, removal, hiddenColors }, 137],
  ] as const) {
    const bytes = await portableSnapshot(tail, image);
    expect(headerSize(image)).toBe(size);
    expect(bytes[8]).toBe(9);
    expect(bytes[129]).toBe((size - 131) / 3);
    expect(bytes[size - 1]).toBe(image.minColorWidth);
    expect([...bytes.slice(size)]).toEqual([137, 1, 2, 3, 123, 125]);
    // Everything before the width matches the file without it.
    const off = await portableSnapshot(tail, {
      ...image,
      minColorWidth: undefined,
    });
    expect([...bytes.slice(9, 129)]).toEqual([...off.slice(9, 129)]);
    const response = new Uint8Array(bytes.length + 20);
    response.set(bytes.slice(0, size));
    response.set(
      new Uint8Array(new Uint32Array([1200, 600, 1, 1, 0]).buffer),
      size,
    );
    response.set(bytes.slice(size), size + 20);
    const opened = await unpackProject(response.buffer);
    expect(opened.embedded?.minColorWidth).toBe(image.minColorWidth);
    expect(await portableSnapshot(tail, opened.embedded!)).toEqual(bytes);
    for (const n of [0, 1, 4, 9, 255]) {
      response[size - 1] = n;
      await expect(unpackProject(response.buffer)).rejects.toThrow(/Invalid/);
    }
  }
  expect(referenceKey(cleaned)).not.toBe(referenceKey(quantized));
  expect(resetTransform(cleaned).minColorWidth).toBe(5);
  for (const invalid of [
    { ...cropped, minColorWidth: 3 },
    { ...quantized, minColorWidth: 4 },
    { ...quantized, minColorWidth: 0 },
  ] as Parameters<typeof validView>[0][]) {
    expect(validView(invalid)).toBe(false);
    if (invalid.minColorWidth)
      await expect(portableSnapshot(tail, invalid)).rejects.toThrow(/Invalid/);
  }
});

it("writes version 10 only for the distinct color rule", async () => {
  const limited = { ...cropped, maxColors: 4 };
  const distinct = { ...limited, distinctColors: true } as const;
  const hiddenColors = ["#010203", "#FF4B07"];
  for (const [image, size] of [
    [distinct, 131],
    [{ ...distinct, minColorWidth: 7 }, 131],
    [{ ...distinct, enhancement, removal, hiddenColors }, 137],
  ] as const) {
    const bytes = await portableSnapshot(tail, image);
    const width = (image as Reference).minColorWidth;
    expect(headerSize(image)).toBe(size);
    expect(bytes[8]).toBe(10);
    expect(bytes[size - 1]).toBe(width ?? 0);
    const response = new Uint8Array(bytes.length + 20);
    response.set(bytes.slice(0, size));
    response.set(
      new Uint8Array(new Uint32Array([1200, 600, 1, 1, 0]).buffer),
      size,
    );
    response.set(bytes.slice(size), size + 20);
    const opened = (await unpackProject(response.buffer)).embedded!;
    expect(opened.distinctColors).toBe(true);
    expect(opened.minColorWidth).toBe(width);
    expect(opened.hiddenColors).toEqual((image as Reference).hiddenColors);
    expect(await portableSnapshot(tail, opened)).toEqual(bytes);
    for (const n of [1, 4, 255]) {
      response[size - 1] = n;
      await expect(unpackProject(response.buffer)).rejects.toThrow(/Invalid/);
    }
  }
  expect(referenceKey(distinct)).not.toBe(referenceKey(limited));
  expect(resetTransform(distinct).distinctColors).toBe(true);
  const alone = { ...cropped, distinctColors: true } as const;
  expect(validView(alone)).toBe(false);
  await expect(portableSnapshot(tail, alone)).rejects.toThrow(/Invalid/);
});

// Palette #010101 and #FDFDFD, three and one source pixels, then the two totals.
const packet = (...totals: number[]) => {
  const head = [1, 0, 0, 0, 1, 0, 0, 0, 2, 1, 1, 1, 253, 253, 253];
  const words = new Uint8Array(new Uint32Array([3, 1, ...totals]).buffer);
  return new Uint8Array([...head, ...words, 0, 0, 0, 0]).buffer;
};
const advance = async () =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(100);
  });
function renderEditor(image: ImageDraft["image"]) {
  const applyEdit = vi.fn();
  const session = { applyEdit, embedded: true } as unknown as ReturnType<
    typeof useReference
  >;
  function Editor() {
    const [draft, set] = useState<ImageDraft>({
      image,
      mode: "Color Quantization",
    });
    const enhancement = useEnhancement(image, draft.image);
    return (
      <ImageEditor
        tool={{
          draft,
          set,
          cancel: vi.fn(),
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
  return applyEdit;
}
const header = (call: number) =>
  JSON.parse(
    (vi.mocked(invoke).mock.calls[call]![2]!.headers as Record<string, string>)[
      "x-enhancement"
    ]!,
  );

it("needs quantization, reports both totals and resets independently", async () => {
  vi.mocked(invoke)
    .mockResolvedValueOnce(packet())
    .mockResolvedValueOnce(packet(2, 1))
    .mockResolvedValue(packet());
  const applyEdit = renderEditor(cropped);
  const width = screen.getByLabelText("Minimum color width");
  const reset = screen.getByText("Reset Minimum Color Width");
  expect(width).toBeDisabled();
  expect(width).toHaveValue("0");
  expect(screen.getByText(/can erase thin lines/)).toBeInTheDocument();
  fireEvent.click(screen.getByLabelText("Limit colors"));
  await advance();
  expect(header(0)).not.toHaveProperty("min_width");
  expect(screen.queryByText(/source pixels changed/)).toBeNull();
  for (const value of ["7", "5", "3"])
    fireEvent.change(width, { target: { value } });
  expect(screen.getByText("Apply")).toBeDisabled();
  await advance();
  expect(invoke).toHaveBeenCalledTimes(2);
  expect(header(1)).toMatchObject({ max_colors: 8, min_width: 3 });
  expect(
    screen.getByText(/2 source pixels changed · 1 thin pixels left/),
  ).toBeInTheDocument();
  fireEvent.click(screen.getByText("Apply"));
  const limited = { ...cropped, maxColors: 8, distinctColors: true };
  expect(applyEdit).toHaveBeenLastCalledWith(
    { ...limited, minColorWidth: 3 },
    expect.any(Function),
  );
  fireEvent.click(reset);
  await advance();
  expect(width).toHaveValue("0");
  expect(reset).toBeDisabled();
  fireEvent.click(screen.getByText("Apply"));
  expect(applyEdit).toHaveBeenLastCalledWith(limited, expect.any(Function));
  fireEvent.change(width, { target: { value: "5" } });
  fireEvent.click(screen.getByText("Reset Color Quantization"));
  await advance();
  fireEvent.click(screen.getByText("Apply"));
  expect(applyEdit).toHaveBeenLastCalledWith(cropped, expect.any(Function));
});

it("blocks Apply when the cleanup totals exceed the visible pixels", async () => {
  vi.mocked(invoke).mockResolvedValue(packet(3, 2));
  const applyEdit = renderEditor({
    ...cropped,
    maxColors: 2,
    minColorWidth: 3,
  });
  await advance();
  expect(screen.getByRole("alert")).toHaveTextContent(/Cannot preview/);
  expect(screen.getByText("Apply")).toBeDisabled();
  expect(applyEdit).not.toHaveBeenCalled();
});

it("keeps the saved color rule until the limit or the rule is changed", async () => {
  vi.mocked(invoke).mockResolvedValue(packet());
  const saved = { ...cropped, maxColors: 4 };
  const applyEdit = renderEditor(saved);
  await advance();
  expect(header(0)).not.toHaveProperty("distinct");
  expect(screen.getByText(/earlier color rule/)).toBeInTheDocument();
  // Other settings leave the rule alone.
  const width = screen.getByLabelText("Minimum color width");
  fireEvent.change(width, { target: { value: "0" } });
  fireEvent.click(screen.getByText("Keep different colors apart"));
  await advance();
  expect(header(1)).toMatchObject({ max_colors: 4, distinct: true });
  expect(screen.queryByText(/earlier color rule/)).toBeNull();
  fireEvent.click(screen.getByText("Apply"));
  expect(applyEdit).toHaveBeenLastCalledWith(
    { ...saved, distinctColors: true },
    expect.any(Function),
  );
  cleanup();
  vi.mocked(invoke).mockClear();
  renderEditor(saved);
  fireEvent.change(screen.getByLabelText("Maximum colors"), {
    target: { value: "5" },
  });
  await advance();
  expect(header(0)).toMatchObject({ max_colors: 5, distinct: true });
});
