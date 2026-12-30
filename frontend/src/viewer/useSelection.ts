import { useMemo, useState } from "react";
import type { Point, Replay } from "./replay";
import { boxPoints, type Snap } from "./precision";
import {
  apply,
  dragMatrix,
  enclosed,
  handles,
  hitTest,
  selectionBounds,
  shapesFor,
  unchanged,
  type Matrix,
} from "./selection";

export interface Draft {
  ids: string[];
  matrix: Matrix;
}
export interface Editor {
  draft: Draft | null;
  preview: (draft: Draft | null) => void;
  commit: (draft: Draft) => void;
}

export function useSelection(r: Replay, editor: Editor, pause: () => void) {
  const [active, setActive] = useState(false);
  const [ids, select] = useState<string[]>([]);
  const shapes = useMemo(() => shapesFor(r.design), [r.design]);
  const bounds = selectionBounds(shapes, ids);
  function activate(enabled: boolean, ids: string[] = []) {
    pause();
    setActive(enabled);
    select(ids);
  }
  function begin(start: Point, scale: number, shift: boolean) {
    pause();
    const handle = bounds
      ? handles(bounds, scale).find(
          (h) => Math.hypot(start.x - h.x, start.y - h.y) * scale <= 7,
        )
      : null;
    const hit = handle && !shift ? null : hitTest(shapes, start, scale);
    const group = !handle && hit && !ids.includes(hit) ? [hit] : ids;
    const marquee = !hit && !handle;
    const exclude = new Set(group);
    const box = !handle && hit ? selectionBounds(shapes, group) : null;
    const offsets = box
      ? boxPoints(box).map((p) => ({ x: p.x - start.x, y: p.y - start.y }))
      : undefined;
    const moved = (p: Point) =>
      Math.hypot(p.x - start.x, p.y - start.y) * scale >= 3;
    function update(end: Point, lock: boolean, release: boolean, snap: Snap) {
      if (marquee) {
        if (release) {
          const inside = moved(end) ? enclosed(shapes, start, end) : [];
          select(shift ? [...new Set([...ids, ...inside])] : inside);
        }
        return;
      }
      if (!moved(end) || (!handle && shift)) {
        if (release && hit) {
          if (shift)
            select(
              ids.includes(hit)
                ? ids.filter((id) => id !== hit)
                : [...ids, hit],
            );
          else select([hit]);
        }
        editor.preview(null);
        return;
      }
      if (!handle) end = snap(end, { exclude, offsets });
      else if (handle.kind === "resize") {
        // Snap the handle after projection, retaining the initial grab offset.
        const pos = apply(dragMatrix(handle, start, end, lock), handle);
        const vector = {
          x: handle.x - handle.anchor.x,
          y: handle.y - handle.anchor.y,
        };
        const direction = lock || !vector.x || !vector.y ? vector : undefined;
        const target = snap(pos, { exclude, direction });
        end = { x: end.x + (target.x - pos.x), y: end.y + (target.y - pos.y) };
      }
      const matrix = dragMatrix(handle ?? null, start, end, lock);
      const next = { matrix, ids: group };
      if (release) {
        select(group);
        editor.commit(next);
      } else {
        select(group);
        editor.preview(unchanged(matrix) ? null : next);
      }
    }
    return {
      marquee,
      update,
      cancel: () => {
        select(ids);
        editor.preview(null);
      },
    };
  }
  return {
    active,
    activate,
    ids,
    bounds,
    begin,
    available: !!r.source && !!shapes.length,
    shapes,
    draft: editor.draft,
    apply: (matrix: Matrix) => {
      pause();
      editor.commit({ ids, matrix });
    },
  };
}
export type Selection = ReturnType<typeof useSelection>;
