import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ThreadsPanel } from "../ThreadsPanel";
import { blankReplay, indexPlan, type Preview, type Replay } from "../replay";
import plans from "./plans.json";

afterEach(cleanup);

function panel(r: Replay, ids: string[] = [], readOnly = false) {
  const commit = vi.fn();
  render(
    <ThreadsPanel
      r={r}
      ids={ids}
      busy={false}
      readOnly={readOnly}
      active={0}
      setActive={vi.fn()}
      setDirty={vi.fn()}
      commit={commit}
    />,
  );
  return commit;
}
const input = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (text: string) => fireEvent.click(screen.getByText(text));

it("keeps one RGB value across HEX, picker and numeric input, rejecting invalid channels", () => {
  const commit = panel(blankReplay());
  click("New thread");
  input("Thread name", "Azul");
  input("Manufacturer (optional)", "Test");
  input("Catalog number (optional)", "007");
  input("HEX", "#FFF");
  expect(screen.getByText("Create thread")).toBeDisabled();
  input("HEX", "#00BBcC");
  expect(screen.getByLabelText("Green")).toHaveValue(187);
  expect(screen.getByLabelText("Color")).toHaveValue("#00bbcc");
  input("Red", "256");
  expect(screen.getByText("Create thread")).toBeDisabled();
  input("Red", "1.5");
  expect(screen.getByRole("alert")).toHaveTextContent("whole RGB");
  input("Red", "17");
  expect(screen.getByLabelText("HEX")).toHaveValue("#11BBCC");
  input("Color", "#0123ff");
  expect(screen.getByLabelText("HEX")).toHaveValue("#0123FF");
  expect(commit).not.toHaveBeenCalled();
  click("Create thread");
  expect(commit.mock.calls[0]![0]).toMatchObject({
    thread_action: "create",
    active_id: "A",
    details: {
      name: "Azul",
      color: { red: 1, green: 35, blue: 255 },
      manufacturer: "Test",
      catalog_number: "007",
    },
  });
});

it("counts hidden references, protects parent locks and offers a fork for editable uses", () => {
  const r = blankReplay();
  const layers = r.source!.design.layers;
  const a = {
    id: "a",
    thread_id: "A",
    visible: true,
    locked: false,
    parameters: { stitch_type: "RUNNING" },
  };
  layers[0]!.objects = [a, { ...a, id: "b", thread_id: "B", visible: false }];
  layers.push({
    id: "second",
    locked: true,
    visible: true,
    objects: [{ ...a, id: "locked" }],
  });
  const commit = panel(r, ["a", "locked"]);
  expect(screen.getByText("Assign to selection (2)")).toBeDisabled();
  expect(screen.queryByText(/Edit everywhere/)).toBeNull();
  input("Search threads", "gold");
  expect(screen.getByText(/1 hidden/)).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: /Gold/ }));
  expect(screen.getByText("Delete unused")).toBeDisabled();
  input("Search threads", "#50e2cb");
  fireEvent.click(screen.getByRole("button", { name: /Turquoise/ }));
  click("New for editable uses (1)");
  click("Create and assign");
  expect(commit.mock.calls[0]![0]).toMatchObject({
    thread_action: "fork",
    thread_id: "A",
  });
});

it("lists repeated plan blocks in read-only review independently of palette search", () => {
  const r = indexPlan(plans.mixed.view as Preview);
  panel(r, [], true);
  input("Search threads", "missing");
  expect(screen.getByText("No matching threads.")).toBeVisible();
  expect(
    screen.getAllByRole("listitem").map((item) => item.textContent),
  ).toEqual(["A", "B", "A"]);
  expect(screen.queryByText("New thread")).toBeNull();
  expect(screen.queryByText(/Assign to selection/)).toBeNull();
});
