import "@testing-library/jest-dom/vitest";
import { Blob as NodeBlob } from "node:buffer";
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
import { view, type ImageView } from "../imageGeometry";
import { ImageEditor, type ImageDraft } from "../ImageEditor";
import type { Reference } from "../reference";
import { readTrace, tracePath, traceValue } from "../trace";
import { useEnhancement } from "../useEnhancement";
import { useTrace } from "../useTrace";
import type { useReference } from "../useReference";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
const reference: Reference = {
  x: 5,
  y: -3,
  width: 40,
  opacity: 50,
  visible: true,
  maxColors: 4,
  distinctColors: true,
  raster: {
    id: "one",
    original: new NodeBlob([new Uint8Array([137, 1, 2, 3])]) as unknown as Blob,
    format: 1,
    pixelsWide: 8,
    pixelsHigh: 6,
    bitmap: {} as ImageBitmap,
  },
};
// One source pixel is 10 mm wide and 5 mm high.
const image: ImageView = {
  ...view(reference),
  crop: { left: 2, top: 1, width: 4, height: 4 },
  height: 20,
  locked: false,
};

// What Rust answers: the exterior of each area comes first.
type Ring = [number, number][];
function packet(
  areas: Ring[][],
  ignored = 0,
  repaired = 0,
  faint = 0,
  filled = 0,
) {
  const words = [areas.length, ignored, repaired, faint, filled];
  for (const rings of areas)
    words.push(rings.length, ...rings.map((ring) => ring.length));
  const points = new Uint16Array(areas.flat(3));
  const bytes = new Uint8Array(4 * words.length + points.byteLength);
  bytes.set(new Uint8Array(new Uint32Array(words).buffer));
  bytes.set(new Uint8Array(points.buffer), 4 * words.length);
  return bytes.buffer;
}
const square: Ring = [
  [0, 0],
  [4, 0],
  [4, 4],
  [0, 4],
];
const hole: Ring = [
  [1, 1],
  [1, 2],
  [2, 2],
  [2, 1],
];

// Worked out by hand from the center (5, -3) and the pixel size above.
const turned = [
  [-13.660254, 3.660254],
  [3.660254, 13.660254],
  [11.160254, 0.669873],
] as const;
it.each([
  [
    "crop, size and position",
    {},
    [
      [-10, 10],
      [10, 10],
      [10, -5],
    ],
  ],
  [
    "a 90 degree rotation",
    { angle: 90 },
    [
      [-10, -10],
      [-10, 10],
      [5, 10],
    ],
  ],
  ["a free rotation", { angle: 30 }, turned],
  [
    "a horizontal flip",
    { flipX: true },
    [
      [10, 10],
      [-10, 10],
      [-10, -5],
    ],
  ],
  [
    "a vertical flip",
    { flipY: true },
    [
      [-10, -10],
      [10, -10],
      [10, 5],
    ],
  ],
  [
    "both flips and a free rotation",
    { angle: 30, flipX: true, flipY: true },
    turned.map(([x, y]) => [-x, -y]),
  ],
] as [string, Partial<ImageView>, number[][]][])(
  "places known corners in millimeters after %s",
  (_, placement, expected) => {
    const corners: Ring = [
      [1, 0],
      [3, 0],
      [3, 3],
    ];
    const { areas } = readTrace(packet([[corners]]), {
      ...image,
      ...placement,
    });
    expect(areas).toHaveLength(1);
    areas[0]!.exterior.forEach(({ x, y }, i) => {
      expect(x).toBeCloseTo(5 + expected[i]![0]!, 5);
      expect(y).toBeCloseTo(-3 + expected[i]![1]!, 5);
    });
  },
);

it("keeps holes with their area and refuses incomplete answers", () => {
  const good = packet([[square, hole], [hole]], 3, 2, 5, 6);
  const trace = readTrace(good, image);
  expect(trace).toMatchObject({
    holes: 1,
    points: 12,
    ignored: 3,
    repaired: 2,
    faint: 5,
    filled: 6,
  });
  expect(trace.areas.map(({ holes }) => holes.length)).toEqual([1, 0]);
  expect(tracePath(trace).match(/M[^MZ]+Z/g)).toHaveLength(3);
  expect(readTrace(packet([]), image).areas).toEqual([]);
  const words = (...values: number[]) => new Uint32Array(values).buffer;
  for (const bad of [
    new ArrayBuffer(0),
    good.slice(0, 19),
    good.slice(0, -4),
    good.slice(0, -2),
    words(0, 0, 0, 0),
    words(1, 0, 0, 0, 0),
    words(1, 0, 0, 0, 0, 0),
    words(1, 0, 0, 0, 0, 1, 2, 0, 0),
    words(1, 0, 0, 0, 0, 4294967295),
    words(4294967295, 0, 0, 0, 0),
    words(0, 0, 0, 0, 0, 7),
    packet([[[...square.slice(0, 3), [5, 0]]]]),
  ])
    expect(() => readTrace(bad, image)).toThrow("Incomplete trace");
});

it("accepts only settings inside their limits", () => {
  expect(traceValue("minArea", "0")).toBe(0);
  expect(traceValue("minArea", "10000")).toBe(10000);
  expect(traceValue("tolerance", "0.25")).toBe(0.25);
  for (const text of ["", " ", "-1", "x", "1e9", "Infinity"])
    expect(traceValue("tolerance", text)).toBeUndefined();
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("Blob", NodeBlob);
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

// Palette #010101 and #FDFDFD with three and one pixels. A minimum color width
// adds the two totals of its cleanup.
const preview = (headers: unknown) => {
  const words = [3, 1];
  const text = (headers as Record<string, string>)["x-enhancement"]!;
  if (JSON.parse(text).min_width) words.push(0, 0);
  return new Uint8Array([
    ...[1, 0, 0, 0, 1, 0, 0, 0, 2, 1, 1, 1, 253, 253, 253],
    ...new Uint8Array(new Uint32Array([...words, 0]).buffer),
  ]).buffer;
};
const advance = async () =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(100);
  });
type Answer = (value: ArrayBuffer | Promise<never>) => void;
async function open(start: ImageView = image) {
  const answers: Answer[] = [];
  vi.mocked(invoke).mockImplementation((command, _, options) =>
    command === "trace_reference"
      ? new Promise((resolve) => answers.push(resolve as Answer))
      : Promise.resolve(preview(options!.headers)),
  );
  const applyEdit = vi.fn();
  const session = { applyEdit, embedded: true } as unknown as ReturnType<
    typeof useReference
  >;
  const now: {
    draft?: ImageDraft;
    set?: (draft: ImageDraft) => void;
    path?: string;
  } = {};
  function Editor() {
    const [draft, set] = useState<ImageDraft>({
      image: start,
      mode: "Color Separation",
    });
    const enhancement = useEnhancement(
      start,
      draft.image,
      draft.bypass,
      draft.solo,
    );
    const trace = useTrace(draft.image);
    Object.assign(now, { draft, set, path: trace.path });
    const tool = { draft, set, cancel: vi.fn(), blocked: false };
    return (
      <ImageEditor
        tool={{ ...tool, enhancement, trace }}
        session={session}
        done={vi.fn()}
      />
    );
  }
  const { unmount } = render(<Editor />);
  await advance();
  const edit = (change: Partial<ImageView>) =>
    act(() =>
      now.set!({ ...now.draft!, image: { ...now.draft!.image, ...change } }),
    );
  return { answers, applyEdit, now, edit, unmount };
}
const button = () => screen.getByRole("button", { name: "Trace color" });
const choose = (value: string) =>
  fireEvent.change(screen.getByLabelText("Color to trace"), {
    target: { value },
  });
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const requests = () =>
  vi
    .mocked(invoke)
    .mock.calls.filter(([command]) => command === "trace_reference");
async function traced(answers: Answer[], reply = packet([[square, hole]])) {
  fireEvent.click(button());
  await advance();
  answers.at(-1)!(reply);
  await advance();
}

it("traces the chosen color with its settings, and changes nothing else", async () => {
  const { answers, applyEdit, now } = await open({ ...image, flipX: true });
  const before = now.draft;
  expect(button()).toBeDisabled();
  choose("#010101");
  type("Smallest area (mm²)", "2.5");
  type("Simplification (mm)", "0");
  fireEvent.click(button());
  await advance();
  expect(screen.getByText("Tracing…")).toBeInTheDocument();
  expect(button()).toBeDisabled();
  expect(requests()).toHaveLength(1);
  const headers = requests()[0]![2]!.headers as Record<string, string>;
  expect(JSON.parse(headers["x-trace"]!)).toEqual({
    color: [1, 1, 1],
    min_area_mm2: 2.5,
    tolerance_mm: 0,
    pixel_mm: [10, 5],
  });
  expect(JSON.parse(headers["x-enhancement"]!)).toMatchObject({
    crop: image.crop,
    max_colors: 4,
    distinct: true,
  });
  answers[0]!(packet([[square, hole], [hole]], 1234, 1, 2345, 1));
  await advance();
  const result = screen.getByRole("status");
  expect(result).toHaveTextContent("2 areas · 1 hole · 12 points");
  expect(result).toHaveTextContent("1,234 smaller areas ignored");
  expect(result).toHaveTextContent("1 section simplified less");
  expect(result).toHaveTextContent("2,345 pixels less than half opaque");
  expect(result).toHaveTextContent("1 tiny hole filled");
  expect(now.path).toBeTruthy();
  expect(now.draft).toBe(before);
  expect(applyEdit).not.toHaveBeenCalled();
});

it("drops the outline when the color, a setting or the image changes", async () => {
  const { answers, now, edit } = await open();
  choose("#010101");
  const gone = () => {
    expect(now.path).toBeUndefined();
    expect(screen.queryByText(/12 points|8 points/)).toBeNull();
  };
  const changes: (() => void)[] = [
    () => choose("#FDFDFD"),
    () => type("Smallest area (mm²)", "3"),
    () => type("Simplification (mm)", "0.3"),
    () => type("Simplification (mm)", ""),
    () => edit({ x: 6 }),
    () => edit({ width: 41 }),
    () => edit({ angle: 12 }),
    () => edit({ flipY: true }),
    () => edit({ crop: { left: 0, top: 0, width: 4, height: 4 } }),
    () => edit({ maxColors: 5 }),
    () => edit({ minColorWidth: 3 }),
    () => edit({ raster: { ...image.raster, id: "two" } }),
    () => edit({ distinctColors: undefined }),
  ];
  for (const change of changes) {
    await advance();
    if (!screen.getByLabelText<HTMLInputElement>("Simplification (mm)").value)
      type("Simplification (mm)", "0.1");
    await traced(answers);
    expect(now.path).toBeTruthy();
    change();
    gone();
    await advance();
    gone();
  }
  expect(requests()).toHaveLength(changes.length);
});

it.each([
  ["another color", () => choose("#FDFDFD"), () => choose("#010101")],
  [
    "another setting",
    () => type("Smallest area (mm²)", "3"),
    () => type("Smallest area (mm²)", "1"),
  ],
])(
  "ignores a late answer after changing to %s and back",
  async (_, change, back) => {
    const { answers, now } = await open();
    choose("#010101");
    fireEvent.click(button());
    await advance();
    change();
    back();
    expect(screen.queryByText("Tracing…")).toBeNull();
    answers[0]!(packet([[square, hole]]));
    await advance();
    expect(now.path).toBeUndefined();
    await traced(answers);
    expect(now.path).toBeTruthy();
  },
);

it("ignores a late answer after closing and reopening the editor", async () => {
  let answer: Answer = () => {};
  vi.mocked(invoke).mockImplementation(
    () => new Promise((resolve) => (answer = resolve as Answer)),
  );
  const { result, rerender } = renderHook(
    (source: ImageView | undefined) => useTrace(source),
    { initialProps: image as ImageView | undefined },
  );
  act(() =>
    result.current.set({ ...result.current.settings, color: "#010101" }),
  );
  act(() => void result.current.run!());
  await advance();
  expect(result.current.pending).toBe(true);
  rerender(undefined);
  rerender(image);
  answer(packet([[square]]));
  await advance();
  expect(result.current.path).toBeUndefined();
  expect(result.current.pending).toBe(false);
});

it("never shows an answer for another color or after closing", async () => {
  const { answers, now, unmount } = await open();
  choose("#010101");
  fireEvent.click(button());
  await advance();
  choose("#FDFDFD");
  expect(screen.queryByText("Tracing…")).toBeNull();
  await traced(answers, packet([[hole]]));
  expect(screen.getByRole("status")).toHaveTextContent("1 area · 0 holes");
  answers[0]!(packet([[square, hole]]));
  await advance();
  expect(screen.getByRole("status")).toHaveTextContent("1 area · 0 holes");
  choose("#010101");
  await advance();
  expect(now.path).toBeUndefined();
  fireEvent.click(button());
  await advance();
  unmount();
  answers[2]!(packet([[square]]));
  await advance();
  expect(now.path).toBeUndefined();
});

it("keeps the outline while only color visibility or Solo changes", async () => {
  const { answers, now } = await open();
  choose("#010101");
  await traced(answers);
  const path = now.path;
  fireEvent.click(screen.getByLabelText("Visible #FDFDFD"));
  fireEvent.click(screen.getByLabelText("Solo #010101"));
  await advance();
  expect(now.path).toBe(path);
  expect(requests()).toHaveLength(1);
});

it("explains the earlier rule and never switches it", async () => {
  const { now } = await open({ ...image, distinctColors: undefined });
  expect(
    screen.getByText(/can give different shapes the same color/),
  ).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Trace color" })).toBeNull();
  const before = now.draft!.image;
  fireEvent.click(screen.getByText(/Use new color rule/));
  expect(now.draft).toEqual({ image: before, mode: "Color Quantization" });
  expect(now.draft!.image.distinctColors).toBeUndefined();
  expect(requests()).toHaveLength(0);
});

it("needs Limit colors before it offers tracing", async () => {
  await open({ ...image, maxColors: undefined, distinctColors: undefined });
  expect(screen.queryByText(/Trace color/)).toBeNull();
  expect(screen.getByText("Set up Color Quantization")).toBeInTheDocument();
});

it("explains invalid settings and shows the reason a trace was refused", async () => {
  const { answers, now } = await open();
  choose("#010101");
  type("Smallest area (mm²)", "-1");
  expect(screen.getByRole("alert")).toHaveTextContent(/0 to 10,000 mm²/);
  expect(screen.getByLabelText("Smallest area (mm²)")).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  expect(button()).toBeDisabled();
  type("Smallest area (mm²)", "1");
  type("Simplification (mm)", "11");
  expect(screen.getByRole("alert")).toHaveTextContent(/0 to 10 mm/);
  type("Simplification (mm)", "0.1");
  expect(screen.queryByRole("alert")).toBeNull();
  for (const [reply, message] of [
    [
      () => Promise.reject("The outline has too many points."),
      /too many points/,
    ],
    [() => Promise.reject(Error("internal")), /Cannot trace this color/],
    [() => new ArrayBuffer(3), /Cannot trace this color/],
  ] as const) {
    fireEvent.click(button());
    await advance();
    answers.at(-1)!(reply());
    await advance();
    expect(screen.getByRole("alert")).toHaveTextContent(message);
    expect(now.path).toBeUndefined();
  }
});
