import "@testing-library/jest-dom/vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PropertiesPanel, selectionCount } from "../PropertiesPanel";
import {
  indexPlan,
  sourceAt,
  type Preview,
  type StitchSettings,
  type UnderlayLayer,
} from "../replay";
import plans from "./plans.json";

const fixture = plans.underlay;
const view = fixture.view as unknown as Preview;
const edge = { kind: "EDGE_RUN", stitch_length_mm: 3, inset_mm: 0.4 } as const;
const zigzag = {
  kind: "ZIGZAG",
  stitch_length_mm: 2.5,
  spacing_mm: 2,
  inset_mm: 0.5,
} as const;
const fill = { ...zigzag, kind: "TATAMI", spacing_mm: 3 } as const;
const none = { kind: "NONE" } as const;
afterEach(cleanup);

function open(...stacks: UnderlayLayer[][]) {
  return openAs("SATIN", stacks);
}
function openAs(
  family: "SATIN" | "TATAMI_FILL",
  stacks: UnderlayLayer[][],
  code = "UNDERLAY_SKIPPED",
) {
  const replay = indexPlan(view);
  const objects = stacks.map((layers, i) => ({
    id: i ? "other" : "satin",
    name: i ? "Other" : "Band",
    thread_id: "B",
    visible: true,
    locked: false,
    parameters: {
      stitch_type: family,
      pull_compensation_mm: 0,
      underlay: { layers },
      ...(family === "SATIN"
        ? { spacing_mm: 0.25, maximum_stitch_length_mm: 7 }
        : { row_spacing_mm: 1, stitch_length_mm: 4, angle_deg: 0 }),
    } as StitchSettings,
  }));
  const commit = vi.fn();
  const r = {
    ...replay,
    source: {
      profile: "workspace-v2" as const,
      design: {
        id: view.design_id,
        revision: view.revision,
        layers: [
          { id: "one", visible: true, locked: false, objects: [...objects] },
        ],
      },
    },
    diagnostics: [
      {
        code,
        message: "Edge run underlay left out.",
        source_object_id: "other",
      },
    ],
  };
  render(
    <PropertiesPanel
      r={r}
      ids={objects.map((o) => o.id)}
      stitchesOnly={false}
      busy={false}
      setDirty={() => {}}
      commit={commit}
    />,
  );
  return commit;
}
const choose = (value: string) =>
  fireEvent.change(screen.getByLabelText("Underlay"), { target: { value } });
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const apply = () =>
  fireEvent.click(screen.getByRole("button", { name: "Apply" }));

it("counts and labels underlay before its top stitches", () => {
  const r = indexPlan(view);
  expect(r.underlay).toBe(fixture.underlay);
  expect(r.underlay).toBeGreaterThan(0);
  expect(r.ties).toBe(fixture.ties);
  expect(r.sewn).toBeCloseTo(fixture.sewn, 9);
  const roles = view.provenance!.map((b) => b.role);
  const i = roles.indexOf("UNDERLAY");
  expect(roles.slice(i - 1, i + 2)).toEqual(["TIE_IN", "UNDERLAY", "SOURCE"]);
  const block = view.provenance![i]!;
  expect(sourceAt(r, block.start + 1)?.role).toBe("UNDERLAY");
  expect(sourceAt(r, block.stop + 1)?.role).toBe("SOURCE");
  expect(selectionCount(r, ["satin"], ["UNDERLAY"])).toBe(r.underlay);
  expect(selectionCount(r, ["satin"])).toBeGreaterThan(r.underlay!);
});

it("rejects underlay that does not lead into its own top stitches", () => {
  const change = (edit: (p: NonNullable<Preview["provenance"]>) => void) => {
    const provenance = structuredClone(view.provenance!);
    edit(provenance);
    return () => indexPlan({ ...view, provenance });
  };
  const i = view.provenance!.findIndex((b) => b.role === "UNDERLAY");
  expect(change(() => {})).not.toThrow();
  expect(change((p) => (p[i + 1]!.role = "JUMP"))).toThrow(/Invalid plan/);
  expect(change((p) => (p[i + 1]!.source.object_id = "run"))).toThrow();
  expect(change((p) => (p.at(-1)!.role = "UNDERLAY"))).toThrow();
});

it("offers five choices and applies the shown starting values", () => {
  const commit = open([none]);
  const select = screen.getByLabelText("Underlay");
  expect(select).toHaveValue("NONE");
  expect(
    within(select)
      .getAllByRole("option")
      .map((o) => o.textContent),
  ).toEqual(["None", "Center run", "Edge run", "Zigzag", "Edge run + Zigzag"]);
  expect(screen.queryByText(/Not tested on fabric/)).toBeNull();
  choose("EDGE_RUN+ZIGZAG");
  expect(screen.getAllByText(/Not tested on fabric/)).toHaveLength(2);
  expect(screen.getByLabelText("Edge run stitch length (mm)")).toHaveValue(2.5);
  expect(screen.queryByLabelText("Edge run spacing (mm)")).toBeNull();
  expect(screen.getByLabelText("Zigzag spacing (mm)")).toHaveValue(2);
  type("Zigzag inset (mm)", "0.7");
  apply();
  expect(commit).toHaveBeenCalledExactlyOnceWith({
    object_ids: ["satin"],
    properties: {
      underlay: [
        { kind: "EDGE_RUN", stitch_length_mm: 2.5, inset_mm: 0.5 },
        { ...zigzag, inset_mm: 0.7 },
      ],
    },
  });
});

it("sends only edited values, blocks invalid ones and can return to None", () => {
  const commit = open([edge]);
  expect(screen.getByLabelText("Edge run inset (mm)")).toHaveValue(0.4);
  for (const bad of ["0", "-1", ""]) {
    type("Edge run inset (mm)", bad);
    expect(screen.getByRole("alert")).toBeVisible();
    apply();
  }
  expect(commit).not.toHaveBeenCalled();
  type("Edge run inset (mm)", "0.4");
  expect(screen.getByRole("button", { name: "Apply" })).toBeDisabled();
  type("Edge run inset (mm)", "0.6");
  apply();
  // Adding a layer keeps the settings of the one that stays.
  choose("EDGE_RUN+ZIGZAG");
  expect(screen.getByLabelText("Edge run stitch length (mm)")).toHaveValue(3);
  apply();
  type("Edge run stitch length (mm)", "x");
  choose("NONE");
  expect(screen.queryByRole("alert")).toBeNull();
  apply();
  expect(commit.mock.calls.map(([c]) => c.properties)).toEqual([
    { underlay: [{ kind: "EDGE_RUN", inset_mm: 0.6 }] },
    { underlay: [{ kind: "EDGE_RUN" }, zigzag] },
    { underlay: [{ kind: "NONE" }] },
  ]);
});

it("keeps mixed values and shows skipped layers of the selection", () => {
  const commit = open([edge], [{ ...edge, inset_mm: 0.9 }]);
  expect(screen.getByRole("status")).toHaveTextContent("left out");
  expect(screen.getByLabelText("Edge run inset (mm)")).toHaveAttribute(
    "placeholder",
    "Mixed",
  );
  type("Edge run stitch length (mm)", "2");
  apply();
  expect(commit.mock.calls[0]![0].properties).toEqual({
    underlay: [{ kind: "EDGE_RUN", stitch_length_mm: 2 }],
  });
});

it("shows an unlisted layer order without offering to edit it", () => {
  open([zigzag, edge]);
  expect(screen.getByLabelText("Underlay")).toHaveDisplayValue("Custom layers");
  expect(screen.queryByText(/Not tested on fabric/)).toBeNull();
});

it("accepts travel between the underlay runs of a fill only", () => {
  const { view: data, underlay, sewn, ties } = plans.fill_underlay;
  const filled = data as unknown as Preview;
  const r = indexPlan(filled);
  expect([r.underlay, r.ties]).toEqual([underlay, ties]);
  expect(r.sewn).toBeCloseTo(sewn, 9);
  const roles = filled.provenance!.map((b) => b.role);
  const last = roles.lastIndexOf("UNDERLAY");
  expect(roles.indexOf("SOURCE")).toBe(last + 2);
  expect(roles.slice(0, last)).toContain("JUMP");
  expect(selectionCount(r, ["fill"], ["UNDERLAY"])).toBe(underlay);
  const change = (edit: (p: NonNullable<Preview["provenance"]>) => void) => {
    const provenance = structuredClone(filled.provenance!);
    edit(provenance);
    return () => indexPlan({ ...filled, provenance });
  };
  expect(change((p) => (p[last + 1]!.role = "STOP"))).toThrow(/Invalid plan/);
  expect(change((p) => (p[last]!.source.object_id = "other"))).toThrow();
  // Without a region the run belongs to a Satin column, which never travels.
  expect(change((p) => (p[last]!.source.region_id = null))).toThrow();
});

it("offers four choices on Tatami with their own starting values", () => {
  const commit = openAs("TATAMI_FILL", [[none]]);
  const select = screen.getByLabelText("Underlay");
  expect(select).toHaveValue("NONE");
  expect(
    within(select)
      .getAllByRole("option")
      .map((o) => o.textContent),
  ).toEqual(["None", "Edge run", "Fill", "Edge run + Fill"]);
  choose("EDGE_RUN+TATAMI");
  expect(screen.getAllByText(/Not tested on fabric/)).toHaveLength(2);
  expect(screen.queryByLabelText("Edge run row spacing (mm)")).toBeNull();
  expect(screen.getByLabelText("Fill row spacing (mm)")).toHaveValue(3);
  // The layer fields stay apart from those of the top rows.
  expect(screen.getByLabelText("Row spacing (mm)")).toHaveValue(1);
  type("Fill inset (mm)", "0.8");
  apply();
  expect(commit).toHaveBeenCalledExactlyOnceWith({
    object_ids: ["satin"],
    properties: {
      underlay: [
        { kind: "EDGE_RUN", stitch_length_mm: 3, inset_mm: 0.5 },
        { kind: "TATAMI", stitch_length_mm: 3, spacing_mm: 3, inset_mm: 0.8 },
      ],
    },
  });
});

it("edits each Tatami layer value and blocks invalid ones", () => {
  const commit = openAs("TATAMI_FILL", [[fill]], "UNDERLAY_PARTIAL");
  for (const [label, bad] of [
    ["Fill stitch length (mm)", "4.1"],
    ["Fill stitch length (mm)", "0"],
    ["Fill row spacing (mm)", "-1"],
    ["Fill inset (mm)", ""],
  ] as const) {
    type(label, bad);
    expect(screen.getByRole("alert")).toBeVisible();
    apply();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  }
  expect(commit).not.toHaveBeenCalled();
  for (const [label, key, value] of [
    ["Fill stitch length (mm)", "stitch_length_mm", 4],
    ["Fill row spacing (mm)", "spacing_mm", 2],
    ["Fill inset (mm)", "inset_mm", 0.7],
  ] as const) {
    type(label, String(value));
    apply();
    expect(commit.mock.lastCall![0].properties).toEqual({
      underlay: [{ kind: "TATAMI", [key]: value }],
    });
  }
});

it("names parts of a fill that a layer leaves out", () => {
  openAs("TATAMI_FILL", [[fill], [fill]], "UNDERLAY_PARTIAL");
  expect(screen.getByRole("status")).toHaveTextContent("left out");
});

it("keeps Satin layers on a fill visible as custom", () => {
  openAs("TATAMI_FILL", [[zigzag]]);
  expect(screen.getByLabelText("Underlay")).toHaveDisplayValue("Custom layers");
});
