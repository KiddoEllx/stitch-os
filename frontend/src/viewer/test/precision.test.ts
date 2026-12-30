import { expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import {
  boxPoints,
  defaults,
  gridPixels,
  nearest,
  objectTargets,
  ticks,
  type Guide,
  type Snap,
} from "../precision";
import { screen, world } from "../draw";
import { dragValues, defaults as shape } from "../shapes";
import { useSelection } from "../useSelection";
import { usePaths } from "../usePaths";
import { blankReplay, type Layer } from "../replay";
import { apply, type Matrix } from "../selection";
const settings = { ...defaults, enabled: true, grid: false };
const guide: Guide = { id: 1, axis: "x", value: 10 };
const zero = { x: 0, y: 0 };

it("preserves Pen click semantics and anchor grab offsets while excluding the edited path", () => {
  const r = blankReplay();
  r.source!.design.layers[0]!.objects.push({
    id: "one",
    thread_id: "A",
    visible: true,
    locked: false,
    parameters: { stitch_type: "RUNNING" },
    source_geometry: {
      kind: "polyline",
      closed: false,
      points: [zero, { x: 9.6, y: 0 }],
    },
  });
  const editor = {
    draft: null,
    commit: vi.fn(),
    preview: vi.fn(),
    error: vi.fn(),
  };
  const { result } = renderHook(() => usePaths(r, editor, vi.fn(), vi.fn()));
  const objects = objectTargets(r.source!.design.layers, []);
  const snap: Snap = (p, opts) =>
    nearest(p, 10, settings, [guide], objects, opts)?.result ?? p;
  act(() => {
    const down = { x: 10.5, y: 2 };
    result.current.begin(down, 10, snap).update(down, false, true, snap);
  });
  expect(editor.preview.mock.lastCall![0].nodes).toEqual([
    { p: { x: 10, y: 2 }, smooth: false },
  ]);
  act(() => result.current.switchTool("Edit Nodes", "one"));
  act(() => {
    const drag = result.current.begin({ x: 9.7, y: 0 }, 10, snap);
    drag.update({ x: 9.4, y: 0 }, false, true, snap);
  });
  expect(editor.commit.mock.lastCall![0].path.segments[0].end.x).toBeCloseTo(
    9.3,
  );
  act(() =>
    result.current
      .begin({ x: 9.7, y: 0 }, 10, snap)
      .update({ x: 10.4, y: 0 }, false, true, snap),
  );
  expect(editor.commit.mock.lastCall![0].path.segments[0].end).toEqual({
    x: 10,
    y: 0,
  });
});

it("translates the whole selection with one correction at the closest group reference", () => {
  const offsets = boxPoints({ left: 0, right: 8, top: 2, bottom: 0 }).map(
    (p) => ({ x: p.x - 1, y: p.y - 1 }),
  );
  const match = nearest({ x: 2.7, y: 2 }, 10, settings, [guide], [], {
    offsets,
  });
  expect(match?.result).toEqual({ x: 3, y: 2 });
  expect(match?.match.point.x).toBe(10);
});

it("uses CSS pixels and positive Y up at fractional viewport sizes and negative origins", () => {
  function check(x: number, scale: number, g = guide) {
    const p = { x, y: -1 };
    return nearest(p, scale, settings, [g], [])?.result ?? p;
  }
  expect(check(9.5, 10)).toEqual({ x: 10, y: -1 });
  expect(check(9.3, 10).x).toBe(9.3);
  expect(check(9.5, 20).x).toBe(9.5);
  expect(check(9.5, 10, { ...guide, hidden: true }).x).toBe(9.5);
  expect(check(-10.5, 10, { ...guide, value: -10, locked: true }).x).toBe(-10);
  for (const scale of [0.01, 10, 20, 127]) {
    const c = { x: -1.7, y: -0.3, scale };
    for (const axis of ["x", "y"] as const) {
      const marks = ticks(axis, c, 800.25, 400.3);
      expect(marks.length).toBeLessThan(66);
      for (const tick of marks) {
        if (tick.label === null) continue;
        const p = world({ x: tick.pixel, y: tick.pixel }, c, 800.25, 400.3);
        expect(p[axis]).toBeCloseTo(Number(tick.label), 9);
      }
      const origin = screen(zero, c, 800.25, 400.3);
      expect(marks.find((t) => t.label === "0")?.pixel).toBeCloseTo(
        origin[axis],
      );
    }
  }
});
it("resolves an exact grid point on the winning guide at fractional DPI", () => {
  const p = { x: 19.5, y: -0.0000030517578125 };
  const g = { ...guide, value: 20 };
  const result = nearest(p, 10, { ...settings, grid: true }, [g], []);
  expect(result?.match).toEqual({
    label: "Guide 1 + Grid",
    point: { x: 20, y: 0 },
  });
  expect(nearest(p, 10, settings, [g], [])?.result).toEqual({ ...p, x: 20 });
});

it("thins rendered grid multiples without rounding the snap interval", () => {
  expect(gridPixels(0.25, 2)).toBe(10);
  expect(gridPixels(Number.MIN_VALUE, 0.1)).toBeGreaterThanOrEqual(10);
  expect(nearest({ x: -0.77, y: 0.26 }, 2, defaults, [], [])).toBeUndefined();
  expect(
    nearest(
      { x: -0.77, y: 0.26 },
      2,
      { ...settings, grid: true, spacing: 0.25 },
      [],
      [],
    )?.result,
  ).toEqual({ x: -0.75, y: 0.25 });
});

it("caches visible anchors and exact locked curve bounds, excludes moving IDs and breaks ties deterministically", () => {
  const obj = {
    id: "b",
    visible: true,
    locked: true,
    thread_id: "A",
    parameters: { stitch_type: "RUNNING" },
    source_geometry: {
      kind: "vector_path" as const,
      closed: false,
      segments: [
        {
          kind: "quadratic" as const,
          start: { x: 10, y: 0 },
          end: { x: 14, y: 0 },
          control: { x: 12, y: 8 },
        },
      ],
    },
  };
  const layer: Layer = {
    id: "a",
    visible: true,
    locked: true,
    objects: [
      obj,
      { ...obj, id: "a" },
      { ...obj, id: "hidden", visible: false },
    ],
  };
  const objects = objectTargets([layer, { ...layer, visible: false }], []);
  expect(objects.map((o) => o.id)).toEqual(["b", "a"]);
  const p = { x: 9.5, y: 0 };
  const all = { ...settings, grid: true };
  expect(
    nearest(p, 10, all, [{ ...guide, id: 2 }, guide], objects)?.match.label,
  ).toMatch(/Guide 1/);
  expect(
    nearest(p, 10, all, [{ ...guide, value: 10.05 }], objects)?.match.label,
  ).toBe("Anchor · a");
  expect(
    nearest(p, 10, all, [], objects, { exclude: new Set(["a", "b"]) })?.match
      .label,
  ).toBe("Grid");
  expect(
    nearest({ x: 12, y: 2.1 }, 10, settings, [], objects)?.match.label,
  ).toBe("Center · a");
  expect(
    nearest({ x: 11, y: 4.2 }, 10, settings, [], objects)?.match.point,
  ).toEqual({ x: 11, y: 4 });
  expect(
    nearest(
      { x: 12, y: 2.1 },
      10,
      { ...settings, centers: false },
      [],
      objects,
    ),
  ).toBeUndefined();
});

it("keeps constrained lines, squares and proportional resize on their rays", () => {
  const snap: Snap = (p, opts) =>
    nearest(p, 10, settings, [guide], [], opts)?.result ?? p;
  expect(
    dragValues("Line", shape, zero, { x: 9.6, y: 0.1 }, true, snap),
  ).toMatchObject({ endX: 10, endY: 0 });
  expect(
    dragValues("Rectangle", shape, zero, { x: 9.7, y: -9 }, true, snap),
  ).toMatchObject({ width: 10, height: 10, y: -10 });
  const r = blankReplay();
  r.design = {
    bounds: { left: 0, bottom: 0, right: 6, top: 3 },
    paths: [
      {
        thread: 0,
        d: "M0 0L6 3",
        target: {
          object_id: "one",
          filled: false,
          bounds: { min_x: 0, min_y: 0, max_x: 6, max_y: 3 },
        },
      },
    ],
  };
  const commit = vi.fn();
  const { result } = renderHook(() =>
    useSelection(r, { draft: null, preview: vi.fn(), commit }, vi.fn()),
  );
  act(() => result.current.activate(true, ["one"]));
  const drag = result.current.begin({ x: 6.2, y: 3.1 }, 10, false);
  act(() => {
    drag.update({ x: 9.8, y: 4.9 }, true, false, snap);
    drag.update({ x: 9.8, y: 4.9 }, true, true, snap);
  });
  expect(commit).toHaveBeenCalledOnce();
  const m: Matrix = commit.mock.calls[0]![0].matrix;
  expect(apply(m, { x: 6, y: 3 })).toEqual({ x: 10, y: 5 });
  expect(apply(m, zero)).toEqual(zero);
});
