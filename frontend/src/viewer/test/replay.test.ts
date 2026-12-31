import { expect, it } from "vitest";
import {
  blankReplay,
  emptyReplay,
  indexPlan,
  advance,
  sourceAt,
  togglePlay,
  stepStitch,
  type Preview,
  type Replay,
} from "../replay";
import { draw, screen, world, fit, zoom, zoomArea, increment } from "../draw";
import { indexOutlines, visibleBounds } from "../outlines";
import plans from "./plans.json";

const hole = indexPlan(plans.hole.view as Preview);
const mixed = indexPlan(plans.mixed.view as Preview);
it("accepts both workspace profiles and rejects any other", () => {
  const view = plans.hole.view as Preview;
  const blank = blankReplay().source!;
  expect(blank.profile).toBe("workspace-v2");
  const design = {
    ...blank.design,
    id: view.design_id,
    revision: view.revision,
  };
  for (const profile of ["workspace-v1", "workspace-v2"] as const) {
    expect(
      indexPlan({ ...view, edit_source: { profile, design } }).source?.profile,
    ).toBe(profile);
    expect(emptyReplay({ ...blank, profile } as never).source?.profile).toBe(
      profile,
    );
  }
  const profile = "workspace-v3" as never;
  expect(() =>
    indexPlan({ ...view, edit_source: { profile, design } }),
  ).toThrow(/Invalid plan/);
  expect(() => emptyReplay({ ...blank, profile } as never)).toThrow(
    /Invalid plan/,
  );
});

it("keeps independent source paths, curves, manual positions and color IDs in order", () => {
  const a = { x: 0, y: 0 },
    b = { x: 4, y: 3 },
    c = { x: 2, y: 1 };
  const ids = new Map([
    ["A", 0],
    ["B", 1],
  ]);
  const result = indexOutlines(
    [
      {
        thread_id: "B",
        path: {
          kind: "vector_path",
          closed: true,
          segments: [
            { kind: "line", start: a, end: b },
            { kind: "quadratic", start: b, control: a, end: c },
            { kind: "cubic", start: c, control1: b, control2: c, end: a },
          ],
        },
      },
      { thread_id: "A", path: { positions: [c, a] } },
    ],
    ids,
  );
  expect(result?.paths).toEqual([
    { thread: 1, d: "M0 0L4 3Q0 0 2 1C4 3 2 1 0 0Z" },
    { thread: 0, d: "M2 1L0 0" },
  ]);
  expect(mixed.design?.paths.map((p) => p.thread)).toEqual([0, 1, 1, 0]);
  expect(hole.design?.paths).toHaveLength(2);
  expect(hole.design?.paths.every((p) => p.d.endsWith("Z"))).toBe(true);
  expect(indexOutlines([], ids)).toBeNull();
  expect(() =>
    indexOutlines([{ thread_id: "C", path: { positions: [a] } }], ids),
  ).toThrow();
  expect(() =>
    indexOutlines(
      [{ thread_id: "A", path: { positions: [{ x: Infinity, y: 2 }] } }],
      ids,
    ),
  ).toThrow();
});

it("fits each layer or their union and round trips off-center rectangle zoom", () => {
  const plan = { left: -4, right: 8, bottom: -2, top: 5 };
  const design = { left: 1, right: 10, bottom: -6, top: 4 };
  expect(visibleBounds(plan, design, "Design outlines")).toBe(design);
  expect(visibleBounds(plan, design, "Stitches")).toBe(plan);
  expect(visibleBounds(plan, design, "Both")).toEqual({
    left: -4,
    right: 10,
    bottom: -6,
    top: 5,
  });
  const cam = { x: 12, y: 4, scale: 10 };
  const a = { x: 100, y: 60 },
    b = { x: 300, y: 160 };
  expect(zoomArea(a, { x: 107, y: 200 }, cam, 800, 400, 10)).toBeNull();
  const next = zoomArea(b, a, cam, 800, 400, 10)!;
  expect(next).toEqual({ x: -8, y: 13, scale: 40 });
  for (const p of [a, b, { x: -23.5, y: 10.625 }]) {
    expect(world(screen(p, next, 801, 599), next, 801, 599)).toEqual(p);
  }
});
for (const [name, fixture] of Object.entries(plans)) {
  it("matches Python at every cursor for " + name, () => {
    const r = indexPlan(fixture.view as Preview);
    expect(r.ties).toBe(fixture.ties);
    expect(r.sewn).toBeCloseTo(fixture.sewn, 9);
    expect(r.travel).toBeCloseTo(fixture.travel, 9);
    expect(r.n + 1).toBe(fixture.checkpoints.length);
    for (let k = r.n; k >= 0; k--) {
      expect([
        r.x[k],
        r.y[k],
        r.threads[r.thread[k]!]!.id,
        !!r.attached[k],
        r.stitches[k],
        r.moves[k],
      ]).toEqual(fixture.checkpoints[k]);
    }
  });
}

it("preserves identical RGB A / B / A, Triple Running returns, split Satin and ties", () => {
  const r = mixed;
  expect(r.colors[0]).toEqual(r.colors[1]);
  expect([r.thread[0], r.thread[10], r.thread[46]]).toEqual([0, 1, 0]);
  expect([...r.x.slice(2, 6)]).toEqual([-2, 0, -2, 0]);
  expect(r.x[9]).toBe(r.x[10]);
  expect(r.y[9]).toBe(r.y[10]);
  expect(sourceAt(r, 1)?.role).toBe("TIE_IN");
  expect(sourceAt(r, 7)?.role).toBe("TIE_OFF");
  expect(sourceAt(r, 13)?.source.object_id).toBe("satin");
  expect(r.y[13]).toBeCloseTo(8 / 3);
  expect(r.y[14]).toBeCloseTo(16 / 3);
  expect(r.ties).toBe(12);
  expect(r.bounds.left).toBe(-2);
});
it("consumes STOP once even across a large frame and restarts from END", () => {
  expect(advance(mixed, 0, 500)).toEqual({ k: 6, playing: false });
  expect(togglePlay(mixed, 6, false)).toEqual({ k: 6, playing: true });
  expect(advance(mixed, 6, 1)).toEqual({ k: 7, playing: true });
  expect(advance(mixed, 7, 500)).toEqual({ k: 57, playing: false });
  expect(togglePlay(mixed, 57, false)).toEqual({ k: 0, playing: true });
  expect(stepStitch(hole, 20, 1)).toBe(23);
  expect(stepStitch(hole, 23, -1)).toBe(20);
  expect(stepStitch(hole, 22, -1)).toBe(20);
  expect(stepStitch(hole, 64, -1)).toBe(63);
});
it("rejects malformed, empty, stale and invalid command streams", () => {
  const input = plans.hole.view as Preview;
  const bad = (values: object) =>
    expect(() =>
      indexPlan({
        ...input,
        provenance: undefined,
        plan: { ...input.plan, ...values },
      }),
    ).toThrow();
  for (const cmd of [
    { kind: "OTHER" },
    { kind: "TRIM" },
    { kind: "STOP", target: {} },
    { kind: "END" },
    { kind: "JUMP", target: { x: NaN, y: 0 } },
    { kind: "STITCH", target: { x: 0, y: 0.5 } },
    { kind: "COLOR_CHANGE", thread_id: "?" },
  ]) {
    bad({ commands: [cmd, ...input.plan.commands] });
  }
  bad({ commands: [{ kind: "END" }] });
  bad({ commands: input.plan.commands.slice(0, -1) });
  bad({ source_revision: 0 });
  bad({ initial_thread_id: "?" });
  bad({ finalized: false });
  bad({ initial_position: { x: Infinity, y: 0 } });
  expect(indexPlan({ ...input, provenance: undefined }).ties).toBeUndefined();
});
it("fits degenerate spans, inverts Y exactly once and keeps the zoom anchor", () => {
  for (const [right, top] of [
    [-2, 0],
    [0, 0],
    [-2, 6],
    [7, 9],
  ] as const) {
    const c = fit({ left: -2, right, top, bottom: 0 }, 580, 440);
    expect(Number.isFinite(c.scale)).toBe(true);
    expect(increment(c.scale) * c.scale).toBeGreaterThanOrEqual(44);
    const a = { x: 131, y: 175 };
    const p = world(a, c, 580, 440);
    expect(p.y).toBeGreaterThan(c.y);
    const z = zoom(c, p, 2, c.scale);
    const back = screen(p, z, 580, 440);
    expect(back.x).toBeCloseTo(a.x, 5);
    expect(back.y).toBeCloseTo(a.y, 5);
  }
});

// Capture the very same path calls submitted to Canvas 2D, in CSS pixels.
function capture(
  r: Replay,
  from: number,
  to: number,
  travel = false,
  highlight: number | null = null,
  width = 400,
) {
  const lines: {
    coords: number[];
    dash: boolean;
    alpha: number;
    color: string;
  }[] = [];
  let point: number[] = [],
    dash = false;
  const ctx = {
    strokeStyle: "",
    globalAlpha: 1,
    beginPath() {
      point = [];
    },
    stroke() {},
    moveTo(x: number, y: number) {
      point = [x, y];
    },
    lineTo(x: number, y: number) {
      if (!point.length) throw Error("line without start");
      lines.push({
        coords: [...point, x, y],
        dash,
        alpha: this.globalAlpha,
        color: this.strokeStyle,
      });
      point = [x, y];
    },
    setLineDash(d: number[]) {
      dash = !!d.length;
    },
  };
  draw(
    ctx as unknown as CanvasRenderingContext2D,
    r,
    from,
    to,
    { x: 10, y: 5, scale: 20 },
    width,
    200,
    { travel, events: false, points: false, highlight },
  );
  return lines;
}
it("draws the solid reference and every uncut row transition separately", () => {
  const r = indexPlan(plans.solid.view as Preview);
  expect([r.n, r.jumps, r.trims, r.sewn, r.travel]).toEqual([60, 9, 0, 200, 9]);
  const lines = capture(r, 0, r.n, true);
  expect(lines.filter((l) => l.dash)).toHaveLength(9);
  expect(lines.filter((l) => !l.dash)).toHaveLength(50);
  expect(lines.find((l) => l.dash)?.color).toBe("#ff983c");
});
it("applies the six protected-hole checkpoints and leaves all four crossings unsewn", () => {
  const r = hole;
  expect([r.n, r.jumps, r.trims, r.sewn, r.travel]).toEqual([
    64, 13, 4, 184, 25,
  ]);
  for (const [k, kind, x, y, n] of [
    [0, "START", 0, 0.5, 0],
    [20, "STITCH", 12, 3.5, 17],
    [21, "TRIM", 12, 3.5, 17],
    [22, "JUMP", 8, 3.5, 17],
    [23, "STITCH", 4, 3.5, 18],
    [64, "END", 0, 9.5, 46],
  ] as const) {
    expect([r.kind[k], r.x[k], r.y[k], r.stitches[k]]).toEqual([kind, x, y, n]);
  }
  for (const [i, k] of [22, 29, 36, 43].entries()) {
    expect(r.kind.slice(k - 1, k + 2)).toEqual(["TRIM", "JUMP", "STITCH"]);
    const y = 130 - 20 * i;
    const [x0, x1, x2] = i % 2 ? [160, 240, 320] : [240, 160, 80];
    expect(capture(r, k - 2, k)).toEqual([]);
    expect(capture(r, k - 2, k, true)).toMatchObject([
      { coords: [x0, y, x1, y], dash: true, color: "#a984ff" },
    ]);
    expect(capture(r, k, k + 1)).toMatchObject([
      { coords: [x1, y, x2, y], dash: false },
    ]);
  }
  for (const width of [400, 600]) {
    for (const k of [64, 22, 23, 21, 22, 64]) {
      const hidden = capture(r, 0, k, false, null, width);
      expect(hidden).toHaveLength(r.stitches[k]!);
      expect(
        capture(r, 0, k, true, null, width).filter((l) => !l.dash),
      ).toEqual(hidden);
      for (const {
        coords: [x, y, u, v],
      } of hidden) {
        expect(y).toBe(v);
        if (y! > 60 && y! < 140)
          expect(
            Math.max(x!, u!) <= width / 2 - 40 ||
              Math.min(x!, u!) >= width / 2 + 40,
          ).toBe(true);
      }
    }
  }
});
it("dims only the requested IDs and maintains overlap order through controls", () => {
  const lines = capture(mixed, 0, mixed.n, false, 0);
  expect(lines).toHaveLength(50);
  expect(lines.map((l) => l.alpha)).toEqual(
    mixed.penetrations.map((k) => (mixed.thread[k] === 0 ? 1 : 0.15)),
  );
  expect(lines.slice(2, 5).map((l) => l.coords)).toEqual([
    [-40, 200, 0, 200],
    [0, 200, -40, 200],
    [-40, 200, 0, 200],
  ]);
});
