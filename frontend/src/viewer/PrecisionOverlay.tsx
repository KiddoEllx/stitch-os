import { useEffect, useState, type PointerEvent, type RefObject } from "react";
import { screen, world, type Camera } from "./draw";
import type { Point } from "./replay";
import { ticks, type Axis, type Match, type Guide } from "./precision";
import type { GuideControls } from "./PrecisionControls";
import { useDismiss } from "./shortcuts";

type Drag = {
  axis: Axis;
  guide?: Guide;
  pointer: number;
  handle: Element;
  value?: number;
};
export function PrecisionOverlay({
  canvas,
  c,
  w,
  h,
  rulers,
  cursor,
  feedback,
  guides,
  add,
  setGuides,
}: GuideControls & {
  canvas: RefObject<HTMLCanvasElement | null>;
  c: Camera;
  w: number;
  h: number;
  rulers: boolean;
  cursor: Point | null;
  feedback?: Match;
}) {
  const [drag, set] = useState<Drag>();
  function cancel() {
    if (!drag) return;
    const { handle, pointer } = drag;
    set(undefined);
    if (handle.hasPointerCapture(pointer))
      handle.releasePointerCapture(pointer);
  }
  useDismiss("drag", !!drag, cancel);
  useEffect(() => {
    if (!drag) return;
    window.addEventListener("blur", cancel);
    return () => {
      window.removeEventListener("blur", cancel);
    };
  });
  function position(e: PointerEvent, axis: Axis) {
    const rect = canvas.current!.getBoundingClientRect();
    const x = e.clientX - rect.left,
      y = e.clientY - rect.top;
    const margin = drag?.guide ? 24 : 0;
    if (
      x >= (axis === "y" ? -margin : 0) &&
      x <= w &&
      y >= (axis === "x" ? -margin : 0) &&
      y <= h
    )
      return world({ x, y }, c, w, h)[axis];
  }
  function events(axis: Axis, guide?: Guide) {
    return {
      onPointerDown(e: PointerEvent) {
        if (drag || guide?.locked || e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        set({ axis, guide, pointer: e.pointerId, handle: e.currentTarget });
      },
      onPointerMove(e: PointerEvent) {
        if (drag?.pointer === e.pointerId)
          set({ ...drag, value: position(e, axis) });
      },
      onPointerUp(e: PointerEvent) {
        if (drag?.pointer !== e.pointerId) return;
        set(undefined);
        const value = position(e, axis);
        if (value === undefined) return;
        if (guide)
          setGuides((prev) =>
            prev.map((g) => (g.id === guide.id ? { ...g, value } : g)),
          );
        else add(axis, value);
      },
      onLostPointerCapture() {
        set(undefined);
      },
      onPointerCancel() {
        set(undefined);
      },
    };
  }
  const marker = cursor && screen(cursor, c, w, h);
  function ruler(axis: Axis) {
    const top = axis === "x";
    const label = top
      ? "Top ruler · Drag a horizontal guide"
      : "Left ruler · Drag a vertical guide";
    return (
      <svg
        className={"ruler " + axis}
        aria-label={label}
        {...events(top ? "y" : "x")}
      >
        <title>{label}</title>
        <g transform={top ? undefined : "translate(0 " + h + ") rotate(-90)"}>
          {ticks(axis, c, w, h).map(({ pixel, label }, i) => {
            const x = top ? pixel : h - pixel;
            return (
              <g key={i} transform={"translate(" + x + " 0)"}>
                <line y1={label ? 13 : 20} y2={24} />
                {label && (
                  <text x={3} y={12}>
                    {label}
                  </text>
                )}
              </g>
            );
          })}
          {marker && (
            <path
              className="ruler-marker"
              d={"M" + (top ? marker.x : h - marker.y) + " 0v24"}
            />
          )}
        </g>
      </svg>
    );
  }
  const snap = feedback && screen(feedback.point, c, w, h);
  function line(axis: Axis, value: number, guide?: Guide) {
    const pixel = screen({ x: value, y: value }, c, w, h)[axis];
    if (pixel < 0 || pixel > (axis === "x" ? w : h)) return null;
    const style = axis === "x" ? { left: pixel } : { top: pixel };
    return (
      <div
        key={guide?.id ?? "preview"}
        style={style}
        className={"guide " + axis + (!guide ? " preview" : "")}
      >
        {guide && rulers && (
          <span
            className={"guide-handle" + (guide.locked ? " locked" : "")}
            title={
              "Guide " +
              guide.id +
              " · " +
              axis.toUpperCase() +
              " " +
              value.toFixed(3) +
              " mm" +
              (guide.locked ? " · Locked" : "")
            }
            {...events(axis, guide)}
          />
        )}
      </div>
    );
  }
  return (
    <>
      {rulers && (
        <>
          <span className="ruler-corner">mm</span>
          {ruler("x")}
          {ruler("y")}
        </>
      )}
      {guides.map((g) => !g.hidden && line(g.axis, g.value, g))}
      {drag?.value !== undefined && line(drag.axis, drag.value)}
      {snap && (
        <span className="snap-marker" style={{ left: snap.x, top: snap.y }} />
      )}
      {drag?.value !== undefined ? (
        <span className="snap-info">
          Guide · {drag.axis.toUpperCase()} {drag.value.toFixed(3)} mm
        </span>
      ) : (
        feedback && (
          <span className="snap-info">
            {feedback.label} · X {feedback.point.x.toFixed(3)} Y{" "}
            {feedback.point.y.toFixed(3)} mm
          </span>
        )
      )}
    </>
  );
}
