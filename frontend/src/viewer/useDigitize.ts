import { useMemo, useState } from "react";
import {
  anchor,
  distance,
  fromPath,
  hitNode,
  moveNode,
  nearest,
  problem,
  smoothNode,
  split,
  toPath,
  type Node,
} from "./bezier";
import type { Layer, Point, Replay, Rung } from "./replay";
import type { PathEditor } from "./usePaths";
import type { PathChange } from "./selection";
import type { Snap } from "./precision";

export const digitTools = [
  "Manual Stitch",
  "Edit manual points",
  "Satin Column",
  "Edit Satin",
  "Tatami direction",
  "Entry and exit",
] as const;
export type DigitTool = (typeof digitTools)[number];
export type DigitDraft = {
  rails: [Node[], Node[]];
  stage: 0 | 1 | 2;
  guides: Rung[];
  direction?: [Point, Point];
};
type Side = 0 | 1;
type Focus = { side: Side; index: number };
export const openCurve = (nodes: Node[]) => ({ nodes, closed: false });
export function fillAngle([a, b]: [Point, Point]) {
  const degrees = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
  return (degrees + 360) % 360;
}
// A rung endpoint stays on the rail, even between Bézier anchors.
export function projectRail(nodes: Node[], p: Point) {
  const curve = openCurve(nodes);
  let best: { point: Point; order: number; d: number } | undefined;
  toPath(curve).segments.forEach((s, i) => {
    const { t, d } = nearest(s, p);
    if (!best || d < best.d)
      best = {
        point: split(openCurve([nodes[i]!, nodes[i + 1]!]), 0, t).nodes[1]!.p,
        order: i + t,
        d,
      };
  });
  return best;
}
function sortRungs(data: DigitDraft) {
  return data.guides
    .map((g) => ({ g, order: projectRail(data.rails[0], g.start)!.order }))
    .sort((a, b) => a.order - b.order)
    .map((v) => v.g);
}
export function useDigitize(
  r: Replay,
  editor: PathEditor,
  ids: string[],
  layer: Layer | undefined,
  thread: number,
  tool: DigitTool | null,
  done: (id: string) => void,
) {
  const [focus, select] = useState<Focus>();
  const [rung, setRung] = useState(-1);
  const [insert, inserting] = useState(false);
  const [railMode, editRails] = useState(false);
  const reset = () => {
    select(undefined);
    setRung(-1);
    inserting(false);
    editRails(false);
  };
  const selectedId = ids.length === 1 ? ids[0] : undefined;
  const selected = useMemo(
    () =>
      selectedId
        ? r.source?.design.layers
            .filter((l) => l.visible && !l.locked)
            .flatMap((l) => l.objects)
            .find((o) => o.id === selectedId && o.visible && !o.locked)
        : undefined,
    [selectedId, r.source],
  );
  const type = selected?.parameters.stitch_type;
  const geometry = selected?.source_geometry;
  const column = geometry?.kind === "satin_column" ? geometry : undefined;
  const running =
    (type === "RUNNING" || type === "TRIPLE_RUNNING") &&
    (geometry?.kind === "vector_path" || geometry?.kind === "polyline")
      ? geometry
      : undefined;
  const manual = tool === "Manual Stitch" || tool === "Edit manual points";
  const creating = tool === "Manual Stitch" || tool === "Satin Column";
  const id = tool && !creating ? selected?.id : undefined;
  const draft = editor.draft?.digit;
  const base = useMemo<DigitDraft>(() => {
    if (tool === "Edit Satin" && column)
      return {
        rails: [
          fromPath(column.left_rail).nodes,
          fromPath(column.right_rail).nodes,
        ],
        stage: 2,
        guides: column.guides,
      };
    const points =
      tool === "Edit manual points"
        ? selected?.parameters.path?.positions
        : undefined;
    return {
      rails: [points?.map((p) => anchor(p)) ?? [], []],
      stage: 0,
      guides: [],
    };
  }, [column, tool, selected]);
  const data = draft ?? base;
  const { rails, stage, guides } = data;
  const side = stage === 1 ? 1 : 0;
  const placing = creating && stage !== 2;
  const rungs = stage === 2 && !railMode;
  const focusNode = focus && rails[focus.side][focus.index];
  const endpoints = useMemo(() => {
    if (!id) return;
    const spans = r.provenance?.filter(
      (s) => s.role === "SOURCE" && s.source.object_id === id,
    );
    if (!spans?.length) return;
    return [spans[0]!.start, spans.at(-1)!.stop].map((k) => ({
      x: r.x[k]!,
      y: r.y[k]!,
    }));
  }, [id, r]);
  function reason(name: DigitTool) {
    if (name === "Manual Stitch" || name === "Satin Column")
      return layer ? "" : "Activate an unlocked layer";
    if (name === "Edit manual points" && type !== "MANUAL")
      return "Select one manual path";
    if (name === "Edit Satin" && (!column || column.left_rail.closed))
      return "Select one open Satin column";
    if (name === "Tatami direction" && type !== "TATAMI_FILL")
      return "Select one Tatami area";
    if (name === "Entry and exit" && !selected) return "Select one object";
    return "";
  }
  function preview(value?: DigitDraft) {
    editor.preview(
      value
        ? {
            id: value.direction ? undefined : id,
            nodes: [],
            closed: false,
            digit: value,
          }
        : null,
    );
  }
  function cancel() {
    preview();
    reset();
    editor.error("");
  }
  function submit(path: PathChange["path"], name: string) {
    if (!layer || !tool || reason(tool)) return;
    const target = id ?? {
      layer_id: layer.id,
      thread_id: r.threads[thread]!.id,
    };
    editor.commit(
      { target, path },
      (next) => {
        const result =
          id ??
          next
            .source!.design.layers.find((l) => l.id === layer!.id)!
            .objects.at(-1)!.id;
        reset();
        done(result);
      },
      name,
    );
  }
  function finish() {
    if (!tool || reason(tool)) return;
    if (manual) {
      if (rails[0].length < 2)
        return editor.error("Place a start and at least one stitch target.");
      if (!draft) return;
      submit({ positions: rails[0].map((n) => n.p) }, tool);
    } else if (tool === "Satin Column" || tool === "Edit Satin") {
      const issue = problem(openCurve(rails[side]));
      if (issue) return editor.error(issue);
      if (placing) {
        reset();
        preview({ ...data, stage: stage === 0 ? 1 : 2 });
        return;
      }
      const other = problem(openCurve(rails[1]));
      if (other) return editor.error(other);
      if (!draft) return;
      submit(
        {
          kind: "satin_column",
          left_rail: toPath(openCurve(rails[0])),
          right_rail: toPath(openCurve(rails[1])),
          guides: sortRungs(data),
        },
        tool,
      );
    }
  }
  function replace(which: Side, nodes: Node[]) {
    if (nodes.some(({ p }) => !Number.isFinite(p.x) || !Number.isFinite(p.y)))
      return editor.error("Enter finite coordinates in mm.");
    if (nodes.some((n, i) => i && distance(n.p, nodes[i - 1]!.p) === 0))
      return editor.error(
        "Consecutive points must differ. Move the point or hold Alt to bypass snapping.",
      );
    if (stage === 2 && nodes.length < 2)
      return editor.error("A rail needs two or more points.");
    const next: [Node[], Node[]] = [...rails];
    next[which] = nodes;
    const key = which === 0 ? "start" : "end";
    const attached = guides.map((g) => ({
      ...g,
      [key]: projectRail(nodes, g[key])!.point,
    }));
    editor.error("");
    preview({ ...data, rails: next, guides: attached });
    return true;
  }
  function place(p: Point, drag?: Point) {
    const nodes = rails[side].slice();
    const i = insert && focus ? focus.index + 1 : nodes.length;
    nodes.splice(i, 0, anchor(p, manual ? undefined : drag));
    if (replace(side, nodes)) {
      select({ side, index: i });
      inserting(false);
    }
  }
  function move(p: Point) {
    if (!focus || !focusNode) return;
    const nodes = rails[focus.side].slice();
    nodes[focus.index] = moveNode(focusNode, "p", p);
    replace(focus.side, nodes);
  }
  function refine(divide: boolean) {
    if (!focus || stage !== 2) return;
    const { side, index } = focus;
    const nodes = rails[side].slice();
    if (divide) {
      if (index >= nodes.length - 1) return;
      if (replace(side, split(openCurve(nodes), index, 0.5).nodes))
        select({ side, index: index + 1 });
    } else {
      nodes[index] = smoothNode(openCurve(nodes), index);
      replace(side, nodes);
    }
  }
  function remove(back = false) {
    if (rungs) {
      if (rung >= 0) {
        preview({ ...data, guides: guides.filter((_, i) => i !== rung) });
        setRung(-1);
      }
      return;
    }
    const which = back && placing ? side : focus?.side;
    if (which === undefined) return;
    const nodes = rails[which].slice();
    const index = back && placing ? nodes.length - 1 : focus?.index;
    if (index === undefined || index < 0) return;
    nodes.splice(index, 1);
    if (!nodes.length && which === 0 && placing) return cancel();
    if (replace(which, nodes)) {
      select(undefined);
      inserting(false);
    }
  }
  function begin(start: Point, scale: number, snapStart: Snap) {
    const idle = {
      marquee: false,
      update: () => {},
      cancel: () => preview(draft),
    };
    if (!tool || reason(tool)) return idle;
    const exclude = new Set(id ? [id] : []);
    if (tool === "Entry and exit") {
      if (!running?.closed) return idle;
      const nodes = fromPath(running).nodes;
      const hit = hitNode(nodes, start, scale);
      if (!hit || hit.part !== "p") {
        editor.error("Choose an outline anchor for the seam.");
        return idle;
      }
      return {
        ...idle,
        update: (_p: Point, _shift: boolean, release: boolean) => {
          if (release) submit(nodes[hit.i]!.p, "Place seam");
        },
      };
    }
    if (tool === "Tatami direction") {
      const origin = snapStart(start, { exclude });
      return {
        ...idle,
        update: (end: Point, _shift: boolean, release: boolean, snap: Snap) => {
          const direction: [Point, Point] = [origin, snap(end, { exclude })];
          if (!release) {
            preview({ ...data, direction });
            return;
          }
          if (!distance(...direction) || !distance(start, end)) {
            preview();
            editor.error("Drag a nonzero fill direction.");
            return;
          }
          editor.commit(
            {
              object_ids: [id!],
              properties: { angle_deg: fillAngle(direction) },
            },
            () => done(id!),
            "Tatami direction",
          );
        },
      };
    }
    if (placing || insert) {
      const point = snapStart(start, { exclude });
      return {
        ...idle,
        update: (end: Point, _shift: boolean, release: boolean) => {
          if (manual && !release) return;
          const handle =
            distance(start, end) * scale >= 3
              ? {
                  x: point.x + (end.x - start.x),
                  y: point.y + (end.y - start.y),
                }
              : undefined;
          place(point, handle);
        },
      };
    }
    if (rungs) {
      const hit = guides.findIndex(
        (g) =>
          Math.min(distance(g.start, start), distance(g.end, start)) * scale <=
          8,
      );
      const old = guides[hit];
      const left = old && distance(old.start, start) < distance(old.end, start);
      const origin =
        old?.start ??
        projectRail(rails[0], snapStart(start, { exclude }))?.point;
      if (!origin || (!old && distance(origin, start) * scale > 10)) {
        editor.error(
          "Drag a direction rung from rail A to rail B, or drag a rung endpoint.",
        );
        return idle;
      }
      setRung(hit);
      return {
        ...idle,
        update: (end: Point, _shift: boolean, release: boolean, snap: Snap) => {
          const point = snap(end, { exclude });
          const projection = projectRail(rails[left ? 0 : 1], point)!;
          if (release && projection.d * scale > 12) {
            preview(draft);
            editor.error(
              "Release the endpoint on rail " + (left ? "A" : "B") + ".",
            );
            return;
          }
          if (old && !distance(start, end)) {
            if (release) preview(draft);
            return;
          }
          const g: Rung = {
            kind: "line",
            start: left ? projection.point : origin,
            end: left ? old!.end : projection.point,
          };
          const next = guides.slice();
          next[old ? hit : next.length] = g;
          preview({ ...data, guides: next });
          setRung(old ? hit : guides.length);
        },
      };
    }
    for (const which of [0, 1] as const) {
      const nodes = rails[which];
      const hit = hitNode(nodes, start, scale);
      if (!hit) continue;
      const { i, part } = hit;
      const node = nodes[i]!,
        q = node[part]!;
      select({ side: which, index: i });
      return {
        ...idle,
        update: (end: Point, _shift: boolean, release: boolean, snap: Snap) => {
          if (distance(start, end) * scale < 2) {
            preview(draft);
            return;
          }
          const pos = {
            x: q.x + (end.x - start.x),
            y: q.y + (end.y - start.y),
          };
          const copy = nodes.slice();
          copy[i] = moveNode(
            node,
            part,
            part === "p" ? snap(pos, { exclude }) : pos,
          );
          if (!replace(which, copy) && release) preview(draft);
        },
      };
    }
    return idle;
  }
  return {
    tool,
    reason,
    data,
    id,
    selected,
    manual,
    creating,
    placing,
    focus,
    focusNode,
    select,
    insert,
    inserting,
    move,
    refine,
    place,
    remove,
    finish,
    cancel,
    reset,
    begin,
    submit,
    rungs,
    editRails,
    rung,
    setRung,
    endpoints,
    running,
    column,
  };
}
export type Digitizer = ReturnType<typeof useDigitize>;
