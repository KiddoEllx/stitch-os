import "@testing-library/jest-dom/vitest";
import { invoke } from "@tauri-apps/api/core";
import {
  cleanup,
  render,
  screen,
  fireEvent,
  waitFor,
  act,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Viewer } from "../Viewer";
import { load, type Loaded } from "../load";
import { indexPlan, type Preview } from "../replay";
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
  vi.resetAllMocks();
  vi.unstubAllGlobals();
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
  fireEvent.click(button("Cancel"));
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
  expect(button("End")).toBeDisabled();
  fireEvent.change(cursor(), { target: { value: 20 } });
  fireEvent.keyDown(cursor(), { key: "ArrowRight" });
  expect(cursor()).toHaveValue(20);
  fireEvent.keyDown(document.body, { key: "ArrowRight", shiftKey: true });
  expect(cursor()).toHaveValue(23);
  fireEvent.click(button("Previous command"));
  for (const label of [
    "Travel",
    "Points",
    "Events",
    "Grid",
    "Light surface",
    "Inspector",
  ])
    fireEvent.click(button(label));
  expect(cursor()).toHaveValue(22);
  fireEvent.keyDown(document.body, { key: "Home" });
  expect(button("Start")).toBeDisabled();
  fireEvent.click(button("Play"));
  expect(button("Pause")).toBeEnabled();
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
