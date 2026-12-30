import { useMemo, useState } from "react";
import {
  anchor,
  distance,
  fromPath,
  hitNode,
  moveNode,
  nearestSegment,
  problem,
  smoothNode,
  split,
  toPath,
  type Curve,
} from "./bezier";
import type { Point, Replay } from "./replay";
import type { Snap } from "./precision";
import type { PathChange, PropertyChange } from "./selection";
import {
  defaults,
  dragValues,
  makeShape,
  shapeTools,
  type ShapeTool,
} from "./shapes";
import {
  useDigitize,
  digitTools,
  type DigitTool,
  type DigitDraft,
} from "./useDigitize";

export interface Drawing extends Curve {
  id?: string;
  digit?: DigitDraft;
  shape?: { dimensions: string; values: typeof defaults };
}
export interface PathEditor {
  draft: Drawing | null;
  preview: (value: Drawing | null) => void;
  commit: (
    change: PathChange | PropertyChange,
    accepted?: (next: Replay) => void,
    name?: string,
  ) => void;
  error: (message: string) => void;
}
export type PathTool = "Pen" | "Edit Nodes" | ShapeTool | DigitTool;
export function usePaths(
  r: Replay,
  editor: PathEditor,
  pause: () => void,
  selectNew: (id: string) => void,
  ids: string[] = [],
) {
  const [chosen, setTool] = useState<PathTool | null>(r.n ? null : "Pen");
  const [drawingLayer, setLayer] = useState("");
  const [values, setValues] = useState(defaults);
  const [drawingId, setDrawingId] = useState(r.threads[0]!.id);
  const thread = Math.max(
    0,
    r.threads.findIndex((t) => t.id === drawingId),
  );
  const setThread = (index: number) => setDrawingId(r.threads[index]!.id);
  const [length, setLength] = useState("2.5");
  const [index, select] = useState(-1);
  const [id, choose] = useState("");
  const [smoothModes, setModes] = useState<Record<string, boolean[]>>({});
  const { draft, preview, error } = editor;
  const layers = useMemo(
    () => r.source?.design.layers.filter((l) => l.visible && !l.locked) ?? [],
    [r.source],
  );
  const layer = layers.find((l) => l.id === drawingLayer) ?? layers[0];
  const tool = layer ? chosen : null;
  const shape = shapeTools.find((name) => name === tool) ?? null;
  const digit = useDigitize(
    r,
    editor,
    ids,
    layer,
    thread,
    digitTools.find((name) => name === tool) ?? null,
    (key) => {
      setTool(null);
      selectNew(key);
    },
  );
  const paths = useMemo(
    () =>
      layers.flatMap((l) =>
        l.objects.flatMap((obj) => {
          const g = obj.source_geometry;
          if (
            !obj.visible ||
            obj.locked ||
            !["RUNNING", "TRIPLE_RUNNING"].includes(
              obj.parameters.stitch_type,
            ) ||
            (g?.kind !== "polyline" && g?.kind !== "vector_path")
          )
            return [];
          return [{ id: obj.id, thread: obj.thread_id, ...fromPath(g) }];
        }),
      ),
    [layers],
  );
  const selected = paths.find((path) => path.id === id);
  const active =
    tool === "Edit Nodes" && selected
      ? {
          ...selected,
          nodes: selected.nodes.map((n, i) => ({
            ...n,
            smooth: smoothModes[id]?.[i] ?? n.smooth,
          })),
        }
      : null;
  const curve = draft ?? active;
  const pitch = Number(length);
  const validPitch = Number.isFinite(pitch) && pitch > 0;
  function switchTool(next: PathTool | null, selectedId?: string) {
    if (draft) return;
    digit.reset();
    pause();
    setTool(next);
    select(-1);
    choose(
      next === "Edit Nodes"
        ? (paths.find((p) => p.id === selectedId)?.id ?? paths.at(-1)?.id ?? "")
        : "",
    );
  }
  function cancel() {
    preview(null);
    error("");
    select(-1);
  }
  function finish(closed: boolean) {
    if (!draft || draft.id || !layer) return;
    const result = { ...draft, closed };
    const issue = problem(result);
    if (issue) return error(issue);
    append(result);
  }
  function append(result: Drawing) {
    if (!layer) return;
    if (!validPitch) return error("Enter a positive Running stitch length.");
    pause();
    preview(result);
    editor.commit(
      {
        target: {
          layer_id: layer.id,
          thread_id: r.threads[thread]!.id,
          stitch_length_mm: pitch,
        },
        path: toPath(result),
      },
      shape
        ? (next) => {
            const added = next.source?.design.layers
              .find((l) => l.id === layer.id)
              ?.objects.at(-1);
            if (added) {
              setTool(null);
              selectNew(added.id);
            }
          }
        : undefined,
      shape ? "Draw " + shape.toLowerCase() : "Draw Pen path",
    );
  }
  function createShape() {
    if (!shape || draft) return;
    const result = makeShape(shape, values);
    if (typeof result === "string") return error(result);
    append(result);
  }
  function updatePath(path: Curve & { id: string }, focus: number) {
    const issue = problem(path);
    if (issue) {
      preview(null);
      error(issue);
      return;
    }
    preview(path);
    editor.commit({ target: path.id, path: toPath(path) }, () => {
      select(focus);
      setModes({ ...smoothModes, [path.id]: path.nodes.map((n) => n.smooth) });
    });
  }
  function remove() {
    if (!active || !active.nodes[index]) return;
    const nodes = active.nodes.filter((_, i) => i !== index);
    if (!active.closed && nodes.length) {
      nodes[0] = { ...nodes[0]!, incoming: undefined };
      nodes[nodes.length - 1] = { ...nodes.at(-1)!, outgoing: undefined };
    }
    updatePath({ ...active, nodes }, Math.min(index, nodes.length - 1));
  }
  function mode(smooth: boolean) {
    if (!active || !active.nodes[index]) return;
    const nodes = active.nodes.slice();
    nodes[index] = smooth
      ? smoothNode(active, index)
      : { ...nodes[index]!, smooth: false };
    if (
      smooth &&
      JSON.stringify(toPath(active)) !==
        JSON.stringify(toPath({ ...active, nodes }))
    )
      updatePath({ ...active, nodes }, index);
    else setModes({ ...smoothModes, [id]: nodes.map((n) => n.smooth) });
  }
  function back() {
    if (!draft || draft.id) return;
    preview(
      draft.nodes.length === 1
        ? null
        : { nodes: draft.nodes.slice(0, -1), closed: false },
    );
    error("");
  }
  function hit(p: Point, scale: number) {
    for (const path of paths.slice().reverse()) {
      const hit = nearestSegment(path, p, scale);
      if (hit || path.nodes.some((n) => distance(n.p, p) * scale <= 7))
        return { path, hit };
    }
  }
  function insert(p: Point, scale: number) {
    const found = hit(p, scale);
    if (!found?.hit) return;
    const {
      path,
      hit: { index: i, t },
    } = found;
    choose(path.id);
    updatePath(
      { ...path, ...split(path.id === id && active ? active : path, i, t) },
      i + 1,
    );
  }
  function begin(start: Point, scale: number, snapStart: Snap) {
    pause();
    error("");
    if (digit.tool) return digit.begin(start, scale, snapStart);
    const idle = { marquee: false, update: () => {}, cancel: () => {} };
    const near = (q?: Point) => !!q && distance(start, q) * scale <= 7;
    if ((tool === "Pen" || shape) && !validPitch) {
      error("Enter a positive Running stitch length.");
      return idle;
    }
    if (shape) {
      const origin = snapStart(start);
      return {
        marquee: false,
        cancel,
        update: (end: Point, shift: boolean, release: boolean, snap: Snap) => {
          const result = makeShape(
            shape,
            dragValues(shape, values, origin, end, shift, snap),
          );
          if (typeof result === "string") {
            preview(null);
            if (release) error(result);
          } else if (release) append(result);
          else preview(result);
        },
      };
    }
    if (tool === "Pen") {
      const nodes = draft?.nodes ?? [];
      if (near(nodes[0]?.p))
        return {
          ...idle,
          update: (_p: Point, _shift: boolean, release: boolean) => {
            if (release) finish(true);
          },
        };
      if (near(nodes.at(-1)?.p)) {
        error("Place the next anchor away from the last one.");
        return idle;
      }
      const point = snapStart(start);
      const put = (end: Point) =>
        preview({
          nodes: [
            ...nodes,
            anchor(
              point,
              distance(start, end) * scale >= 3
                ? {
                    x: point.x + (end.x - start.x),
                    y: point.y + (end.y - start.y),
                  }
                : undefined,
            ),
          ],
          closed: false,
        });
      put(start);
      return { marquee: false, update: put, cancel: () => preview(draft) };
    }
    if (active) {
      const control = hitNode(active.nodes, start, scale);
      if (control) {
        const { part, i } = control;
        const n = active.nodes[i]!,
          q = n[part]!;
        const exclude = new Set([active.id]);
        select(i);
        return {
          marquee: false,
          cancel: () => preview(null),
          update: (
            end: Point,
            _shift: boolean,
            release: boolean,
            snap: Snap,
          ) => {
            if (distance(start, end) * scale < 2) {
              preview(null);
              return;
            }
            const nodes = active.nodes.slice();
            const point = {
              x: q.x + (end.x - start.x),
              y: q.y + (end.y - start.y),
            };
            nodes[i] = moveNode(
              n,
              part,
              part === "p" ? snap(point, { exclude }) : point,
            );
            const next = { ...active, nodes };
            if (release) updatePath(next, i);
            else preview(next);
          },
        };
      }
    }
    const found = hit(start, scale);
    choose(found?.path.id ?? "");
    select(-1);
    return idle;
  }
  return {
    tool,
    digit,
    shape,
    values,
    setValues,
    createShape,
    switchTool,
    restored: () => {
      digit.reset();
      if (digit.tool) setTool(null);
      select(-1);
      setModes({});
    },
    layer,
    setLayer,
    hasPaths: paths.length > 0,
    thread,
    setThread,
    length,
    setLength,
    validPitch,
    begin,
    insert,
    finish,
    remove,
    mode,
    cancel,
    back,
    curve,
    index,
    active,
    draft,
    color: digit.id
      ? r.colors[r.threads.findIndex((t) => t.id === digit.selected?.thread_id)]
      : tool !== "Edit Nodes"
        ? r.colors[thread]
        : r.colors[r.threads.findIndex((t) => t.id === selected?.thread)],
  };
}
export type Paths = ReturnType<typeof usePaths>;
