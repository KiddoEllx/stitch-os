import "@testing-library/jest-dom/vitest";
import { webcrypto } from "node:crypto";
import { invoke } from "@tauri-apps/api/core";
import {
  cleanup,
  render,
  screen,
  fireEvent,
  waitFor,
  within,
  act,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Viewer } from "../Viewer";
import { checkBindings, shortcuts } from "../shortcuts";
import { RecoveryOffer } from "../ProjectActions";
import { load, type Loaded } from "../load";
import { blankReplay, emptyReplay, indexPlan, type Preview } from "../replay";
import plans from "./plans.json";

vi.mock("../load", () => ({ load: vi.fn() }));
vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
const initial: Loaded = {
  snapshot: new ArrayBuffer(1),
  input: "motif",
  replay: indexPlan(plans.mixed.view as Preview),
};
const hole: Loaded = {
  snapshot: new ArrayBuffer(2),
  input: "hole",
  replay: { ...indexPlan(plans.hole.view as Preview), name: "Hole" },
};
const button = (name: string) => screen.getByRole("button", { name });
const cursor = () => screen.getByLabelText("Applied commands");
const select = () =>
  fireEvent.change(screen.getByLabelText("Design examples"), {
    target: { value: "hole" },
  });
const disconnect = vi.fn();
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  vi.mocked(invoke).mockResolvedValue(undefined);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect = disconnect;
    },
  );
  vi.stubGlobal("matchMedia", () => ({
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  vi.mocked(load).mockResolvedValueOnce(initial);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

it("offers each recovery and deletes only the explicitly discarded copy", async () => {
  const copies = ["previous", "discarded", "newest"].map((id) => ({
    id,
    modified: 100,
  }));
  vi.mocked(invoke).mockResolvedValueOnce(copies);
  const recover = vi.fn();
  render(<RecoveryOffer recover={recover} />);
  await screen.findByText(/previous/);
  fireEvent.click(screen.getByText("Later"));
  expect(invoke).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByText("Discard"));
  await screen.findByText(/newest/);
  expect(invoke).toHaveBeenLastCalledWith("release_project", {
    id: "discarded",
    retire: true,
    discard: true,
  });
  fireEvent.click(screen.getByText("Recover"));
  expect(recover).toHaveBeenCalledWith("newest");
  expect(invoke).toHaveBeenCalledTimes(2);
});

const divider = () =>
  screen.getByRole("separator", { name: "Inspector width" });
const resizeWindow = (width: number) => {
  vi.stubGlobal("innerWidth", width);
  fireEvent.resize(window);
};

it("resizes by keyboard without seeking, resets, and retains the live canvas and choices", async () => {
  const { container } = render(<Viewer />);
  const canvas = await screen.findByLabelText("Sample stitch preview");
  const header = within(container.querySelector("header")!);
  const inspector = () => within(screen.getByRole("complementary"));
  const zoom = within(screen.getByRole("group", { name: "Zoom" }));
  const visibility = within(screen.getByRole("group", { name: "Visibility" }));
  fireEvent.change(cursor(), { target: { value: 9 } });
  fireEvent.click(inspector().getByRole("button", { name: "Highlight A (A)" }));
  fireEvent.click(visibility.getByRole("button", { name: "Travel" }));
  fireEvent.click(zoom.getByRole("button", { name: "Zoom in" }));
  const handle = divider();
  handle.focus();
  fireEvent.keyDown(handle, { key: "ArrowLeft" });
  expect(handle).toHaveAttribute("aria-valuenow", "304");
  fireEvent.keyDown(handle, { key: "ArrowRight" });
  expect(handle).toHaveAttribute("aria-valuenow", "288");
  fireEvent.keyDown(handle, { key: "Home" });
  expect(handle).toHaveAttribute("aria-valuenow", "248");
  fireEvent.keyDown(handle, { key: "End" });
  expect(handle).toHaveAttribute(
    "aria-valuenow",
    handle.getAttribute("aria-valuemax"),
  );
  expect(handle).toHaveFocus();
  fireEvent.click(
    inspector().getByRole("button", { name: "Reset inspector width" }),
  );
  expect(handle).toHaveAttribute("aria-valuenow", "288");
  fireEvent.click(header.getByRole("button", { name: "Inspector" }));
  expect(screen.queryByRole("complementary")).toBeNull();
  fireEvent.click(header.getByRole("button", { name: "Inspector" }));
  expect(
    inspector().getByRole("button", { name: "Highlight A (A)" }),
  ).toHaveAttribute("aria-pressed", "true");
  expect(visibility.getByRole("button", { name: "Travel" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(zoom.getByRole("button", { name: "Fit design" })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  expect(screen.getByLabelText("Sample stitch preview")).toBe(canvas);
  expect(cursor()).toHaveValue(9);
  expect(load).toHaveBeenCalledTimes(1);
});

it("bounds captured drag, rolls back lost capture and restores width and collapse after reopening", async () => {
  resizeWindow(1280);
  const view = render(<Viewer />);
  const handle = await screen.findByRole("separator");
  handle.setPointerCapture = vi.fn();
  const down = { pointerId: 1, button: 0, clientX: 900 };
  fireEvent.pointerDown(handle, down);
  expect(handle.setPointerCapture).toHaveBeenCalledWith(1);
  fireEvent.pointerMove(handle, { pointerId: 1, clientX: 1200 });
  expect(handle).toHaveAttribute("aria-valuenow", "248");
  fireEvent.lostPointerCapture(handle, { pointerId: 1 });
  expect(handle).toHaveAttribute("aria-valuenow", "288");
  fireEvent.pointerDown(handle, down);
  fireEvent.pointerMove(handle, { pointerId: 1, clientX: 300 });
  expect(handle).toHaveAttribute("aria-valuenow", "448");
  fireEvent.pointerUp(handle, { pointerId: 1, clientX: 300 });
  fireEvent.lostPointerCapture(handle, { pointerId: 1 });
  fireEvent.click(button("Inspector"));
  view.unmount();
  vi.mocked(load).mockResolvedValueOnce(initial);
  render(<Viewer />);
  await screen.findByRole("heading", { name: "Sample" });
  expect(button("Inspector")).toHaveAttribute("aria-expanded", "false");
  fireEvent.click(button("Inspector"));
  expect(divider()).toHaveAttribute("aria-valuenow", "448");
});

it("clamps a restored width and keeps narrow overrides separate from desktop preferences", async () => {
  const key = "stitch-os.viewer.inspector";
  const saved = JSON.stringify({ width: 9000, collapsed: false });
  localStorage.setItem(key, saved);
  resizeWindow(900);
  render(<Viewer />);
  await screen.findByRole("heading", { name: "Sample" });
  expect(divider()).toHaveAttribute("aria-valuenow", "320");
  resizeWindow(640);
  expect(screen.queryByRole("separator")).toBeNull();
  fireEvent.click(button("Inspector"));
  expect(divider()).toHaveAttribute("aria-valuenow", "288");
  fireEvent.click(button("Inspector"));
  resizeWindow(1280);
  expect(divider()).toHaveAttribute("aria-valuenow", "448");
  expect(localStorage.getItem(key)).toBe(saved);
  fireEvent.click(button("Inspector"));
  resizeWindow(640);
  fireEvent.click(button("Inspector"));
  resizeWindow(1280);
  expect(screen.queryByRole("separator")).toBeNull();
  expect(load).toHaveBeenCalledTimes(1);
});

it("recovers from malformed settings and still resizes when storage writes fail", async () => {
  localStorage.setItem("stitch-os.viewer.inspector", "{");
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new Error("full");
  });
  render(<Viewer />);
  const handle = await screen.findByRole("separator");
  expect(handle).toHaveAttribute("aria-valuenow", "288");
  fireEvent.keyDown(handle, { key: "Home" });
  expect(handle).toHaveAttribute("aria-valuenow", "248");
  fireEvent.keyDown(handle, { key: "Enter" });
  expect(handle).toHaveAttribute("aria-valuenow", "288");
});

it("keeps the last good design on cancellation, stale results or failed import", async () => {
  let resolve!: (result: Loaded) => void;
  vi.mocked(load)
    .mockImplementationOnce(
      () =>
        new Promise((r) => {
          resolve = r;
        }),
    )
    .mockRejectedValueOnce(Error("Invalid JSON"));
  render(<Viewer />);
  await screen.findByRole("heading", { name: "Sample" });
  select();
  await waitFor(() => expect(load).toHaveBeenCalledTimes(2));
  fireEvent.click(
    within(screen.getByRole("status")).getByRole("button", { name: "Cancel" }),
  );
  expect(vi.mocked(load).mock.calls[1]![1].aborted).toBe(true);
  await act(async () => resolve(hole));
  expect(cursor()).toHaveValue(57);
  const input = screen.getByLabelText("Project file");
  fireEvent.change(input, { target: { files: [] } });
  expect(load).toHaveBeenCalledTimes(2);
  fireEvent.change(input, {
    target: { files: [new File(["bad"], "bad.json")] },
  });
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Invalid JSON Still showing Sample.",
  );
  expect(cursor()).toHaveValue(57);
});

it("seeks via the keyboard, ignores fields, retains cursor on visibility changes and cleans up", async () => {
  const cancel = vi.fn();
  vi.stubGlobal("requestAnimationFrame", () => 93);
  vi.stubGlobal("cancelAnimationFrame", cancel);
  vi.mocked(load).mockResolvedValueOnce(hole);
  const view = render(<Viewer />);
  await screen.findByRole("heading", { name: "Sample" });
  select();
  await screen.findByRole("heading", { name: "Hole" });
  const timeline = within(view.container.querySelector("footer")!);
  const visibility = within(screen.getByRole("group", { name: "Visibility" }));
  const header = within(view.container.querySelector("header")!);
  expect(timeline.getByRole("button", { name: "End" })).toBeDisabled();
  fireEvent.change(cursor(), { target: { value: 20 } });
  fireEvent.keyDown(cursor(), { key: "ArrowRight" });
  expect(cursor()).toHaveValue(20);
  fireEvent.keyDown(document.body, { key: "ArrowRight", shiftKey: true });
  expect(cursor()).toHaveValue(23);
  fireEvent.click(timeline.getByRole("button", { name: "Previous command" }));
  for (const name of ["Travel", "Points", "Events", "Grid", "Light surface"])
    fireEvent.click(visibility.getByRole("button", { name }));
  fireEvent.click(header.getByRole("button", { name: "Inspector" }));
  expect(cursor()).toHaveValue(22);
  fireEvent.keyDown(document.body, { key: "Home" });
  expect(timeline.getByRole("button", { name: "Start" })).toBeDisabled();
  fireEvent.click(timeline.getByRole("button", { name: "Play" }));
  expect(timeline.getByRole("button", { name: "Pause" })).toBeEnabled();
  view.unmount();
  expect(cancel).toHaveBeenCalledWith(93);
  expect(disconnect).toHaveBeenCalled();
  expect(load).toHaveBeenCalledTimes(2);
});

it("ignores a superseded example after a successful project switch", async () => {
  let resolve!: (result: Loaded) => void;
  vi.mocked(load)
    .mockImplementationOnce(
      () =>
        new Promise((r) => {
          resolve = r;
        }),
    )
    .mockResolvedValueOnce({ ...hole, input: new File([], "saved.json") });
  render(<Viewer />);
  await screen.findByRole("heading", { name: "Sample" });
  select();
  await waitFor(() => expect(load).toHaveBeenCalledTimes(2));
  fireEvent.change(screen.getByLabelText("Project file"), {
    target: { files: [new File([], "saved.json")] },
  });
  await screen.findByRole("heading", { name: "Hole" });
  await act(async () => resolve(initial));
  expect(cursor()).toHaveValue(64);
});

const report = {
  label: "test",
  thread_ids: ["A"],
  warnings: ["Check hoop"],
  file_bytes: 728,
  start_mm: [0, 0.5],
  placement_offset_mm: [0, -0.5],
  size_mm: [20, 9],
  final_units: [0, 90],
  max_displacement_mm: 0,
  max_error_mm: [0, 0],
};

it("pauses in Design outlines, keeps complete geometry at partial playback and exports the same snapshot", async () => {
  vi.stubGlobal("requestAnimationFrame", () => 42);
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  vi.mocked(invoke).mockResolvedValue(report);
  const { container } = render(<Viewer />);
  const canvas = await screen.findByLabelText("Sample stitch preview");
  const view = within(screen.getByRole("group", { name: "Canvas view" }));
  const visibility = within(screen.getByRole("group", { name: "Visibility" }));
  const timeline = within(container.querySelector("footer")!);
  const header = within(container.querySelector("header")!);
  expect(view.getByRole("button", { name: "Stitches" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  fireEvent.change(cursor(), { target: { value: 9 } });
  fireEvent.click(inspectorButton("Highlight A (A)"));
  fireEvent.click(visibility.getByRole("button", { name: "Travel" }));
  fireEvent.click(timeline.getByRole("button", { name: "Play" }));
  fireEvent.click(view.getByRole("button", { name: "Design outlines" }));
  expect(screen.getByText(/Missing regeneration settings/)).toBeVisible();
  expect(screen.queryByLabelText("Shapes")).toBeNull();
  expect(screen.queryByRole("button", { name: "Select" })).toBeNull();
  expect(screen.getByText("Playback paused")).toBeVisible();
  expect(timeline.getByRole("button", { name: "Play" })).toBeDisabled();
  expect(cursor()).toBeDisabled();
  fireEvent.keyDown(document.body, { key: "End" });
  expect(cursor()).toHaveValue(9);
  expect(container.querySelector(".needle")).toBeNull();
  const paths = () =>
    [...container.querySelectorAll(".outlines path:not(.outline-edge)")].map(
      (p) => p.getAttribute("d"),
    );
  expect(paths()).toEqual(initial.replay.design!.paths.map((p) => p.d));
  for (const mode of ["Design outlines", "Both", "Stitches"]) {
    fireEvent.click(view.getByRole("button", { name: mode }));
    if (mode === "Both") expect(paths()).toHaveLength(4);
    fireEvent.click(header.getByRole("button", { name: "Export DST" }));
    await screen.findByText("Check hoop");
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Cancel",
      }),
    );
  }
  const requests = vi
    .mocked(invoke)
    .mock.calls.filter(([cmd]) => cmd === "prepare_dst");
  expect(requests).toHaveLength(3);
  for (const call of requests) expect(call[1]).toBe(initial.snapshot);
  expect(paths()).toHaveLength(0);
  expect(cursor()).toHaveValue(9);
  expect(timeline.getByRole("button", { name: "Play" })).toBeEnabled();
  expect(visibility.getByRole("button", { name: "Travel" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(inspectorButton("Highlight A (A)")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(container.querySelector("canvas")).toBe(canvas);
  expect(load).toHaveBeenCalledTimes(1);
});

it("keeps plan-only playback without synthesizing outlines", async () => {
  vi.mocked(load).mockResolvedValueOnce({
    ...hole,
    replay: indexPlan({ ...(plans.hole.view as Preview), outlines: undefined }),
  });
  render(<Viewer />);
  await screen.findByRole("heading", { name: "Sample" });
  select();
  await screen.findByText(/No visible source paths/);
  expect(button("Both")).toBeDisabled();
  expect(button("Design outlines")).toBeDisabled();
  fireEvent.click(button("Previous command"));
  expect(cursor()).toHaveValue(63);
});

function mockSurface() {
  vi.stubGlobal("devicePixelRatio", 1.25);
  vi.spyOn(
    HTMLCanvasElement.prototype,
    "getBoundingClientRect",
  ).mockReturnValue(new DOMRect(0, 0, 800.25, 400.3));
  const stroke = vi.fn();
  const setTransform = vi.fn();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    clearRect: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    transform: vi.fn(),
    drawImage: vi.fn(),
    setTransform,
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    stroke,
    beginPath: vi.fn(),
    isPointInStroke: () => true,
  } as unknown as CanvasRenderingContext2D);
  return { stroke, setTransform };
}

const down = { pointerId: 1, clientX: 225, clientY: 123, button: 0 };
const moved = { ...down, clientX: 300 };
function editable(revision = initial.replay.revision): Loaded {
  const { design_id: id, design } = initial.replay;
  return {
    ...initial,
    replay: {
      ...initial.replay,
      revision,
      source: { profile: "workspace-v1", design: { id, revision, layers: [] } },
      design: {
        ...design!,
        paths: design!.paths.map((p) => ({
          ...p,
          target: {
            object_id: "sample",
            filled: false,
            bounds: { min_x: 0, max_x: 20, min_y: 0, max_y: 0 },
          },
        })),
      },
    },
  };
}
async function openEditor() {
  mockSurface();
  vi.stubGlobal("Path2D", class {});
  vi.mocked(load).mockReset().mockResolvedValueOnce(editable());
  render(<Viewer />);
  const canvas = await screen.findByLabelText("Sample stitch preview");
  canvas.setPointerCapture = vi.fn();
  canvas.hasPointerCapture = () => false;
  expect(screen.queryByRole("button", { name: "Select" })).toBeNull();
  fireEvent.click(
    within(screen.getByLabelText("Canvas view")).getByRole("button", {
      name: "Both",
    }),
  );
  fireEvent.click(
    within(screen.getByLabelText("Canvas tool")).getByRole("button", {
      name: "Select",
    }),
  );
  return canvas;
}

function mockRaster() {
  vi.stubGlobal("crypto", webcrypto);
  vi.stubGlobal("ImageData", class {});
  const bitmap = vi.fn();
  vi.stubGlobal("createImageBitmap", bitmap);
  const packet = new ArrayBuffer(25);
  new Uint32Array(packet, 0, 4).set([1200, 600, 2, 1]);
  return { bitmap, packet };
}

it("fits a session reference in millimeters and preserves it across cancel and failed replacement", async () => {
  const canvas = await openEditor();
  const { bitmap, packet } = mockRaster();
  const close = vi.fn();
  bitmap.mockResolvedValueOnce({ close });
  vi.mocked(invoke).mockResolvedValueOnce(packet);
  const pick = () =>
    fireEvent.click(screen.getByText("Import Reference Image"));
  pick();
  expect(await screen.findByText("1200 × 600 px")).toBeVisible();
  const width = () => screen.getByLabelText("Reference Width (mm)");
  fireEvent.change(width(), { target: { value: "60" } });
  fireEvent.blur(width());
  expect(screen.getByText("Height 30 mm")).toBeVisible();
  fireEvent.change(width(), { target: { value: "0" } });
  fireEvent.blur(width());
  expect(width()).toHaveValue(60);
  const ctx = (canvas as HTMLCanvasElement).getContext("2d")!;
  expect(ctx.drawImage).toHaveBeenCalled();
  vi.mocked(invoke).mockResolvedValueOnce(new ArrayBuffer(0));
  pick();
  await screen.findByText("Import Reference Image");
  vi.mocked(invoke).mockRejectedValueOnce("Choose a still PNG or JPEG.");
  pick();
  expect(await screen.findByRole("alert")).toHaveTextContent("Choose a still");
  expect(width()).toHaveValue(60);
  expect(close).not.toHaveBeenCalled();
  const replacement = vi.fn();
  bitmap.mockResolvedValueOnce({ close: replacement });
  vi.mocked(invoke).mockResolvedValueOnce(packet);
  pick();
  await waitFor(() => expect(close).toHaveBeenCalledOnce());
  fireEvent.click(screen.getByLabelText("Remove reference"));
  expect(replacement).toHaveBeenCalledOnce();
  expect(screen.queryByText("Reference image")).toBeNull();
  expect(load).toHaveBeenCalledTimes(1);
  expect(document.querySelector(".unsaved")).toBeNull();
});

it("embeds explicitly and restores placement, visibility and removal without regenerating", async () => {
  await openEditor();
  const { bitmap, packet } = mockRaster();
  const close = vi.fn();
  bitmap.mockResolvedValueOnce({ close, width: 2, height: 1 });
  vi.mocked(invoke).mockResolvedValueOnce(packet);
  fireEvent.click(screen.getByText("Import Reference Image"));
  const embed = await screen.findByLabelText("Embed in project");
  expect(embed).not.toBeChecked();
  expect(screen.getByText(/GPS location, even when hidden/)).toBeVisible();
  vi.mocked(invoke).mockResolvedValueOnce(
    new TextEncoder().encode("3335").buffer,
  );
  fireEvent.click(embed);
  await screen.findByText("Unsaved");
  expect(embed).toBeChecked();
  const width = () => screen.getByLabelText("Reference Width (mm)");
  fireEvent.change(width(), { target: { value: "60" } });
  fireEvent.blur(width());
  fireEvent.click(screen.getByLabelText("Hide reference"));
  fireEvent.click(screen.getByLabelText("Remove reference"));
  expect(screen.queryByLabelText("Embed in project")).toBeNull();
  fireEvent.click(screen.getByLabelText("Undo Remove reference"));
  expect(screen.getByLabelText("Show reference")).toBeVisible();
  expect(width()).toHaveValue(60);
  fireEvent.click(screen.getByLabelText("Undo Change reference"));
  expect(screen.getByLabelText("Hide reference")).toBeVisible();
  fireEvent.click(screen.getByLabelText("Undo Change reference"));
  expect(width()).toHaveValue(100);
  fireEvent.click(screen.getByLabelText("Undo Embed reference"));
  expect(screen.queryByText("Unsaved")).toBeNull();
  fireEvent.click(screen.getByLabelText("Redo Embed reference"));
  expect(screen.getByLabelText("Embed in project")).toBeChecked();
  expect(load).toHaveBeenCalledOnce();
  expect(close).not.toHaveBeenCalled();
});

it("isolates an image draft, cancels invalid crops and commits exactly one undoable edit", async () => {
  const canvas = await openEditor();
  const { bitmap, packet } = mockRaster();
  bitmap.mockResolvedValueOnce({ close: vi.fn(), width: 2, height: 1 });
  vi.mocked(invoke).mockResolvedValueOnce(packet);
  fireEvent.click(screen.getByText("Import Reference Image"));
  const width = await screen.findByLabelText("Reference Width (mm)");
  fireEvent.change(width, { target: { value: "60" } });
  fireEvent.blur(width);
  vi.mocked(invoke).mockResolvedValueOnce(
    new TextEncoder().encode("3335").buffer,
  );
  fireEvent.click(screen.getByLabelText("Embed in project"));
  await screen.findByLabelText("Undo Embed reference");
  const start = () => fireEvent.click(screen.getByText("Edit Image"));
  start();
  expect(screen.getByLabelText("Zoom area")).toBeDisabled();
  expect(screen.getByLabelText("Save")).toBeDisabled();
  expect(screen.queryByText("Pen")).toBeNull();
  const change = (label: string, value: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  change("Crop X (px)", "200");
  expect(screen.getByText("Apply")).toBeDisabled();
  fireEvent.keyDown(screen.getByLabelText("Crop X (px)"), { key: "Escape" });
  expect(screen.getByLabelText("Reference Width (mm)")).toHaveValue(60);
  start();
  change("Crop X (px)", "200");
  change("Crop width (px)", "1000");
  expect(screen.getByLabelText("Image center X (mm)")).toHaveValue(5);
  expect(screen.getByLabelText("Image width (mm)")).toHaveValue(50);
  fireEvent.click(screen.getByLabelText("Rotate +90°"));
  expect(screen.getByText("30 × 50 mm")).toBeVisible();
  fireEvent.click(screen.getByText("Flip horizontal"));
  fireEvent.click(screen.getByText("Apply"));
  expect(await screen.findByLabelText("Reference Width (mm)")).toHaveValue(50);
  fireEvent.click(screen.getByLabelText("Undo Edit image"));
  expect(screen.getByLabelText("Reference Width (mm)")).toHaveValue(60);
  expect(screen.getByLabelText("Undo Embed reference")).toBeEnabled();
  fireEvent.click(screen.getByLabelText("Redo Edit image"));
  start();
  expect(screen.getByLabelText("Rotation (degrees)")).toHaveValue(90);
  expect(screen.getByText("Flip horizontal")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  fireEvent.click(screen.getByText("Reset Crop"));
  fireEvent.keyDown(canvas, { key: "Escape" });
  expect(screen.getByLabelText("Reference Width (mm)")).toHaveValue(50);
  expect(load).toHaveBeenCalledOnce();
});

it("releases the old bitmap and a late replacement after switching documents", async () => {
  await openEditor();
  const { bitmap, packet } = mockRaster();
  const close = vi.fn(),
    late = vi.fn();
  let finish!: (value: unknown) => void;
  bitmap.mockResolvedValueOnce({ close }).mockReturnValueOnce(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  vi.mocked(invoke).mockResolvedValueOnce(packet).mockResolvedValueOnce(packet);
  fireEvent.click(screen.getByText("Import Reference Image"));
  await screen.findByText("1200 × 600 px");
  fireEvent.click(screen.getByText("Import Reference Image"));
  await waitFor(() => expect(bitmap).toHaveBeenCalledTimes(2));
  vi.mocked(load).mockResolvedValueOnce(hole);
  select();
  await screen.findByLabelText("Hole stitch preview");
  expect(close).toHaveBeenCalledOnce();
  await act(async () => finish({ close: late }));
  expect(late).toHaveBeenCalledOnce();
  expect(screen.queryByText("1200 × 600 px")).toBeNull();
});

const tab = (name: string) =>
  fireEvent.click(
    within(screen.getByLabelText("Inspector sections")).getByRole("tab", {
      name,
    }),
  );
const inspectorButton = (name: string) =>
  within(screen.getByLabelText("Stitch inspector")).getByRole("button", {
    name,
  });
const viewButton = (name: string) =>
  within(screen.getByLabelText("Canvas view")).getByRole("button", { name });
function layered(revision = initial.replay.revision) {
  const data = editable(revision);
  const obj = {
    id: "sample",
    name: "Outline",
    thread_id: "A",
    locked: false,
    visible: true,
    parameters: { stitch_type: "RUNNING" },
  };
  data.replay.source!.design.layers = [
    { id: "one", name: "First", visible: true, locked: false, objects: [obj] },
    { id: "two", name: "Second", visible: true, locked: false, objects: [] },
  ];
  return data;
}
async function openLayers(data = layered()) {
  mockSurface();
  vi.stubGlobal("Path2D", class {});
  vi.mocked(load).mockReset().mockResolvedValueOnce(data);
  render(<Viewer />);
  const canvas = await screen.findByLabelText("Sample stitch preview");
  canvas.setPointerCapture = vi.fn();
  canvas.hasPointerCapture = () => false;
  tab("Layers");
  expect(screen.queryByText("New layer")).toBeNull();
  fireEvent.click(viewButton("Both"));
  return canvas;
}

const historyKey = (
  key: string,
  shiftKey = false,
  target: HTMLElement = document.body,
) => fireEvent.keyDown(target, { key, ctrlKey: true, shiftKey });

it("checks conflicts across overlapping focus and selection contexts", () => {
  expect(() => checkBindings(shortcuts)).not.toThrow();
  expect(() =>
    checkBindings({
      ...shortcuts,
      collision: { ...shortcuts.fit, keys: ["ArrowRight"] },
    }),
  ).toThrow(/conflict/);
  expect(() =>
    checkBindings({
      ...shortcuts,
      collision: { ...shortcuts.open, keys: ["ctrl+shift+z"] },
    }),
  ).toThrow(/redo/);
});

it("searches registry hints, isolates the dialog and restores canvas focus", async () => {
  const canvas = await openEditor();
  canvas.focus();
  expect(button("Export DST")).toHaveAttribute(
    "aria-keyshortcuts",
    "Control+Shift+E",
  );
  fireEvent.keyDown(canvas, { key: "F1" });
  const dialog = within(
    screen.getByRole("dialog", { name: "Keyboard Shortcuts" }),
  );
  const search = dialog.getByLabelText("Search shortcuts");
  expect(search).toHaveFocus();
  fireEvent.change(search, { target: { value: "ctrl+shift+e" } });
  expect(dialog.getByText("Export DST")).toBeVisible();
  expect(dialog.queryByText("Redo")).toBeNull();
  fireEvent.change(search, { target: { value: "غرز" } });
  expect(dialog.getByRole("status")).toHaveTextContent("No shortcuts");
  expect(historyKey("s")).toBe(true);
  expect(fireEvent.keyDown(search, { key: "Delete" })).toBe(true);
  expect(fireEvent.keyDown(search, { key: "Tab" })).toBe(true);
  fireEvent.click(dialog.getByLabelText("Close shortcuts"));
  expect(canvas).toHaveFocus();
  expect(invoke).not.toHaveBeenCalled();
  vi.mocked(invoke).mockResolvedValueOnce(report);
  historyKey("E", true, canvas);
  await screen.findByText("Check hoop");
  expect(screen.getByLabelText(/Trim policy/)).toHaveFocus();
  fireEvent.click(button("Cancel"));
  expect(canvas).toHaveFocus();
  expect(vi.mocked(invoke).mock.calls.map(([cmd]) => cmd)).toEqual([
    "prepare_dst",
    "discard_dst",
  ]);
});

it("preserves displayed letters, AltGr, composition and native input commands", async () => {
  const canvas = await openLayers();
  const name = screen.getByLabelText("Actions for Outline");
  fireEvent.click(name);
  const field = screen.getByLabelText("Name");
  field.focus();
  fireEvent.change(field, { target: { value: "شعار الفريق" } });
  expect(
    fireEvent.keyDown(field, {
      key: "@",
      code: "Digit2",
      ctrlKey: true,
      altKey: true,
      modifierAltGraph: true,
    }),
  ).toBe(true);
  for (const key of ["Delete", "Backspace", "ArrowUp", "Tab", "v", "ن"]) {
    expect(fireEvent.keyDown(field, { key })).toBe(true);
  }
  expect(historyKey("z", false, field)).toBe(true);
  expect(field).toHaveValue("شعار الفريق");
  fireEvent.keyDown(field, { key: "Escape" });
  canvas.focus();
  for (const event of [
    { key: "s", ctrlKey: true, altKey: true },
    { key: "s", ctrlKey: true, modifierAltGraph: true },
    { key: "Dead", code: "KeyP" },
    { key: "p", isComposing: true },
    { key: "p", keyCode: 229 },
    { key: "ح", code: "KeyP" },
    { key: "v", metaKey: true },
  ])
    expect(fireEvent.keyDown(canvas, event)).toBe(true);
  expect(button("Pan")).toHaveAttribute("aria-pressed", "true");
  expect(invoke).not.toHaveBeenCalled();
  fireEvent.keyDown(canvas, { key: "v" });
  expect(button("Select")).toHaveAttribute("aria-pressed", "true");
  expect(fireEvent.keyDown(button("Select"), { key: " " })).toBe(true);
  expect(fireEvent.keyDown(button("Select"), { key: "Enter" })).toBe(true);
  fireEvent.click(button("Zoom in"));
  fireEvent.keyDown(canvas, { key: "f" });
  expect(button("Fit design")).toHaveAttribute("aria-pressed", "true");
});

it("allows nudge repeats between accepted edits and uses AZERTY Ctrl+Z by key", async () => {
  const base = layered();
  const canvas = await openLayers(base);
  fireEvent.click(screen.getByLabelText("Select Outline"));
  canvas.focus();
  const next = layered(base.replay.revision + 1);
  vi.mocked(load).mockResolvedValueOnce(next).mockResolvedValueOnce(base);
  fireEvent.keyDown(canvas, { key: "ArrowLeft", repeat: true });
  await screen.findByText("Unsaved");
  expect(vi.mocked(load).mock.calls[1]![2]).toMatchObject({
    matrix: [1, 0, 0, 1, -0.1, 0],
  });
  expect(
    fireEvent.keyDown(canvas, { key: "w", code: "KeyZ", ctrlKey: true }),
  ).toBe(true);
  fireEvent.keyDown(canvas, { key: "z", code: "KeyW", ctrlKey: true });
  await screen.findByLabelText("Redo Move selection");
  expect(load).toHaveBeenCalledTimes(3);
  expect(vi.mocked(load).mock.calls[2]![3]).toEqual(base.replay.source);
});

it("dispatches one save after remount, ignoring held and already consumed events", async () => {
  vi.mocked(load).mockReset().mockResolvedValue(editable());
  const first = render(<Viewer />);
  await screen.findByLabelText("Sample stitch preview");
  first.unmount();
  render(<Viewer />);
  const canvas = await screen.findByLabelText("Sample stitch preview");
  canvas.focus();
  vi.mocked(invoke).mockResolvedValue("badge.stitchos");
  canvas.addEventListener("keydown", (e) => e.preventDefault(), { once: true });
  historyKey("s", false, canvas);
  expect(invoke).not.toHaveBeenCalled();
  historyKey("s", false, canvas);
  await screen.findByText("badge.stitchos");
  for (let i = 0; i < 3; i++)
    fireEvent.keyDown(canvas, { key: "s", ctrlKey: true, repeat: true });
  await act(async () => {
    await Promise.resolve();
  });
  expect(
    vi.mocked(invoke).mock.calls.filter(([cmd]) => cmd === "write_project"),
  ).toHaveLength(1);
});

it("resolves one Escape at a time and suppresses destructive repeats", async () => {
  const { canvas, tap } = await drawingCanvas();
  tap(120, 120);
  tap(200, 160);
  fireEvent.keyDown(canvas, { key: "Backspace", repeat: true });
  expect(document.querySelectorAll(".path-overlay rect")).toHaveLength(2);
  fireEvent.click(screen.getByText("Precision"));
  fireEvent.keyDown(canvas, { key: "Escape" });
  expect(screen.queryByLabelText("Grid spacing (mm)")).toBeNull();
  expect(document.querySelectorAll(".path-overlay rect")).toHaveLength(2);
  fireEvent.keyDown(canvas, { key: "Escape" });
  expect(document.querySelector(".path-overlay")).toBeNull();
  expect(load).toHaveBeenCalledOnce();
});

it("clears the temporary snap bypass and abandons a drag on window focus loss", async () => {
  const { canvas } = await drawingCanvas();
  fireEvent.click(screen.getByText("Snap"));
  const near = { ...down, clientX: 401, clientY: 201 };
  fireEvent.pointerMove(canvas, near);
  expect(document.querySelector(".snap-marker")).toBeVisible();
  fireEvent.keyDown(document.body, { key: "Alt", altKey: true });
  expect(document.querySelector(".snap-marker")).toBeNull();
  fireEvent.pointerDown(canvas, { ...near, altKey: true });
  fireEvent.blur(window);
  fireEvent.pointerUp(canvas, near);
  expect(document.querySelector(".path-overlay")).toBeNull();
  fireEvent.pointerMove(canvas, near);
  expect(document.querySelector(".snap-marker")).toBeVisible();
  expect(load).toHaveBeenCalledOnce();
});

async function moveOnce() {
  const base = layered();
  const canvas = await openLayers(base);
  fireEvent.click(screen.getByLabelText("Select Outline"));
  const next = layered(base.replay.revision + 1);
  vi.mocked(load).mockResolvedValueOnce(next);
  fireEvent.pointerDown(canvas, down);
  for (const clientX of [250, 260, 280])
    fireEvent.pointerMove(canvas, { ...down, clientX });
  historyKey("z");
  expect(load).toHaveBeenCalledTimes(1);
  fireEvent.pointerUp(canvas, moved);
  await screen.findByText("Unsaved");
  expect(load).toHaveBeenCalledTimes(2);
  return { base, next };
}

it("keeps the save point on the submitted snapshot when a newer edit completes first", async () => {
  const { next } = await moveOnce();
  let finish!: (name: string) => void;
  const pending = new Promise<string>((resolve) => {
    finish = resolve;
  });
  vi.mocked(invoke).mockImplementation(async (_, __, options) =>
    new Headers(options?.headers).get("x-mode") === "as" ? pending : null,
  );
  historyKey("s", true);
  await waitFor(() =>
    expect(invoke).toHaveBeenCalledWith("write_project", next.snapshot, {
      headers: { "x-mode": "as", "x-document": expect.any(String) },
    }),
  );
  const newer = layered(next.replay.revision + 1);
  vi.mocked(load)
    .mockResolvedValueOnce(newer)
    .mockResolvedValueOnce(next)
    .mockResolvedValueOnce(newer);
  fireEvent.click(screen.getByText("New layer"));
  await screen.findByLabelText("Undo Create layer");
  await act(async () => finish("刺繍.stitchos"));
  expect(screen.getByText("Unsaved")).toBeVisible();
  expect(screen.getByRole("heading", { name: "刺繍.stitchos" })).toBeVisible();
  historyKey("z");
  await screen.findByLabelText("Redo Create layer");
  expect(screen.queryByText("Unsaved")).toBeNull();
  historyKey("y");
  await screen.findByText("Unsaved");
});

it("stops New and Open on a canceled or failed save, and offers Save As for external changes", async () => {
  await moveOnce();
  const choose = (name: string) =>
    fireEvent.click(within(screen.getByRole("dialog")).getByText(name));
  const replies = vi
    .fn()
    .mockResolvedValueOnce(null)
    .mockRejectedValueOnce("Locked")
    .mockRejectedValueOnce("external_change");
  vi.mocked(invoke).mockImplementation(async (_, __, options) =>
    new Headers(options?.headers).get("x-mode") === "save" ? replies() : null,
  );
  fireEvent.click(screen.getByLabelText("New blank design"));
  choose("Save");
  await waitFor(() => expect(screen.getByLabelText("Save")).toBeEnabled());
  expect(load).toHaveBeenCalledTimes(2);
  historyKey("o");
  choose("Save");
  await screen.findByText(/Project save failed.*Locked/);
  expect(load).toHaveBeenCalledTimes(2);
  historyKey("s");
  await screen.findByText("Project changed on disk");
  choose("Cancel");
  expect(screen.getByText("Unsaved")).toBeVisible();
  expect(load).toHaveBeenCalledTimes(2);
});

it("records one drag, respects native input undo and navigates both directions without new entries", async () => {
  const { base, next } = await moveOnce();
  fireEvent.click(screen.getByText("History"));
  const list = within(screen.getByRole("region", { name: "History states" }));
  expect(list.getAllByRole("listitem")).toHaveLength(2);
  expect(list.getByRole("button", { current: "step" })).toHaveTextContent(
    "Move selection",
  );
  historyKey("z", false, screen.getByLabelText("Applied commands"));
  expect(load).toHaveBeenCalledTimes(2);
  vi.mocked(load)
    .mockResolvedValueOnce(base)
    .mockResolvedValueOnce(next)
    .mockResolvedValueOnce(base)
    .mockResolvedValueOnce(next);
  historyKey("z");
  await screen.findByLabelText("Redo Move selection");
  expect(screen.queryByText("Unsaved")).toBeNull();
  expect(vi.mocked(load).mock.calls[2]![3]).toEqual(base.replay.source);
  historyKey("y");
  await screen.findByText("Unsaved");
  fireEvent.click(list.getByRole("button", { name: "Opened design" }));
  await screen.findByLabelText("Redo Move selection");
  historyKey("Z", true);
  await screen.findByText("Unsaved");
  expect(list.getAllByRole("listitem")).toHaveLength(2);
  expect(screen.getByLabelText("Select Outline")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

it("preserves redo through failed restore, failed replacement, no-op and rejected edit until a successful branch", async () => {
  const { base, next } = await moveOnce();
  vi.mocked(load)
    .mockResolvedValueOnce(base)
    .mockRejectedValueOnce(Error("Invalid plan"))
    .mockRejectedValueOnce(Error("Bad project"))
    .mockResolvedValueOnce(null)
    .mockRejectedValueOnce(Error("Bad edit"))
    .mockResolvedValueOnce(next);
  historyKey("z");
  await screen.findByLabelText("Redo Move selection");
  historyKey("y");
  await screen.findByText(/Restore failed/);
  expect(screen.queryByText("Unsaved")).toBeNull();
  select();
  await screen.findByText(/Bad project/);
  const add = screen.getByText("New layer");
  fireEvent.click(add);
  await waitFor(() => expect(add).toBeEnabled());
  fireEvent.click(add);
  await screen.findByText(/Bad edit/);
  expect(screen.getByLabelText("Redo Move selection")).toBeEnabled();
  fireEvent.click(add);
  await screen.findByText("Unsaved");
  expect(screen.getByLabelText("Undo Create layer")).toBeEnabled();
  expect(screen.getByLabelText("Redo")).toBeDisabled();
});

it("blocks overlapping restores and ignores late work across same-revision branches and replacement", async () => {
  const { base, next } = await moveOnce();
  let late!: (result: Loaded) => void;
  vi.mocked(load).mockReturnValueOnce(
    new Promise((done) => {
      late = done;
    }),
  );
  historyKey("z");
  await screen.findByText(/Restoring history/);
  historyKey("z");
  expect(load).toHaveBeenCalledTimes(3);
  expect(button("Export DST")).toBeDisabled();
  fireEvent.keyDown(document.body, { key: "Escape" });
  vi.mocked(load).mockResolvedValueOnce(base).mockResolvedValueOnce(next);
  historyKey("z");
  await screen.findByLabelText("Redo Move selection");
  fireEvent.click(screen.getByText("New layer"));
  await screen.findByLabelText("Undo Create layer");
  await act(async () => late(base));
  expect(screen.getByText("Unsaved")).toBeVisible();
  vi.mocked(load)
    .mockReturnValueOnce(
      new Promise((done) => {
        late = done;
      }),
    )
    .mockResolvedValueOnce(base);
  historyKey("z");
  await screen.findByText(/Restoring history/);
  select();
  fireEvent.click(within(screen.getByRole("dialog")).getByText("Discard"));
  await waitFor(() => expect(screen.getByLabelText("Undo")).toBeDisabled());
  await act(async () => late(base));
  expect(screen.getByLabelText("Redo")).toBeDisabled();
  expect(screen.queryByText("Unsaved")).toBeNull();
});

it("shows a read-only imported hierarchy with inherited flags and no editing controls", async () => {
  const saved = layered().replay.source!.design.layers;
  saved[0]!.locked = true;
  saved[0]!.visible = false;
  mockSurface();
  vi.mocked(load)
    .mockReset()
    .mockResolvedValueOnce({
      ...initial,
      replay: { ...initial.replay, reviewLayers: saved },
    });
  render(<Viewer />);
  await screen.findByLabelText("Sample stitch preview");
  fireEvent.click(button("Both"));
  tab("Layers");
  expect(button("Unlock Outline")).toBeDisabled();
  expect(button("Show Outline")).toBeDisabled();
  expect(button("Draw on Second")).toBeDisabled();
  expect(screen.queryByText("New layer")).toBeNull();
  expect(screen.queryByLabelText("Actions for Outline")).toBeNull();
  expect(button("Export DST")).toBeEnabled();
  const canvas = screen.getByLabelText("Sample stitch and outline preview");
  canvas.focus();
  for (const key of ["p", "v", "n", "Delete"])
    expect(fireEvent.keyDown(canvas, { key })).toBe(true);
  expect(historyKey("s", false, canvas)).toBe(true);
  expect(invoke).not.toHaveBeenCalled();
});

it("moves the selected group to an eligible layer and confirms the group size", async () => {
  const data = layered();
  const layers = data.replay.source!.design.layers;
  const objects = layers[0]!.objects;
  objects.push({ ...objects[0]!, id: "other", name: "Other" });
  layers.push({ ...layers[1]!, id: "three", name: "Locked", locked: true });
  await openLayers(data);
  fireEvent.click(button("Select Other"));
  fireEvent.click(button("Select Outline"), { shiftKey: true });
  fireEvent.click(button("Actions for Outline"));
  vi.spyOn(window, "confirm").mockReturnValue(false);
  fireEvent.click(button("Delete"));
  expect(window.confirm).toHaveBeenCalledWith(
    expect.stringContaining("2 objects"),
  );
  expect(load).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole("option", { name: "Locked" })).toBeNull();
  vi.mocked(load).mockRejectedValueOnce(Error("Invalid sequence"));
  fireEvent.change(screen.getByLabelText("Move to layer"), {
    target: { value: "two" },
  });
  await screen.findByText(/Invalid sequence/);
  expect(vi.mocked(load).mock.calls[1]![2]).toMatchObject({
    action: "move",
    object_ids: ["other", "sample"],
    destination_id: "two",
  });
  expect(button("Select Other")).toHaveAttribute("aria-pressed", "true");
  expect(button("Select Outline")).toHaveAttribute("aria-pressed", "true");
});

it("shares selection in both directions without changing the active drawing layer", async () => {
  const canvas = await openLayers();
  const layers = within(
    screen.getByRole("region", { name: "Layers and objects" }),
  );
  const tools = within(screen.getByRole("group", { name: "Canvas tool" }));
  fireEvent.click(layers.getByRole("button", { name: "Draw on Second" }));
  const outline = layers.getByRole("button", { name: "Select Outline" });
  fireEvent.click(outline);
  expect(document.querySelector(".selection-frame")).toBeVisible();
  for (const pressed of ["false", "true"]) {
    fireEvent.pointerDown(canvas, { ...down, shiftKey: true });
    fireEvent.pointerUp(canvas, { ...down, shiftKey: true });
    expect(outline).toHaveAttribute("aria-pressed", pressed);
  }
  expect(
    layers.getByRole("button", { name: "Draw on Second" }),
  ).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(layers.getByRole("button", { name: "Collapse First" }));
  expect(document.querySelector(".selection-frame")).toBeVisible();
  expect(load).toHaveBeenCalledTimes(1);
  vi.mocked(load).mockRejectedValueOnce(Error("No usable stitches"));
  fireEvent.click(tools.getByRole("button", { name: "Pen" }));
  for (const p of [down, moved]) {
    fireEvent.pointerDown(canvas, p);
    fireEvent.pointerUp(canvas, p);
  }
  const options = within(document.querySelector<HTMLElement>(".path-options")!);
  fireEvent.click(options.getByRole("button", { name: "Finish open" }));
  await screen.findByText(/No usable stitches/);
  expect(vi.mocked(load).mock.calls[1]![2]).toMatchObject({
    target: { layer_id: "two" },
  });
  fireEvent.click(options.getByRole("button", { name: "Cancel path" }));
  tab("Inspector");
  fireEvent.change(screen.getByLabelText("Shapes"), {
    target: { value: "Line" },
  });
  vi.mocked(load).mockRejectedValueOnce(Error("Cannot sew line"));
  fireEvent.click(
    within(document.querySelector<HTMLElement>(".transform-panel")!).getByRole(
      "button",
      { name: "Create shape" },
    ),
  );
  await screen.findByText(/Cannot sew line/);
  expect(vi.mocked(load).mock.calls[2]![2]).toMatchObject({
    target: { layer_id: "two" },
  });
});

it("cancels a layer drag locally and rolls back a stale move and failed deletion", async () => {
  await openLayers();
  const grip = screen.getByTitle("Drag Second to reorder");
  grip.setPointerCapture = vi.fn();
  const destination = button("Draw on First");
  const row = destination.closest("[data-layer]")!;
  vi.spyOn(row, "getBoundingClientRect").mockReturnValue(
    new DOMRect(0, 100, 180, 60),
  );
  Object.defineProperty(document, "elementFromPoint", {
    configurable: true,
    value: () => destination,
  });
  try {
    fireEvent.pointerDown(grip, down);
    fireEvent.pointerMove(grip, down);
    expect(document.querySelector('[data-insert="before"]')).toBeVisible();
    fireEvent.keyDown(document.body, { key: "Escape" });
    fireEvent.pointerUp(grip, down);
    expect(document.querySelector("[data-insert]")).toBeNull();
    expect(load).toHaveBeenCalledTimes(1);
  } finally {
    Reflect.deleteProperty(document, "elementFromPoint");
  }
  vi.mocked(load)
    .mockResolvedValueOnce(layered())
    .mockRejectedValueOnce(Error("Sequence failed"));
  fireEvent.click(button("Actions for Second"));
  fireEvent.click(button("Move up"));
  expect(button("Export DST")).toBeDisabled();
  await screen.findByText(/mismatched design/);
  expect(vi.mocked(load).mock.calls[1]![2]).toMatchObject({
    action: "move",
    layer_id: "two",
    before_id: "one",
  });
  const confirm = vi
    .spyOn(window, "confirm")
    .mockReturnValueOnce(false)
    .mockReturnValueOnce(true);
  fireEvent.click(button("Actions for First"));
  fireEvent.click(button("Delete"));
  expect(confirm).toHaveBeenCalledWith(expect.stringContaining("1 object"));
  expect(load).toHaveBeenCalledTimes(2);
  fireEvent.click(button("Delete"));
  await screen.findByText(/Sequence failed/);
  expect(button("Select Outline")).toBeEnabled();
  expect(screen.queryByText("Unsaved")).toBeNull();
  expect(button("Export DST")).toBeEnabled();
});

it("clears the plan and selection on hiding the final object and restores from source", async () => {
  const data = layered();
  await openLayers(data);
  const revision = data.replay.revision + 1;
  const source = data.replay.source!;
  const design = {
    ...source.design,
    revision,
    name: data.replay.name,
    palette: { threads: data.replay.threads },
    layers: source.design.layers.map((l) => ({ ...l, visible: false })),
  };
  expect(() =>
    emptyReplay({
      ...source,
      design: { ...design, layers: source.design.layers },
    }),
  ).toThrow();
  vi.mocked(load)
    .mockResolvedValueOnce({
      ...data,
      snapshot: new ArrayBuffer(0),
      replay: emptyReplay({ ...source, design }),
    })
    .mockResolvedValueOnce(layered(revision + 1));
  fireEvent.click(button("Select Outline"));
  fireEvent.click(button("Hide First"));
  await screen.findByText(/All objects hidden/);
  expect(document.querySelector(".selection-frame")).toBeNull();
  expect(button("Export DST")).toBeDisabled();
  expect(button("New layer")).toBeEnabled();
  expect(button("Show Outline")).toBeDisabled();
  expect(screen.getByText("Unsaved")).toBeVisible();
  fireEvent.click(button("Show First"));
  await waitFor(() => expect(button("Export DST")).toBeEnabled());
  expect(vi.mocked(load).mock.calls[2]![2]).toMatchObject({
    action: "visibility",
    layer_id: "one",
    revision,
  });
});

it("holds local property drafts, cancels and restores settings on failed or stale Apply", async () => {
  const data = layered();
  const object = data.replay.source!.design.layers[0]!.objects[0]!;
  object.parameters.stitch_length_mm = 2.5;
  await openLayers(data);
  const header = within(document.querySelector("header")!);
  const exportButton = () => header.getByRole("button", { name: "Export DST" });
  fireEvent.click(inspectorButton("Select Outline"));
  tab("Properties");
  const length = screen.getByLabelText("Stitch length (mm)");
  const set = (value: string) =>
    fireEvent.change(length, { target: { value } });
  set("0");
  expect(screen.getByRole("alert")).toHaveTextContent("positive");
  expect(length).toHaveAttribute("aria-invalid", "true");
  expect(inspectorButton("Apply")).toBeDisabled();
  expect(exportButton()).toBeDisabled();
  set("2");
  fireEvent.click(inspectorButton("Cancel"));
  expect(length).toHaveValue(2.5);
  expect(exportButton()).toBeEnabled();
  set("2");
  set("2.5");
  expect(inspectorButton("Apply")).toBeDisabled();
  expect(load).toHaveBeenCalledTimes(1);
  vi.mocked(load)
    .mockRejectedValueOnce(Error("Cannot generate"))
    .mockResolvedValueOnce(data);
  for (const message of [/Cannot generate/, /mismatched design/]) {
    set("2");
    fireEvent.click(inspectorButton("Apply"));
    expect(exportButton()).toBeDisabled();
    await screen.findByText(message);
    expect(length).toHaveValue(2.5);
    expect(exportButton()).toBeEnabled();
  }
  expect(screen.queryByText("Unsaved")).toBeNull();
  fireEvent.click(viewButton("Stitches"));
  expect(screen.getByText(/Stitches is read-only/)).toBeVisible();
  expect(screen.queryByLabelText("Stitch type")).toBeNull();
});

it("patches only changed shared fields on mixed layer selection", async () => {
  const data = layered();
  const objects = data.replay.source!.design.layers[0]!.objects;
  const first = objects[0]!;
  first.parameters.stitch_length_mm = 2;
  objects.push({
    ...first,
    id: "other",
    name: "Other",
    parameters: {
      stitch_type: "TRIPLE_RUNNING",
      stitch_length_mm: 3,
      repeat_count: 5,
    },
  });
  await openLayers(data);
  fireEvent.click(inspectorButton("Select Other"));
  fireEvent.click(inspectorButton("Select Outline"), { shiftKey: true });
  tab("Properties");
  expect(screen.getByLabelText("Stitch type")).toHaveDisplayValue("Mixed");
  const length = screen.getByLabelText("Stitch length (mm)");
  expect(length).toHaveAttribute("placeholder", "Mixed");
  fireEvent.change(length, { target: { value: "1.5" } });
  vi.mocked(load).mockResolvedValueOnce(null);
  fireEvent.click(inspectorButton("Apply"));
  await waitFor(() => expect(load).toHaveBeenCalledTimes(2));
  expect(vi.mocked(load).mock.calls[1]![2]).toEqual({
    source: data.replay.source,
    revision: data.replay.revision,
    object_ids: ["other", "sample"],
    properties: { stitch_length_mm: 1.5 },
  });
});

it("uses the selected column's same-side spacing and validates split limits", async () => {
  const data = layered();
  data.replay.source!.design.layers[0]!.objects[0]!.parameters = {
    stitch_type: "SATIN",
    spacing_mm: 0.4,
    maximum_stitch_length_mm: 5,
    pull_compensation_mm: 0,
  };
  await openLayers(data);
  fireEvent.click(button("Select Outline"));
  tab("Properties");
  expect(screen.getByLabelText("Same-side spacing (mm)")).toHaveValue(0.8);
  fireEvent.change(screen.getByLabelText("Split long stitches"), {
    target: { value: "on" },
  });
  const limit = screen.getByLabelText("Maximum split piece (mm)");
  fireEvent.change(limit, { target: { value: "6" } });
  expect(button("Apply")).toBeDisabled();
  fireEvent.change(limit, { target: { value: "2" } });
  vi.mocked(load).mockResolvedValueOnce(null);
  fireEvent.click(button("Apply"));
  await waitFor(() => expect(load).toHaveBeenCalledTimes(2));
  expect(vi.mocked(load).mock.calls[1]![2]).toMatchObject({
    properties: { split: { maximum_piece_length_mm: 2 } },
  });
});

it("selects the inserted fill by ID and validates its angle and length", async () => {
  const data = layered();
  data.replay.design!.paths[0]!.target!.can_fill = true;
  const next = layered(data.replay.revision + 1);
  const objects = next.replay.source!.design.layers[0]!.objects;
  objects.unshift({
    ...objects[0]!,
    id: "region",
    name: "New fill",
    parameters: {
      stitch_type: "TATAMI_FILL",
      row_spacing_mm: 1,
      stitch_length_mm: 4,
      angle_deg: 0,
      pull_compensation_mm: 0,
    },
  });
  await openLayers(data);
  fireEvent.click(button("Select Outline"));
  tab("Properties");
  vi.mocked(load).mockResolvedValueOnce(next);
  fireEvent.click(button("Create Tatami copy"));
  await screen.findByText("New fill");
  expect(screen.getByText(/Plan .* → .* sewn/)).toBeVisible();
  expect(vi.mocked(load).mock.calls[1]![2]).toMatchObject({
    object_ids: ["sample"],
    create_tatami: true,
    properties: {},
  });
  fireEvent.change(screen.getByLabelText("Angle (°)"), {
    target: { value: "360" },
  });
  fireEvent.change(screen.getByLabelText("Stitch length (mm)"), {
    target: { value: "4.1" },
  });
  expect(screen.getAllByRole("alert")).toHaveLength(2);
  expect(button("Apply")).toBeDisabled();
  tab("Layers");
  expect(button("Select New fill")).toHaveAttribute("aria-pressed", "true");
  expect(button("Export DST")).toBeEnabled();
});

async function drawingCanvas() {
  mockSurface();
  vi.mocked(load)
    .mockReset()
    .mockResolvedValueOnce({
      input: "blank",
      snapshot: new ArrayBuffer(0),
      replay: blankReplay(),
    });
  render(<Viewer />);
  const canvas = await screen.findByLabelText(
    "Untitled stitch and outline preview",
  );
  canvas.setPointerCapture = vi.fn();
  canvas.hasPointerCapture = () => false;
  const tap = (x: number, y: number) => {
    const event = { ...down, clientX: x, clientY: y };
    fireEvent.pointerDown(canvas, event);
    fireEvent.pointerUp(canvas, event);
  };
  return { canvas, tap };
}

it("digitizes ordered manual targets with snapping, intentional returns, corrections and cancellation", async () => {
  const { canvas, tap } = await drawingCanvas();
  const choose = (value: string) =>
    fireEvent.change(screen.getByLabelText("Digitize"), { target: { value } });
  choose("Manual Stitch");
  fireEvent.click(screen.getByText("Snap"));
  const key = (key: string) => fireEvent.keyDown(document.body, { key });
  tap(401, 200);
  tap(401, 200);
  expect(screen.getByRole("alert")).toHaveTextContent(/Consecutive/);
  key("Escape");
  expect(screen.queryByText("Unsaved")).toBeNull();
  expect(screen.getByLabelText("Undo")).toBeDisabled();
  tap(401, 200);
  tap(426, 201);
  tap(426, 174);
  tap(426, 201);
  key("Backspace");
  expect(screen.getByText("2 movements")).toBeVisible();
  fireEvent.pointerMove(canvas, { ...down, clientX: 426, clientY: 201 });
  expect(screen.getByText("Next 5.000 mm")).toBeVisible();
  tap(426, 201);
  expect(screen.getByText("3 movements")).toBeVisible();
  expect(load).toHaveBeenCalledOnce();
  vi.mocked(load).mockRejectedValueOnce(Error("Rejected path"));
  key("Enter");
  await screen.findByText(/Edit rolled back/);
  expect(vi.mocked(load).mock.calls[1]![2]).toMatchObject({
    target: { layer_id: "layer-1", thread_id: "A" },
    path: {
      positions: [
        { x: 0, y: 0 },
        { x: 5, y: 0 },
        { x: 5, y: 5 },
        { x: 5, y: 0 },
      ],
    },
  });
  expect(screen.getByLabelText("Undo")).toBeDisabled();
  key("Escape");
  expect(screen.queryByText("Unsaved")).toBeNull();
});

it("keeps Satin rails and rungs local until Apply, then posts one real column", async () => {
  const { canvas, tap } = await drawingCanvas();
  fireEvent.change(screen.getByLabelText("Digitize"), {
    target: { value: "Satin Column" },
  });
  for (const [y, button] of [
    [200, "Next rail"],
    [180, "Finish rails"],
  ] as const) {
    tap(350, y);
    tap(450, y);
    fireEvent.click(screen.getByText(button));
  }
  const drag = (x: number, y: number, a: number, b: number) => {
    fireEvent.pointerDown(canvas, { ...down, clientX: x, clientY: y });
    const e = { ...down, clientX: a, clientY: b };
    fireEvent.pointerMove(canvas, e);
    fireEvent.pointerUp(canvas, e);
  };
  drag(390, 200, 390, 180);
  expect(screen.getByText("Direction rungs (1)")).toBeVisible();
  drag(390, 180, 395, 180);
  fireEvent.click(screen.getByText("Delete rung"));
  expect(screen.getByText("Direction rungs (0)")).toBeVisible();
  drag(410, 200, 410, 180);
  fireEvent.click(screen.getByText("Edit rails"));
  drag(350, 200, 345, 205);
  expect(load).toHaveBeenCalledOnce();
  vi.mocked(load).mockReturnValueOnce(new Promise(() => {}));
  fireEvent.click(screen.getByText("Apply column"));
  await waitFor(() => expect(load).toHaveBeenCalledTimes(2));
  const change = vi.mocked(load).mock.calls[1]![2];
  expect(change).toMatchObject({
    path: {
      kind: "satin_column",
      left_rail: { segments: [{ kind: "line" }] },
      right_rail: { segments: [{ kind: "line" }] },
      guides: [{ kind: "line" }],
    },
  });
  fireEvent.keyDown(document.body, { key: "Escape" });
  expect(vi.mocked(load).mock.calls[1]![1].aborted).toBe(true);
  expect(screen.queryByText("Unsaved")).toBeNull();
});

it("edits individual manual targets by index without losing duplicate nonadjacent positions", async () => {
  const data = editable();
  data.replay.source!.design.layers = [
    {
      id: "one",
      visible: true,
      locked: false,
      objects: [
        {
          id: "sample",
          name: "Return",
          visible: true,
          locked: false,
          thread_id: "A",
          parameters: {
            stitch_type: "MANUAL",
            path: {
              positions: [
                { x: 0, y: 0 },
                { x: 3, y: 0 },
                { x: 3, y: 4 },
                { x: 3, y: 0 },
              ],
            },
          },
        },
      ],
    },
  ];
  vi.mocked(load).mockReset().mockResolvedValueOnce(data);
  mockSurface();
  render(<Viewer />);
  await screen.findByLabelText("Sample stitch preview");
  expect(screen.queryByLabelText("Digitize")).toBeNull();
  fireEvent.click(button("Both"));
  tab("Layers");
  fireEvent.click(screen.getByLabelText("Select Return"));
  fireEvent.change(screen.getByLabelText("Digitize"), {
    target: { value: "Edit manual points" },
  });
  const pick = (value: string) =>
    fireEvent.change(screen.getByLabelText("Point order"), {
      target: { value },
    });
  const number = (value: string) =>
    fireEvent.change(screen.getByLabelText("X (mm)"), { target: { value } });
  pick("0:1");
  fireEvent.click(screen.getByText("Insert after"));
  number("1.375");
  fireEvent.click(screen.getByText("Insert point"));
  expect(screen.getByText("4 movements")).toBeVisible();
  fireEvent.click(screen.getByText("Delete point"));
  pick("0:3");
  number("2.25");
  fireEvent.click(screen.getByText("Move point"));
  expect(load).toHaveBeenCalledOnce();
  vi.mocked(load).mockReturnValueOnce(new Promise(() => {}));
  fireEvent.click(screen.getByText("Apply points"));
  await waitFor(() => expect(load).toHaveBeenCalledTimes(2));
  expect(vi.mocked(load).mock.calls[1]![2]).toMatchObject({
    target: "sample",
    path: {
      positions: [
        { x: 0, y: 0 },
        { x: 3, y: 0 },
        { x: 3, y: 4 },
        { x: 2.25, y: 0 },
      ],
    },
  });
});

it("keeps guides out of editing and snaps a single line with Alt bypass at fractional DPI", async () => {
  const { canvas } = await drawingCanvas();
  fireEvent.click(screen.getByLabelText("Rulers"));
  expect(canvas).toHaveAttribute("width", String(Math.round(800.25 * 1.25)));
  const ruler = screen.getByLabelText(/Left ruler/);
  Object.assign(ruler, {
    setPointerCapture: vi.fn(),
    hasPointerCapture: () => false,
  });
  const event = { ...down, clientX: 500.125, clientY: 200.15 };
  for (const cancel of [true, false]) {
    fireEvent.pointerDown(ruler, down);
    fireEvent.pointerMove(ruler, event);
    if (cancel) fireEvent.keyDown(document.body, { key: "Escape" });
    fireEvent.pointerUp(ruler, event);
    expect(document.querySelectorAll(".guide")).toHaveLength(cancel ? 0 : 1);
  }
  fireEvent.click(screen.getByText("Precision"));
  const spacing = screen.getByLabelText("Grid spacing (mm)");
  fireEvent.change(spacing, { target: { value: "-2" } });
  expect(spacing).toHaveAttribute("aria-invalid", "true");
  fireEvent.keyDown(spacing, { key: "Escape" });
  expect(spacing).toHaveValue(5);
  fireEvent.click(screen.getByLabelText("Grid", { selector: "input" }));
  fireEvent.click(screen.getByLabelText("Lock guide 1"));
  expect(screen.getByLabelText("Delete guide 1")).toBeDisabled();
  fireEvent.click(screen.getByText("Precision"));
  expect(screen.getByText("Snap")).toHaveAttribute("aria-pressed", "false");
  fireEvent.click(screen.getByText("Snap"));
  fireEvent.change(screen.getByLabelText("Shapes"), {
    target: { value: "Line" },
  });
  expect(screen.getByLabelText("Undo")).toBeDisabled();
  expect(screen.queryByText("Unsaved")).toBeNull();
  const start = { ...event, clientX: 400.125 };
  const near = { ...event, clientX: 497.625 };
  fireEvent.pointerDown(canvas, start);
  fireEvent.pointerMove(canvas, near);
  expect(screen.getByText(/Guide 1 .*X 20.000/)).toBeVisible();
  fireEvent.keyDown(document.body, { key: "Alt" });
  expect(document.querySelector(".snap-marker")).toBeNull();
  fireEvent.keyUp(screen.getByLabelText("Shapes"), { key: "Alt" });
  expect(document.querySelector(".snap-marker")).toBeVisible();
  fireEvent.keyDown(canvas, {
    key: "Alt",
    ctrlKey: true,
    altKey: true,
    modifierAltGraph: true,
  });
  expect(document.querySelector(".snap-marker")).toBeVisible();
  expect(load).toHaveBeenCalledOnce();
  vi.mocked(load).mockReturnValueOnce(new Promise(() => {}));
  fireEvent.pointerUp(canvas, near);
  await waitFor(() => expect(load).toHaveBeenCalledTimes(2));
  expect(vi.mocked(load).mock.calls[1]![2]).toMatchObject({
    target: { stitch_length_mm: 2.5 },
    path: { segments: [{ start: { x: 0, y: 0 }, end: { x: 20, y: 0 } }] },
  });
});

it("keeps the active drawing thread separate from selection, highlight and shared edits", async () => {
  const { tap } = await drawingCanvas();
  tab("Threads");
  fireEvent.click(screen.getByRole("button", { name: /Gold/ }));
  fireEvent.click(screen.getByText("Set active for Pen & Shapes"));
  expect(screen.getByLabelText("Pen thread")).toHaveValue("1");
  expect(screen.getByText("Delete unused")).toBeDisabled();
  fireEvent.click(screen.getByText("New thread"));
  expect(button("Export DST")).toBeDisabled();
  fireEvent.keyDown(screen.getByLabelText("HEX"), { key: "Escape" });
  expect(screen.queryByText("Unsaved")).toBeNull();
  expect(load).toHaveBeenCalledTimes(1);
  tab("Inspector");
  fireEvent.change(screen.getByLabelText("Shapes"), {
    target: { value: "Rectangle" },
  });
  expect(screen.getByLabelText("Shape thread")).toHaveValue("1");
  vi.mocked(load)
    .mockRejectedValueOnce(Error("Shape rejected"))
    .mockRejectedValueOnce(Error("Path rejected"));
  fireEvent.click(screen.getByText("Create shape"));
  await screen.findByText(/Shape rejected/);
  fireEvent.click(button("Pen"));
  tap(140, 120);
  tap(220, 120);
  fireEvent.click(screen.getByText("Finish open"));
  await screen.findByText(/Path rejected/);
  for (const call of vi.mocked(load).mock.calls.slice(1)) {
    expect(call[2]).toMatchObject({ target: { thread_id: "B" } });
  }
});

it("blocks export during a shared edit and rolls back failed assignments", async () => {
  await openLayers();
  fireEvent.click(screen.getByLabelText("Select Outline"));
  tab("Threads");
  const exportButton = button("Export DST");
  fireEvent.click(screen.getByText("Edit everywhere (1)"));
  expect(exportButton).toBeDisabled();
  fireEvent.change(screen.getByLabelText("HEX"), {
    target: { value: "#112233" },
  });
  fireEvent.click(screen.getByText("Cancel"));
  expect(exportButton).toBeEnabled();
  expect(load).toHaveBeenCalledTimes(1);
  fireEvent.click(document.querySelectorAll(".thread-list button")[1]!);
  vi.mocked(load).mockRejectedValueOnce(Error("Invalid sequence"));
  fireEvent.click(screen.getByText("Assign to selection (1)"));
  expect(exportButton).toBeDisabled();
  await screen.findByText(/Invalid sequence/);
  expect(exportButton).toBeEnabled();
  expect(screen.queryByText("Unsaved")).toBeNull();
  expect(vi.mocked(load).mock.calls[1]![2]).toMatchObject({
    thread_action: "assign",
    active_id: "A",
    thread_id: "B",
    object_ids: ["sample"],
  });
  expect(screen.getByText("Assign to selection (1)")).toBeEnabled();
});

it("keeps shape previews local at zoom and cancels capture loss, Escape and pending regeneration", async () => {
  const { canvas, tap } = await drawingCanvas();
  fireEvent.click(button("Design outlines"));
  fireEvent.change(screen.getByLabelText("Shapes"), {
    target: { value: "Rectangle" },
  });
  tap(120, 120);
  expect(screen.getByRole("alert")).toHaveTextContent("positive dimensions");
  fireEvent.click(button("Dismiss error"));
  fireEvent.click(button("Zoom in"));
  const start = { ...down, clientX: 540, clientY: 305 };
  const end = { ...down, clientX: 260, clientY: 95 };
  for (const action of ["loss", "Escape", "release"]) {
    fireEvent.pointerDown(canvas, start);
    fireEvent.pointerMove(canvas, end);
    expect(screen.getByText(/40 × 30 mm · Esc cancels/)).toBeVisible();
    expect(screen.getByLabelText("Min X (mm)")).toHaveValue(-20.017857);
    expect(load).toHaveBeenCalledTimes(1);
    if (action === "loss")
      fireEvent.lostPointerCapture(canvas, { pointerId: 1 });
    if (action === "Escape")
      fireEvent.keyDown(document.body, { key: "Escape" });
    if (action === "release")
      vi.mocked(load).mockReturnValueOnce(new Promise(() => {}));
    fireEvent.pointerUp(canvas, end);
    if (action === "release") {
      await waitFor(() => expect(load).toHaveBeenCalledTimes(2));
      const [, signal, edit] = vi.mocked(load).mock.calls[1]!;
      expect(edit).toMatchObject({
        revision: 0,
        target: { layer_id: "layer-1", thread_id: "A", stitch_length_mm: 2.5 },
      });
      if (
        !edit ||
        !("path" in edit) ||
        typeof edit.path !== "object" ||
        !("segments" in edit.path)
      )
        throw Error("Expected rectangle");
      expect(edit.path.closed).toBe(true);
      expect(edit.path.segments).toHaveLength(4);
      expect(edit.path.segments[0]!.start.x).toBeLessThan(0);
      fireEvent.keyDown(document.body, { key: "Escape" });
      expect(signal.aborted).toBe(true);
    }
    expect(document.querySelector(".path-overlay")).toBeNull();
    expect(screen.getByLabelText("Min X (mm)")).toHaveValue(0);
    expect(screen.queryByText("Unsaved")).toBeNull();
  }
});

it("validates the star preset and restores the previous export on failed shape regeneration", async () => {
  const data = editable();
  data.replay.source!.design.layers = [
    { id: "locked", visible: true, locked: true, objects: [] },
    { id: "hidden", visible: false, locked: false, objects: [] },
    { id: "available", visible: true, locked: false, objects: [] },
  ];
  mockSurface();
  vi.mocked(load)
    .mockReset()
    .mockResolvedValueOnce(data)
    .mockRejectedValueOnce(Error("Invalid star"));
  render(<Viewer />);
  await screen.findByLabelText("Sample stitch preview");
  expect(screen.queryByLabelText("Shapes")).toBeNull();
  fireEvent.click(button("Both"));
  fireEvent.change(screen.getByLabelText("Shapes"), {
    target: { value: "Star" },
  });
  fireEvent.change(screen.getByLabelText("Shape thread"), {
    target: { value: 1 },
  });
  fireEvent.change(screen.getByLabelText(/Stitch length/), {
    target: { value: 1.75 },
  });
  fireEvent.change(screen.getByLabelText("Inner ratio"), {
    target: { value: 1 },
  });
  expect(button("Create shape")).toBeDisabled();
  fireEvent.click(button("Moroccan · 8 tips"));
  fireEvent.change(screen.getByLabelText("Center X (mm)"), {
    target: { value: -17.25 },
  });
  fireEvent.click(button("Create shape"));
  expect(button("Export DST")).toBeDisabled();
  await screen.findByText(/Invalid star/);
  expect(load).toHaveBeenCalledTimes(2);
  const edit = vi.mocked(load).mock.calls[1]![2];
  expect(edit).toMatchObject({
    target: {
      layer_id: "available",
      thread_id: data.replay.threads[1]!.id,
      stitch_length_mm: 1.75,
    },
  });
  if (
    !edit ||
    !("path" in edit) ||
    typeof edit.path !== "object" ||
    !("segments" in edit.path)
  )
    throw Error("Expected star");
  expect(edit.path.segments).toHaveLength(16);
  expect(edit.path.segments[0]!.start.x).toBeCloseTo(-17.25);
  expect(document.querySelector(".path-overlay")).toBeNull();
  expect(screen.queryByText("Unsaved")).toBeNull();
  vi.mocked(invoke).mockResolvedValue(report);
  fireEvent.click(button("Export DST"));
  await screen.findByText("Check hoop");
  expect(vi.mocked(invoke).mock.calls.at(-1)?.[1]).toBe(data.snapshot);
});

it("offers no creation tool without a visible unlocked layer", async () => {
  const data = editable();
  data.replay.source!.design.layers = [
    { id: "locked", visible: true, locked: true, objects: [] },
  ];
  data.replay.design!.paths = [];
  vi.mocked(load).mockReset().mockResolvedValueOnce(data);
  mockSurface();
  render(<Viewer />);
  await screen.findByLabelText("Sample stitch preview");
  fireEvent.click(button("Both"));
  expect(screen.getByText(/All visible objects are locked/)).toBeVisible();
  expect(screen.queryByLabelText("Shapes")).toBeNull();
  const canvas = screen.getByLabelText("Sample stitch and outline preview");
  canvas.focus();
  for (const key of ["p", "v", "n"])
    expect(fireEvent.keyDown(canvas, { key })).toBe(true);
});

it("restores the original Running nodes and export after interrupted or failed drags", async () => {
  const data = editable();
  const { left, right, bottom, top } = data.replay.bounds;
  const x = (left + right) / 2,
    y = (bottom + top) / 2;
  data.replay.source!.design.layers = [
    {
      id: "one",
      visible: true,
      locked: false,
      objects: [
        {
          id: "sample",
          visible: true,
          locked: false,
          thread_id: "A",
          parameters: { stitch_type: "TRIPLE_RUNNING" },
          source_geometry: {
            kind: "polyline",
            closed: false,
            points: [
              { x, y },
              { x: x + 1, y },
            ],
          },
        },
      ],
    },
  ];
  mockSurface();
  vi.mocked(load)
    .mockReset()
    .mockResolvedValueOnce(data)
    .mockRejectedValueOnce(Error("Invalid placement"));
  render(<Viewer />);
  const canvas = await screen.findByLabelText("Sample stitch preview");
  canvas.setPointerCapture = vi.fn();
  canvas.hasPointerCapture = () => false;
  fireEvent.click(button("Both"));
  canvas.focus();
  fireEvent.keyDown(canvas, { key: "n" });
  expect(button("Edit Nodes")).toHaveAttribute("aria-pressed", "true");
  const start = { ...down, clientX: 400, clientY: 200 };
  const first = () =>
    document.querySelector(".path-overlay rect")?.getAttribute("x");
  const original = first();
  for (const action of ["loss", "Escape", "release"]) {
    fireEvent.pointerDown(canvas, start);
    fireEvent.pointerMove(canvas, moved);
    expect(first()).not.toBe(original);
    expect(load).toHaveBeenCalledTimes(1);
    if (action === "loss")
      fireEvent.lostPointerCapture(canvas, { pointerId: 1 });
    if (action === "Escape")
      fireEvent.keyDown(document.body, { key: "Escape" });
    fireEvent.pointerUp(canvas, moved);
    if (action === "release") await screen.findByText(/Invalid placement/);
    expect(first()).toBe(original);
    expect(button("Export DST")).toBeEnabled();
    expect(screen.queryByText("Unsaved")).toBeNull();
  }
  expect(load).toHaveBeenCalledTimes(2);
});

it("keeps blank work planless and correctable through invalid closure and failed generation", async () => {
  const { tap } = await drawingCanvas();
  expect(button("Export DST")).toBeDisabled();
  expect(document.querySelector(".needle")).toBeNull();
  expect(screen.queryByLabelText("Applied commands")).toBeNull();
  const pitch = screen.getByLabelText(/Stitch length/);
  expect(pitch).toHaveValue(2.5);
  fireEvent.change(pitch, { target: { value: 0 } });
  tap(200, 100);
  expect(screen.getByRole("alert")).toHaveTextContent("positive");
  fireEvent.change(pitch, { target: { value: 2.5 } });
  tap(200, 100);
  tap(300, 100);
  tap(200, 100);
  expect(screen.getByRole("alert")).toHaveTextContent(/third/);
  expect(document.querySelectorAll(".path-overlay rect")).toHaveLength(2);
  fireEvent.keyDown(pitch, { key: "Enter" });
  expect(load).toHaveBeenCalledTimes(1);
  vi.mocked(load).mockRejectedValueOnce(Error("Cannot sequence"));
  fireEvent.keyDown(document.body, { key: "Enter" });
  await screen.findByText(/Cannot sequence/);
  expect(load).toHaveBeenCalledTimes(2);
  const edit = vi.mocked(load).mock.calls[1]?.[2];
  expect(edit).toMatchObject({
    revision: 0,
    target: { thread_id: "A", layer_id: "layer-1", stitch_length_mm: 2.5 },
    path: { closed: false, segments: [{ kind: "line" }] },
  });
  if (
    !edit ||
    !("path" in edit) ||
    typeof edit.path !== "object" ||
    !("segments" in edit.path)
  )
    throw Error("Expected a path");
  const line = edit.path.segments[0]!;
  expect(line.end.x - line.start.x).toBe(20);
  expect(document.querySelectorAll(".path-overlay rect")).toHaveLength(2);
  fireEvent.keyDown(document.body, { key: "Backspace" });
  expect(document.querySelectorAll(".path-overlay rect")).toHaveLength(1);
  fireEvent.keyDown(document.body, { key: "Escape" });
  expect(document.querySelector(".path-overlay")).toBeNull();
  expect(button("Export DST")).toBeDisabled();
});

it("keeps Pen local until closure, restores lost capture and guards replacement", async () => {
  const { canvas, tap } = await drawingCanvas();
  fireEvent.click(button("Pan"));
  canvas.focus();
  fireEvent.keyDown(canvas, { key: "p" });
  expect(button("Pen")).toHaveAttribute("aria-pressed", "true");
  tap(120, 120);
  fireEvent.pointerDown(canvas, down);
  fireEvent.pointerMove(canvas, moved);
  expect(document.querySelectorAll(".path-overlay line")).toHaveLength(2);
  fireEvent.lostPointerCapture(canvas, { pointerId: 1 });
  fireEvent.pointerUp(canvas, moved);
  expect(document.querySelectorAll(".path-overlay rect")).toHaveLength(1);
  select();
  expect(screen.getByRole("dialog")).toHaveTextContent("Finish or cancel");
  fireEvent.click(within(screen.getByRole("dialog")).getByText("Cancel"));
  fireEvent.pointerDown(canvas, down);
  fireEvent.pointerMove(canvas, moved);
  fireEvent.pointerUp(canvas, moved);
  expect(load).toHaveBeenCalledTimes(1);
  vi.mocked(load).mockReturnValueOnce(new Promise(() => {}));
  tap(120, 120);
  await waitFor(() => expect(load).toHaveBeenCalledTimes(2));
  expect(vi.mocked(load).mock.calls.at(-1)?.[2]).toMatchObject({
    path: { closed: true, segments: [{ kind: "cubic" }, { kind: "cubic" }] },
  });
  fireEvent.keyDown(document.body, { key: "Escape" });
  expect(vi.mocked(load).mock.calls.at(-1)?.[1].aborted).toBe(true);
  expect(document.querySelector(".path-overlay")).toBeNull();
});

it("appends to the unlocked layer with the chosen thread and ignores shortcuts in inputs", async () => {
  const data = editable();
  data.replay.source!.design.layers = [
    { id: "skip", visible: true, locked: true, objects: [] },
    { id: "new", visible: true, locked: false, objects: [] },
  ];
  vi.mocked(load).mockReset().mockResolvedValueOnce(data);
  mockSurface();
  render(<Viewer />);
  const canvas = await screen.findByLabelText("Sample stitch preview");
  canvas.setPointerCapture = vi.fn();
  fireEvent.keyDown(document.body, { key: "p" });
  expect(screen.queryByRole("button", { name: "Pen" })).toBeNull();
  fireEvent.click(button("Both"));
  fireEvent.keyDown(cursor(), { key: "p" });
  expect(button("Pen")).toHaveAttribute("aria-pressed", "false");
  fireEvent.keyDown(document.body, { key: "p" });
  expect(button("Pen")).toHaveAttribute("aria-pressed", "false");
  canvas.focus();
  fireEvent.keyDown(canvas, { key: "p" });
  fireEvent.change(screen.getByLabelText("Pen thread"), {
    target: { value: "1" },
  });
  for (const pos of [down, moved]) {
    fireEvent.pointerDown(canvas, pos);
    fireEvent.pointerUp(canvas, pos);
  }
  expect(button("Export DST")).toBeDisabled();
  vi.mocked(load).mockRejectedValueOnce(Error("Invalid design"));
  fireEvent.keyDown(document.body, { key: "Enter" });
  await screen.findByText(/Invalid design/);
  expect(vi.mocked(load).mock.calls.at(-1)?.[2]).toMatchObject({
    target: { layer_id: "new", thread_id: data.replay.threads[1]!.id },
  });
  fireEvent.keyDown(document.body, { key: "Escape" });
  expect(button("Export DST")).toBeEnabled();
  expect(screen.queryByText("Unsaved")).toBeNull();
});

it("previews locally, cancels on Escape or capture loss and rolls back failed regeneration", async () => {
  const canvas = await openEditor();
  fireEvent.change(cursor(), { target: { value: 9 } });
  const exportButton = button("Export DST");
  vi.mocked(load).mockRejectedValueOnce(Error("No usable rows"));
  for (const action of ["Escape", "loss", "commit"]) {
    fireEvent.pointerDown(canvas, down);
    fireEvent.pointerMove(canvas, moved);
    fireEvent.pointerMove(canvas, { ...moved, clientX: 310 });
    expect(screen.getByText(/Transform preview/)).toBeVisible();
    expect(exportButton).toBeDisabled();
    expect(load).toHaveBeenCalledTimes(1);
    if (action === "Escape")
      fireEvent.keyDown(document.body, { key: "Escape" });
    if (action === "loss")
      fireEvent.lostPointerCapture(canvas, { pointerId: 1 });
    fireEvent.pointerUp(canvas, moved);
    if (action !== "commit") expect(exportButton).toBeEnabled();
  }
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Edit rolled back. No usable rows",
  );
  expect(load).toHaveBeenCalledTimes(2);
  expect(cursor()).toHaveValue(9);
  expect(screen.queryByText("Unsaved")).toBeNull();
  vi.mocked(invoke).mockResolvedValue(report);
  fireEvent.click(exportButton);
  await screen.findByText("Check hoop");
  expect(
    vi.mocked(invoke).mock.calls.find(([cmd]) => cmd === "prepare_dst")?.[1],
  ).toBe(initial.snapshot);
});

it("ignores unchanged values, commits a centered resize once and guards replacement", async () => {
  const canvas = await openEditor();
  fireEvent.pointerDown(canvas, down);
  fireEvent.pointerUp(canvas, down);
  expect(screen.getByLabelText("Height (mm)")).toBeDisabled();
  fireEvent.click(button("Apply"));
  expect(load).toHaveBeenCalledTimes(1);
  const revision = initial.replay.revision;
  const next = { ...editable(revision + 1), snapshot: new ArrayBuffer(4) };
  vi.mocked(load).mockResolvedValueOnce(next);
  fireEvent.change(screen.getByLabelText("Width (mm)"), {
    target: { value: 40 },
  });
  fireEvent.click(button("Apply"));
  await screen.findByText("Unsaved");
  expect(vi.mocked(load).mock.calls[1]?.[2]).toMatchObject({
    matrix: [2, 0, expect.any(Number), 1, -10, 0],
    object_ids: ["sample"],
    revision,
  });
  select();
  expect(screen.getByRole("dialog")).toHaveTextContent("Save changes?");
  fireEvent.click(within(screen.getByRole("dialog")).getByText("Cancel"));
  expect(load).toHaveBeenCalledTimes(2);
  vi.mocked(invoke).mockResolvedValue(report);
  fireEvent.click(button("Export DST"));
  await screen.findByText("Check hoop");
  expect(
    vi.mocked(invoke).mock.calls.find(([cmd]) => cmd === "prepare_dst")?.[1],
  ).toBe(next.snapshot);
});

it("cancels pending nudges and ignores late responses after replacement", async () => {
  const canvas = await openEditor();
  fireEvent.pointerDown(canvas, down);
  fireEvent.pointerUp(canvas, down);
  for (const action of ["escape", "replace"]) {
    let done!: (data: Loaded) => void;
    vi.mocked(load).mockReturnValueOnce(
      new Promise((resolve) => {
        done = resolve;
      }),
    );
    fireEvent.keyDown(document.body, { key: "ArrowUp", shiftKey: true });
    await waitFor(() =>
      expect(vi.mocked(load).mock.calls.at(-1)?.[2]).toHaveProperty(
        "matrix",
        [1, 0, 0, 1, 0, 1],
      ),
    );
    const signal = vi.mocked(load).mock.calls.at(-1)![1];
    expect(button("Export DST")).toBeDisabled();
    if (action === "escape")
      fireEvent.keyDown(document.body, { key: "Escape" });
    else {
      vi.mocked(load).mockResolvedValueOnce(hole);
      select();
      await screen.findByText("Hole");
    }
    expect(signal.aborted).toBe(true);
    await act(async () => done(editable(initial.replay.revision + 1)));
    expect(button("Export DST")).toBeEnabled();
    expect(screen.queryByText("Unsaved")).toBeNull();
  }
  expect(screen.getByText("Hole")).toBeVisible();
});

it("clears pointer coordinates, cancels box zoom on Escape or lost capture, and ignores tiny drags", async () => {
  const { stroke, setTransform } = mockSurface();
  const { container } = render(<Viewer />);
  const canvas = await screen.findByLabelText("Sample stitch preview");
  expect(setTransform).toHaveBeenCalledWith(
    1000 / 800.25,
    0,
    0,
    500 / 400.3,
    0,
    0,
  );
  canvas.setPointerCapture = vi.fn();
  canvas.releasePointerCapture = vi.fn();
  canvas.hasPointerCapture = () => true;
  const start = { pointerId: 1, clientX: 200, clientY: 100, button: 0 };
  const end = { ...start, clientX: 600, clientY: 300 };
  stroke.mockClear();
  fireEvent.pointerMove(canvas, end);
  expect(container.querySelector(".cursor-mm")).toHaveTextContent(
    /X -?\d+\.\d{3}/,
  );
  fireEvent.pointerLeave(canvas);
  expect(container.querySelector(".cursor-mm")).toHaveTextContent("X —");
  for (const action of ["Escape", "loss", "tiny", "finish"]) {
    fireEvent.click(button("Zoom area"));
    fireEvent.pointerDown(canvas, start);
    fireEvent.pointerMove(canvas, end);
    expect(container.querySelector(".zoom-box")).toHaveStyle({
      width: "400px",
      height: "200px",
    });
    expect(stroke).not.toHaveBeenCalled();
    if (action === "Escape")
      fireEvent.keyDown(document.body, { key: "Escape" });
    if (action === "loss")
      fireEvent.lostPointerCapture(canvas, { pointerId: 1 });
    fireEvent.pointerUp(
      canvas,
      action === "tiny" ? { ...start, clientX: 204 } : end,
    );
    expect(container.querySelector(".zoom-box")).toBeNull();
    expect(button("Zoom area")).toHaveAttribute("aria-pressed", "false");
    expect(button("Fit design")).toHaveAttribute(
      "aria-pressed",
      String(action !== "finish"),
    );
  }
  expect(screen.getByText("200%")).toBeVisible();
  expect(stroke).toHaveBeenCalled();
  expect(load).toHaveBeenCalledTimes(1);
});

it("keeps the active thread separate from highlighting through a trim and color change", async () => {
  render(<Viewer />);
  await screen.findByRole("heading", { name: "Sample" });
  fireEvent.change(cursor(), { target: { value: 8 } });
  const current = button("Highlight A (A)");
  const next = button("Highlight B (B)");
  fireEvent.click(current);
  const travel = button("Travel");
  fireEvent.click(travel);
  button("Next command").focus();
  fireEvent.keyDown(document.activeElement!, { key: "ArrowRight" });
  expect(cursor()).toHaveValue(9);
  expect(screen.getByText("TRIM")).toBeVisible();
  expect(current).toHaveAttribute("aria-current", "true");
  fireEvent.keyDown(document.activeElement!, { key: "ArrowRight" });
  expect(next).toHaveAttribute("aria-current", "true");
  expect(current).not.toHaveAttribute("aria-current");
  expect(current).toHaveAttribute("aria-pressed", "true");
  expect(travel).toHaveAttribute("aria-pressed", "true");
  expect(load).toHaveBeenCalledTimes(1);
});

it("returns focus after cancel and leaves the cursor alone while reviewing", async () => {
  vi.mocked(invoke).mockResolvedValueOnce(report);
  render(<Viewer />);
  await screen.findByRole("heading", { name: "Sample" });
  fireEvent.change(cursor(), { target: { value: 9 } });
  const trigger = button("Export DST");
  trigger.focus();
  fireEvent.click(trigger);
  await screen.findByText("Check hoop");
  button("Cancel").focus();
  fireEvent.keyDown(document.activeElement!, { key: "Home" });
  fireEvent.click(button("Cancel"));
  expect(trigger).toHaveFocus();
  expect(cursor()).toHaveValue(9);
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(vi.mocked(invoke).mock.calls.map(([cmd]) => cmd)).toEqual([
    "prepare_dst",
    "discard_dst",
  ]);
});

it("dismisses a tooltip with Escape without seeking or losing keyboard focus", async () => {
  render(<Viewer />);
  await screen.findByRole("heading", { name: "Sample" });
  const tool = button("Previous command");
  tool.focus();
  expect(tool.querySelector('[role="tooltip"]')).toHaveTextContent(
    "Previous command",
  );
  fireEvent.keyDown(tool, { key: "Escape" });
  expect(tool.closest(".viewer")).toHaveAttribute("data-hide-tips", "true");
  expect(tool).toHaveFocus();
  expect(cursor()).toHaveValue(57);
  button("Start").focus();
  expect(tool.closest(".viewer")).not.toHaveAttribute("data-hide-tips");
});

it("keeps one viewer and sends the entire snapshot across cancel and repeated export", async () => {
  vi.mocked(load).mockResolvedValueOnce(hole);
  vi.mocked(invoke).mockResolvedValueOnce(report).mockResolvedValueOnce(false);
  const view = render(<Viewer />);
  await screen.findByRole("heading", { name: "Sample" });
  fireEvent.change(cursor(), { target: { value: 22 } });
  fireEvent.click(button("Travel"));
  fireEvent.click(button("Export DST"));
  await screen.findByText("Check hoop");
  const ticket = vi.mocked(invoke).mock.calls[0]![2]!.headers as Record<
    string,
    string
  >;
  expect(invoke).toHaveBeenCalledWith("prepare_dst", initial.snapshot, {
    headers: { "x-ticket": expect.any(String), "x-trims": "three" },
  });
  fireEvent.click(button("Save DST"));
  await screen.findByText("Save canceled.");
  expect(invoke).toHaveBeenCalledWith("save_dst", {
    ticket: ticket["x-ticket"],
    sheet: false,
  });
  fireEvent.click(button("Close export"));
  expect(cursor()).toHaveValue(22);
  expect(button("Travel")).toHaveAttribute("aria-pressed", "true");
  expect(invoke).toHaveBeenCalledWith("discard_dst", {
    ticket: ticket["x-ticket"],
  });
  select();
  await screen.findByRole("heading", { name: "Hole" });
  expect(view.container.querySelectorAll("canvas")).toHaveLength(1);
  vi.mocked(invoke).mockResolvedValueOnce(report);
  fireEvent.click(button("Export DST"));
  await screen.findByText("Check hoop");
  expect(invoke).toHaveBeenLastCalledWith("prepare_dst", hole.snapshot, {
    headers: {
      "x-ticket": expect.not.stringMatching(ticket["x-ticket"]!),
      "x-trims": "three",
    },
  });
});

it("discards a delayed preflight on policy change or same-revision replacement", async () => {
  let finish!: (v: typeof report) => void;
  vi.mocked(load).mockResolvedValueOnce(hole);
  vi.mocked(invoke)
    .mockImplementationOnce(
      () =>
        new Promise((r) => {
          finish = r;
        }),
    )
    .mockResolvedValueOnce(undefined)
    .mockRejectedValueOnce("TRIM blocked");
  render(<Viewer />);
  await screen.findByRole("heading", { name: "Sample" });
  fireEvent.click(button("Export DST"));
  await waitFor(() => expect(invoke).toHaveBeenCalledTimes(1));
  fireEvent.change(screen.getByLabelText("Trim policy"), {
    target: { value: "reject" },
  });
  await screen.findByText("TRIM blocked");
  expect(screen.queryByText("Save DST")).toBeNull();
  expect(initial.replay.revision).toEqual(hole.replay.revision);
  select();
  await screen.findByRole("heading", { name: "Hole" });
  await act(async () => finish(report));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(vi.mocked(invoke).mock.calls.map(([cmd]) => cmd)).toEqual([
    "prepare_dst",
    "discard_dst",
    "prepare_dst",
    "discard_dst",
  ]);
});

const lockSwitch = () => screen.getByRole("switch", { name: "Lock stitches" });
function withProfile(
  profile: "workspace-v1" | "workspace-v2",
  revision: number,
  codes: string[] = [],
): Loaded {
  const data = editable(revision);
  return {
    ...data,
    replay: {
      ...data.replay,
      source: { ...data.replay.source!, profile },
      diagnostics: codes.map((code) => ({ code, message: "No room" })),
    },
  };
}

it("switches lock stitches as one undoable edit and reports ties that do not fit", async () => {
  mockSurface();
  vi.stubGlobal("Path2D", class {});
  const { revision } = initial.replay;
  const off = withProfile("workspace-v1", revision);
  const on = withProfile("workspace-v2", revision + 1, [
    "TIE_OMITTED",
    "TIE_OMITTED",
  ]);
  vi.mocked(load)
    .mockReset()
    .mockResolvedValueOnce(off)
    .mockResolvedValueOnce(on)
    .mockResolvedValueOnce(off);
  render(<Viewer />);
  await screen.findByLabelText("Sample stitch preview");
  expect(lockSwitch()).not.toBeChecked();
  expect(lockSwitch()).toBeDisabled();
  fireEvent.click(button("Both"));
  expect(lockSwitch()).toBeEnabled();
  fireEvent.click(lockSwitch());
  await waitFor(() => expect(lockSwitch()).toBeChecked());
  expect(vi.mocked(load).mock.calls[1]![2]).toEqual({
    source: off.replay.source,
    revision,
    profile: "workspace-v2",
  });
  expect(screen.getByText(/2 ties do not fit and were left out/)).toBeVisible();
  expect(screen.getAllByText("TIE_OMITTED · No room")).toHaveLength(2);
  expect(screen.getByText("Unsaved")).toBeVisible();
  fireEvent.click(button("Undo Turn on lock stitches"));
  await waitFor(() => expect(lockSwitch()).not.toBeChecked());
  expect(vi.mocked(load).mock.calls[2]![3]).toEqual(off.replay.source);
  expect(screen.queryByText("Unsaved")).toBeNull();
  expect(screen.queryByText(/left out/)).toBeNull();
  expect(button("Redo Turn on lock stitches")).toBeEnabled();
});

it("starts blank designs with lock stitches and rolls back an edit that loses them", async () => {
  await drawingCanvas();
  expect(lockSwitch()).toBeChecked();
  const source = blankReplay().source!;
  vi.mocked(load).mockResolvedValueOnce({
    input: "blank",
    snapshot: new ArrayBuffer(0),
    replay: emptyReplay({
      profile: "workspace-v1",
      design: { ...source.design, revision: 1 } as never,
    }),
  });
  tab("Layers");
  fireEvent.click(screen.getByText("New layer"));
  await screen.findByText(/Edit rolled back.*lock stitch setting/);
  tab("Inspector");
  expect(lockSwitch()).toBeChecked();
  expect(screen.getByLabelText("Undo")).toBeDisabled();
});

it("offers no lock stitch switch for imports without regeneration settings", async () => {
  render(<Viewer />);
  await screen.findByRole("heading", { name: "Sample" });
  expect(screen.queryByRole("switch")).toBeNull();
});

it("warns when opening regenerated the stitches, until dismissed or saved", async () => {
  vi.spyOn(crypto, "randomUUID").mockReturnValue(
    "00000000-0000-4000-8000-000000000000",
  );
  const view = plans.hole.view as Preview;
  const { design_id: id, revision } = view;
  const replay = indexPlan({
    ...view,
    saved_stitches: 1234,
    edit_source: {
      profile: "workspace-v1",
      design: { id, revision, layers: [] },
    },
  });
  const file: Loaded = {
    input: { id: "file", recover: false },
    filename: "Old.stitchos",
    snapshot: new ArrayBuffer(2),
    replay,
  };
  const text = /1,234 saved, \d+ now.*unchanged until you save/;
  render(<Viewer />);
  await screen.findByRole("heading", { name: "Sample" });
  expect(screen.queryByText(text)).toBeNull();
  vi.mocked(load).mockResolvedValueOnce(file);
  fireEvent.click(button("Open Project"));
  expect(await screen.findByText(text)).toBeVisible();
  expect(screen.queryByText("Unsaved")).toBeNull();
  expect(invoke).not.toHaveBeenCalledWith(
    "write_project",
    expect.anything(),
    expect.anything(),
  );
  fireEvent.click(button("Dismiss warning"));
  expect(screen.queryByText(text)).toBeNull();

  vi.mocked(load).mockResolvedValueOnce({ ...file });
  fireEvent.click(button("Open Project"));
  expect(await screen.findByText(text)).toBeVisible();
  vi.mocked(invoke).mockResolvedValue("Old.stitchos");
  fireEvent.click(button("Save"));
  await waitFor(() => expect(screen.queryByText(text)).toBeNull());
});

it("keeps the original stitches of a recovered copy until an edit", async () => {
  mockSurface();
  vi.stubGlobal("Path2D", class {});
  const base = layered();
  base.replay.savedStitches = 1234;
  vi.mocked(load)
    .mockReset()
    .mockResolvedValueOnce({
      ...base,
      input: { id: "copy", recover: true },
    });
  const writes = () =>
    vi.mocked(invoke).mock.calls.filter(([cmd]) => cmd === "write_project");
  render(<Viewer initial={{ id: "copy", recover: true }} />);
  expect(
    await screen.findByText(/1,?234 saved.*unchanged until you edit or save/),
  ).toBeVisible();
  expect(screen.getByText("Unsaved")).toBeVisible();
  // Longer than the autosave delay.
  await act(() => new Promise((resolve) => setTimeout(resolve, 1400)));
  expect(writes()).toEqual([]);

  const next = layered(base.replay.revision + 1);
  vi.mocked(load).mockResolvedValueOnce(next);
  tab("Layers");
  fireEvent.click(viewButton("Both"));
  fireEvent.click(screen.getByText("New layer"));
  await screen.findByLabelText("Undo Create layer");
  await waitFor(() => expect(writes()).toHaveLength(1), { timeout: 2500 });
  expect(writes()[0]).toEqual([
    "write_project",
    next.snapshot,
    { headers: { "x-document": "copy", "x-mode": "auto" } },
  ]);
});
