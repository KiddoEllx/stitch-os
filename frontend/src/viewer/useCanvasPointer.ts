import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
} from "react";
import { world, zoomArea, type Camera } from "./draw";
import type { Point } from "./replay";
import type { Selection } from "./useSelection";
import type { Paths } from "./usePaths";
import {
  nearest,
  objectTargets,
  type Settings,
  type Guide,
  type Match,
  type Snap,
} from "./precision";
import type { Layer } from "./replay";
import { useCommands, useDismiss } from "./shortcuts";
import {
  imageGesture,
  pickBackground,
  validView,
  type ImageView,
} from "./imageGeometry";
import type { ImageTool } from "./ImageEditor";

type CanvasEvent = PointerEvent<HTMLCanvasElement>;
const bypassSnap = (e: CanvasEvent) =>
  e.altKey && !e.ctrlKey && !e.getModifierState("AltGraph");
interface Drag {
  id: number;
  start: Point;
  camera: Camera;
  canvas: HTMLCanvasElement;
  box: boolean;
  selection?: ReturnType<Selection["begin"]>;
  last?: Point;
  shift?: boolean;
  image?: { initial: ImageView; update: (p: Point) => ImageView };
}

export function useCanvasPointer(
  c: Camera,
  w: number,
  h: number,
  base: number,
  move: (camera: Camera) => void,
  tool: Selection,
  paths: Paths,
  blocked: boolean,
  settings: Settings,
  guides: Guide[],
  layers?: Layer[],
  imageTool?: ImageTool,
) {
  const drag = useRef<Drag | null>(null);
  const [armed, arm] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [pointer, setPointer] = useState<Point | null>(null);
  const [box, setBox] = useState<{ start: Point; end: Point } | null>(null);
  const [feedback, show] = useState<Match>();
  const [bypass, setBypass] = useState(false);
  const objects = useMemo(
    () =>
      settings.enabled &&
      layers &&
      (settings.anchors || settings.centers || settings.bounds)
        ? objectTargets(layers, tool.shapes)
        : [],
    [
      layers,
      tool.shapes,
      settings.enabled,
      settings.anchors,
      settings.centers,
      settings.bounds,
    ],
  );
  function snapping(alt: boolean): Snap {
    return (p, options) => {
      const result =
        alt || !layers
          ? undefined
          : nearest(p, c.scale, settings, guides, objects, options);
      show(result?.match);
      return result?.result ?? p;
    };
  }
  useCommands({
    bypass:
      !!layers &&
      settings.enabled &&
      !blocked &&
      ((e) => {
        const alt = e.type === "keydown";
        if (alt === bypass) return;
        setBypass(alt);
        const d = drag.current;
        if (d?.selection && d.last && settings.enabled)
          d.selection.update(d.last, !!d.shift, false, snapping(alt));
      }),
  });
  const cancel = useCallback(() => {
    const d = drag.current;
    drag.current = null;
    setDragging(false);
    show(undefined);
    d?.selection?.cancel();
    if (d?.canvas.hasPointerCapture(d.id)) d.canvas.releasePointerCapture(d.id);
    setBox(null);
    arm(false);
  }, []);
  useDismiss("drag", dragging, () => {
    cancel();
    imageTool?.cancel();
  });
  useDismiss("panel", armed && !dragging && !imageTool, cancel);
  if (imageTool && armed) arm(false);
  useEffect(() => {
    function reset() {
      setBypass(false);
      setPointer(null);
      cancel();
    }
    window.addEventListener("blur", reset);
    return () => {
      window.removeEventListener("blur", reset);
    };
  }, [cancel]);

  function position(e: CanvasEvent) {
    setBypass(bypassSnap(e));
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left,
      y = e.clientY - rect.top;
    setPointer(x < 0 || x > w || y < 0 || y > h ? null : { x, y });
    return { x: Math.max(0, Math.min(w, x)), y: Math.max(0, Math.min(h, y)) };
  }
  const handlers = {
    onDoubleClick(e: React.MouseEvent<HTMLCanvasElement>) {
      if (
        blocked ||
        imageTool ||
        armed ||
        paths.tool !== "Edit Nodes" ||
        paths.draft
      )
        return;
      const rect = e.currentTarget.getBoundingClientRect();
      paths.insert(
        world({ x: e.clientX - rect.left, y: e.clientY - rect.top }, c, w, h),
        c.scale,
      );
    },
    onPointerDown(e: CanvasEvent) {
      if (
        drag.current ||
        (e.button !== 0 && !(imageTool && e.button === 1)) ||
        blocked ||
        imageTool?.blocked
      )
        return;
      e.currentTarget.focus({ preventScroll: true });
      const start = position(e);
      const point = world(start, c, w, h);
      if (imageTool?.draft.mode === "Background Removal" && e.button === 0) {
        const { image, mode, problem } = imageTool.draft;
        if (!problem) {
          const pick = pickBackground(image, point);
          imageTool.set({
            image,
            mode,
            pick,
            pickError: pick ? undefined : "Pick inside the visible crop.",
          });
        }
        return;
      }
      const selecting = !imageTool && (tool.active || !!paths.tool) && !armed;
      const area = !imageTool && (armed || (!selecting && e.shiftKey));
      e.currentTarget.setPointerCapture(e.pointerId);
      setDragging(true);
      const update =
        imageTool && !imageTool.draft.problem && e.button === 0
          ? imageGesture(
              imageTool.draft.image,
              imageTool.draft.mode,
              point,
              c.scale,
            )
          : undefined;
      if (update) move(c);
      drag.current = {
        image:
          update && imageTool
            ? { initial: imageTool.draft.image, update }
            : undefined,
        id: e.pointerId,
        canvas: e.currentTarget,
        start,
        camera: c,
        box: area,
        selection: selecting
          ? paths.tool
            ? paths.begin(point, c.scale, snapping(bypassSnap(e)))
            : tool.begin(point, c.scale, e.shiftKey)
          : undefined,
      };
      if (area) setBox({ start, end: start });
    },
    onPointerMove(e: CanvasEvent) {
      const d = drag.current;
      if (d && d.id !== e.pointerId) return;
      const end = position(e);
      if (!d) return;
      const { start, camera } = d;
      if (d.image && imageTool) {
        const rect = e.currentTarget.getBoundingClientRect();
        const next = d.image.update(
          world(
            { x: e.clientX - rect.left, y: e.clientY - rect.top },
            camera,
            w,
            h,
          ),
        );
        if (validView(next))
          imageTool.set({ mode: imageTool.draft.mode, image: next });
      } else if (d.selection) {
        if (d.selection.marquee) setBox({ start, end });
        d.last = world(end, camera, w, h);
        d.shift = e.shiftKey;
        d.selection.update(d.last, e.shiftKey, false, snapping(bypassSnap(e)));
      } else if (d.box) setBox({ start, end });
      else
        move({
          ...camera,
          x: camera.x - (end.x - start.x) / camera.scale,
          y: camera.y + (end.y - start.y) / camera.scale,
        });
    },
    onPointerUp(e: CanvasEvent) {
      const d = drag.current;
      if (!d || d.id !== e.pointerId) return;
      if (d.image && imageTool) handlers.onPointerMove(e);
      else if (d.selection) {
        d.selection.update(
          world(position(e), d.camera, w, h),
          e.shiftKey,
          true,
          snapping(bypassSnap(e)),
        );
        drag.current = null;
      } else if (d.box) {
        const next = zoomArea(d.start, position(e), d.camera, w, h, base);
        if (next) move(next);
      }
      cancel();
    },
    onPointerLeave: () => setPointer(null),
    onPointerCancel() {
      if (drag.current?.image && imageTool)
        imageTool.set({
          mode: imageTool.draft.mode,
          image: drag.current.image.initial,
        });
      cancel();
    },
    onLostPointerCapture(e: CanvasEvent) {
      if (drag.current?.id === e.pointerId) cancel();
    },
  };
  const raw = pointer && world(pointer, c, w, h);
  const hover =
    raw &&
    layers &&
    !dragging &&
    !armed &&
    !blocked &&
    !bypass &&
    (paths.shape || paths.tool === "Pen" || paths.digit.placing)
      ? nearest(raw, c.scale, settings, guides, objects)
      : undefined;
  return {
    handlers,
    dragging,
    armed,
    arm,
    box,
    cursor: hover?.result ?? raw,
    feedback: dragging ? feedback : hover?.match,
  };
}
