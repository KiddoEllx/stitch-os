import { indexOutlines, type Outline, type RunningPath } from "./outlines";

export interface Point {
  x: number;
  y: number;
}
export interface Bounds {
  left: number;
  right: number;
  top: number;
  bottom: number;
}
export interface Thread {
  id: string;
  name: string;
  manufacturer?: string | null;
  catalog_number?: string | null;
  color: { red: number; green: number; blue: number };
}
export function threadHex({ red, green, blue }: Thread["color"]) {
  return (
    "#" +
    [red, green, blue]
      .map((v) => v.toString(16).padStart(2, "0"))
      .join("")
      .toUpperCase()
  );
}
type Command =
  | { kind: "STITCH" | "JUMP"; target: Point }
  | { kind: "COLOR_CHANGE"; thread_id: string }
  | { kind: "TRIM" | "STOP" | "END" };
interface SourceRange {
  start: number;
  stop: number;
  role: string;
  source: {
    object_id: string;
    region_id?: number | null;
    row_id?: number;
    interval_id?: number;
  };
}
export type UnderlayKind =
  "NONE" | "CENTER_RUN" | "EDGE_RUN" | "ZIGZAG" | "TATAMI";
export interface UnderlayLayer {
  kind: UnderlayKind;
  stitch_length_mm?: number | null;
  spacing_mm?: number | null;
  inset_mm?: number;
}
export interface StitchSettings {
  stitch_type: string;
  path?: { positions: Point[] };
  stitch_length_mm?: number;
  repeat_count?: number;
  spacing_mm?: number;
  maximum_stitch_length_mm?: number;
  split?: { maximum_piece_length_mm: number } | null;
  row_spacing_mm?: number;
  angle_deg?: number;
  stagger?: { offset_fraction: number; cycle_rows: number } | null;
  pull_compensation_mm?: number;
  underlay?: { layers: UnderlayLayer[] };
}
export type Rung = { kind: "line"; start: Point; end: Point };
export type Column = {
  kind: "satin_column";
  left_rail: RunningPath;
  right_rail: RunningPath;
  guides: Rung[];
};
export interface Layer {
  id: string;
  name?: string;
  visible: boolean;
  locked: boolean;
  objects: {
    id: string;
    name?: string;
    thread_id: string;
    visible: boolean;
    locked: boolean;
    parameters: StitchSettings;
    source_geometry?:
      | RunningPath
      | Column
      | { kind: "polygon"; exterior: RunningPath; holes: RunningPath[] };
  }[];
}
// v1 sews without ties. v2 adds them and is the default for new blank designs.
const profiles = ["workspace-v1", "workspace-v2"] as const;
export type Profile = (typeof profiles)[number];

export interface Preview {
  // Stitch count in an opened file whose plan had to be regenerated.
  saved_stitches?: number;
  review_layers?: Layer[];
  edit_source?: {
    profile: Profile;
    design: { id: string; revision: number; layers: Layer[] };
  };
  name: string;
  design_id: string;
  revision: number;
  palette: { threads: Thread[] };
  plan: {
    schema_version: number;
    id: string;
    source_design_id: string;
    source_revision: number;
    initial_position: Point;
    initial_thread_id: string;
    finalized: boolean;
    commands: Command[];
  };
  diagnostics: {
    code: string;
    message: string;
    source_object_id?: string | null;
  }[];
  provenance?: SourceRange[];
  outlines?: Outline[];
}

function requireValid(valid: unknown): asserts valid {
  if (!valid)
    throw new Error(
      "Invalid plan. Check the revision, palette, commands and final END.",
    );
}

function checkPoint(point: Point) {
  requireValid(
    point &&
      Number.isFinite(point.x) &&
      Number.isFinite(point.y) &&
      Math.max(Math.abs(point.x), Math.abs(point.y)) <= 1e9,
  );
}

// All prefix arrays include k=0. The target at k-1 is the start for movement k.
export function indexPlan(input: Preview) {
  const {
    plan,
    palette: { threads },
    revision,
    name,
    design_id,
    provenance,
    diagnostics,
  } = input;
  const n = plan.commands.length;
  requireValid(
    plan.finalized === true &&
      plan.schema_version === 1 &&
      plan.source_design_id === design_id &&
      Number.isSafeInteger(revision) &&
      plan.source_revision === revision &&
      n > 0 &&
      n <= 150000 &&
      plan.commands[n - 1]?.kind === "END" &&
      threads.length <= 1024,
  );
  const ids = new Map(threads.map((t, i) => [t.id, i]));
  if (input.edit_source)
    requireValid(
      profiles.includes(input.edit_source.profile) &&
        input.edit_source.design.id === design_id &&
        input.edit_source.design.revision === revision,
    );
  requireValid(ids.size === threads.length);
  let active = ids.get(plan.initial_thread_id);
  requireValid(active !== undefined);
  const colors = threads.map(({ color: { red, green, blue } }) => {
    requireValid(
      [red, green, blue].every(
        (v) => Number.isInteger(v) && v >= 0 && v <= 255,
      ),
    );
    return "rgb(" + [red, green, blue].join(",") + ")";
  });
  const x = new Float64Array(n + 1),
    y = new Float64Array(n + 1),
    attached = new Uint8Array(n + 1),
    thread = new Uint16Array(n + 1),
    stitches = new Uint32Array(n + 1),
    moves = new Uint32Array(n + 1);
  const kind: (Command["kind"] | "START")[] = ["START"];
  const threadOrder = [active];
  const stops: number[] = [],
    penetrations: number[] = [];
  let p = plan.initial_position;
  checkPoint(p);
  x[0] = p.x;
  y[0] = p.y;
  thread[0] = active;
  const bounds = { left: p.x, right: p.x, top: p.y, bottom: p.y };
  let sewn = 0,
    travel = 0,
    trims = 0,
    changes = 0,
    jumps = 0;
  // Attachment is a logical plan state only.
  let connected = false;
  for (let k = 1; k <= n; k++) {
    const c = plan.commands[k - 1]!;
    kind.push(c.kind);
    requireValid(
      Object.keys(c).length ===
        (["TRIM", "END", "STOP"].includes(c.kind) ? 1 : 2),
    );
    switch (c.kind) {
      case "STITCH":
      case "JUMP": {
        checkPoint(c.target);
        const d = Math.hypot(c.target.x - p.x, c.target.y - p.y);
        requireValid(d > 0);
        p = c.target;
        bounds.left = Math.min(bounds.left, p.x);
        bounds.right = Math.max(bounds.right, p.x);
        bounds.bottom = Math.min(bounds.bottom, p.y);
        bounds.top = Math.max(bounds.top, p.y);
        if (c.kind === "STITCH") {
          connected = true;
          sewn += d;
          penetrations.push(k);
        } else {
          travel += d;
          jumps++;
        }
        break;
      }
      case "TRIM":
        requireValid(connected);
        connected = false;
        trims++;
        break;
      case "COLOR_CHANGE": {
        const next = ids.get(c.thread_id);
        requireValid(next !== undefined && next !== active);
        active = next;
        threadOrder.push(active);
        connected = false;
        changes++;
        break;
      }
      case "STOP":
        stops.push(k);
        break;
      case "END":
        requireValid(k === n);
        break;
      default:
        requireValid(false);
    }
    x[k] = p.x;
    y[k] = p.y;
    attached[k] = Number(connected);
    thread[k] = active;
    stitches[k] = penetrations.length;
    moves[k] = penetrations.length + jumps;
  }
  requireValid(penetrations.length);
  let ties: number | undefined;
  let underlay: number | undefined;
  if (provenance) {
    ties = 0;
    underlay = 0;
    let end = 0;
    let covering: string | undefined;
    let spread = false;
    for (const b of provenance) {
      requireValid(
        b.start === end &&
          Number.isInteger(b.stop) &&
          b.stop > b.start &&
          b.stop <= n,
      );
      end = b.stop;
      // Underlay leads to the top stitches of the same object. Only the separate runs
      // of a fill, which carry a region, may travel on the way.
      requireValid(
        covering === undefined ||
          (b.source.object_id === covering &&
            (b.role === "SOURCE" ||
              (spread &&
                ["UNDERLAY", "TIE_OFF", "TRIM", "JUMP", "TIE_IN"].includes(
                  b.role,
                )))),
      );
      if (b.role === "SOURCE") covering = undefined;
      if (b.role === "UNDERLAY") {
        requireValid(
          stitches[b.stop]! - stitches[b.start]! === b.stop - b.start,
        );
        underlay += b.stop - b.start;
        covering = b.source.object_id;
        spread = b.source.region_id != null;
      }
      if (b.role === "TIE_IN" || b.role === "TIE_OFF") ties += b.stop - b.start;
    }
    requireValid(end === n && covering === undefined);
  }
  return {
    name,
    design_id,
    revision,
    threads,
    colors,
    diagnostics,
    provenance,
    n,
    x,
    y,
    kind,
    thread,
    attached,
    stitches,
    moves,
    bounds,
    design: indexOutlines(input.outlines ?? [], ids),
    source: input.edit_source,
    reviewLayers: input.review_layers,
    savedStitches: input.saved_stitches,
    sewn,
    travel,
    trims,
    jumps,
    changes,
    threadOrder,
    ties,
    underlay,
    stops,
    penetrations,
  };
}
export type Replay = ReturnType<typeof indexPlan>;

export function blankReplay(): Replay {
  const threads = [
    { id: "A", name: "Turquoise", color: { red: 80, green: 226, blue: 203 } },
    { id: "B", name: "Gold", color: { red: 255, green: 190, blue: 88 } },
  ];
  const design = {
    id: "untitled",
    name: "Untitled",
    revision: 0,
    palette: { threads },
    layers: [
      {
        id: "layer-1",
        name: "Layer 1",
        visible: true,
        locked: false,
        objects: [],
      },
    ],
  };
  return emptyReplay({ profile: "workspace-v2", design });
}

// An empty or fully excluded workspace keeps its source but has no export snapshot.
export function emptyReplay(source: {
  profile: Profile;
  design: {
    id: string;
    name: string;
    revision: number;
    layers: Layer[];
    palette: { threads: Thread[] };
  };
}): Replay {
  const { design } = source;
  const { threads } = design.palette;
  requireValid(
    profiles.includes(source.profile) &&
      Number.isSafeInteger(design.revision) &&
      !design.layers.some(
        (l) => l.visible && l.objects.some((o) => o.visible),
      ) &&
      threads.length > 0 &&
      threads.length <= 1024,
  );
  const bounds = { left: -50, right: 50, bottom: -35, top: 35 };
  return {
    name: design.name,
    design_id: design.id,
    revision: design.revision,
    threads,
    colors: threads.map(
      ({ color: c }) => "rgb(" + [c.red, c.green, c.blue].join(",") + ")",
    ),
    source,
    reviewLayers: undefined,
    savedStitches: undefined,
    bounds,
    design: { bounds, paths: [] },
    n: 0,
    x: new Float64Array(),
    y: new Float64Array(),
    kind: [],
    thread: new Uint16Array(),
    attached: new Uint8Array(),
    stitches: new Uint32Array(),
    moves: new Uint32Array(),
    sewn: 0,
    travel: 0,
    trims: 0,
    jumps: 0,
    changes: 0,
    threadOrder: [],
    stops: [],
    penetrations: [],
    diagnostics: [],
    provenance: undefined,
    ties: undefined,
    underlay: undefined,
  };
}

function firstAfter(
  count: number,
  value: (index: number) => number,
  k: number,
) {
  let lo = 0,
    hi = count;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (value(mid) <= k) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
export function sourceAt(r: Replay, k: number) {
  const p = r.provenance;
  if (!p || !k) return;
  return p[firstAfter(p.length, (i) => p[i]!.stop, k - 1)];
}
export function stepStitch(r: Replay, k: number, dir: 1 | -1) {
  const count = r.stitches[k]!;
  const i = dir === 1 ? count : count - (r.kind[k] === "STITCH" ? 2 : 1);
  return r.penetrations[i] ?? (dir === 1 ? r.n : 0);
}
export function advance(r: Replay, k: number, steps: number) {
  const stop =
    r.stops[firstAfter(r.stops.length, (i) => r.stops[i]!, k)] ?? r.n;
  const next = Math.min(stop, k + steps);
  return { k: next, playing: next < stop };
}
export function togglePlay(r: Replay, k: number, playing: boolean) {
  return { k: k === r.n ? 0 : k, playing: !playing };
}
