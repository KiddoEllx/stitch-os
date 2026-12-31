import { expect, it } from "vitest";
import { actionName, matchesSource, record } from "../history";
import { blankReplay } from "../replay";

function source(revision: number) {
  const s = blankReplay().source!;
  s.design.revision = revision;
  return s;
}

it("shares unchanged branches, compares the whole source and drops only superseded states", () => {
  const start = record(source(0), "Blank");
  const added = record(source(1), "Create layer", start);
  const third = record(source(2), "Draw Pen path", added);
  const next = source(2);
  next.design.layers[0]!.name = "Renamed";
  const branch = record(next, "Rename layer", { ...third, cursor: 1 });
  expect(branch.entries.slice(0, 2)).toEqual(added.entries);
  expect(branch.entries[1]!.source.design.layers).toBe(
    start.entries[0]!.source.design.layers,
  );
  expect(branch.entries[2]!.source.design.layers[0]!.objects).toBe(
    start.entries[0]!.source.design.layers[0]!.objects,
  );
  expect(branch.entries[2]!.name).toBe("Rename layer");
  expect(third.entries[2]!.name).toBe("Draw Pen path");
  expect(matchesSource(next, source(2))).toBe(false);
  expect(matchesSource(next, structuredClone(next))).toBe(true);
  expect(branch.entries[0]!.baseline).toBe(true);
  expect(branch.entries[2]!.baseline).toBe(false);
});

it("evicts by count and byte cost without turning the oldest retained state into a baseline", () => {
  let history = record(source(0), "Blank");
  for (let i = 1; i <= 60; i++) history = record(source(i), "Edit", history);
  expect(history.cursor).toBe(50);
  expect(history.entries[0]!.source.design.revision).toBe(10);
  expect(history.entries.some((e) => e.baseline)).toBe(false);
  const branch = record(source(11), "New branch", { ...history, cursor: 0 });
  expect(branch.entries).toHaveLength(2);
  expect(branch.entries[0]!.baseline).toBe(false);
  for (let i = 0; i < 4; i++) {
    const large = source(i);
    large.design.layers[0]!.name = "x".repeat(9 * 1024 * 1024);
    history = record(large, "Large", history);
  }
  expect(history.entries.length).toBe(3);
  expect(history.cursor).toBe(2);
});

it("names grouped changes by the single document transaction", () => {
  expect(actionName({ action: "move", object_ids: ["a", "b"] })).toBe(
    "Move objects",
  );
  expect(
    actionName({
      thread_action: "assign",
      active_id: "A",
      object_ids: ["a", "b"],
    }),
  ).toBe("Assign thread");
  expect(
    actionName({ object_ids: ["a", "b"], properties: { angle_deg: 90 } }),
  ).toBe("Edit stitch properties");
  expect(
    actionName({ object_ids: ["a"], properties: {}, create_tatami: true }),
  ).toBe("Create Tatami copy");
  expect(actionName({ profile: "workspace-v2" })).toBe("Turn on lock stitches");
  expect(actionName({ profile: "workspace-v1" })).toBe(
    "Turn off lock stitches",
  );
});
