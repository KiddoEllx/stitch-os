import { Fragment } from "react";
import { hint } from "./shortcuts";
import { anchor, distance, segment, type Node, type Curve } from "./bezier";
import type { Paths } from "./usePaths";
import type { Point, Replay } from "./replay";
import { screen, type Camera } from "./draw";

export function PathOptions({
  paths: p,
  r,
  busy,
}: {
  paths: Paths;
  r: Replay;
  busy: boolean;
}) {
  const selected = p.active?.nodes[p.index];
  return (
    <div className="path-options">
      {p.tool !== "Edit Nodes" ? (
        <>
          <strong>Running</strong>
          <bdi className="drawing-layer" title={p.layer?.name}>
            {p.layer?.name}
          </bdi>
          <i className="swatch" style={{ background: p.color }} />
          <select
            aria-label={p.shape ? "Shape thread" : "Pen thread"}
            value={p.thread}
            disabled={busy}
            onChange={(e) => p.setThread(+e.target.value)}
          >
            {r.threads.map((t, i) => (
              <option key={t.id} value={i}>
                {t.name} ({t.id})
              </option>
            ))}
          </select>
          <label>
            Stitch length{" "}
            <input
              type="number"
              required
              min="0"
              step="any"
              aria-invalid={!p.validPitch}
              disabled={busy}
              value={p.length}
              onChange={(e) => p.setLength(e.target.value)}
            />{" "}
            mm
          </label>
          {p.shape ? (
            <span>
              {p.shape === "Line"
                ? "Drag between endpoints · Shift for 45° steps"
                : p.shape === "Star" || p.shape === "Polygon"
                  ? "Drag from center to tip"
                  : p.shape === "Circle"
                    ? "Drag between opposite corners"
                    : "Drag between opposite corners · Shift for equal sides"}{" "}
              · Set values in Inspector
            </span>
          ) : (
            <>
              <button
                {...hint("finish")}
                disabled={busy || !p.validPitch || !p.draft}
                onClick={() => p.finish(false)}
              >
                Finish open
              </button>
              <button
                {...hint("cancel")}
                disabled={busy || !p.draft}
                onClick={p.cancel}
              >
                Cancel path
              </button>
              <span>
                {p.draft
                  ? "First anchor closes · Backspace removes · Esc cancels"
                  : "Click for a corner · Drag for a smooth anchor"}
              </span>
            </>
          )}
        </>
      ) : (
        <>
          <strong>{p.active?.id ?? "Edit Nodes"}</strong>
          <button
            disabled={busy || !!p.draft || !selected || selected.smooth}
            aria-pressed={!!selected?.smooth}
            onClick={() => p.mode(true)}
          >
            Smooth
          </button>
          <button
            disabled={busy || !!p.draft || !selected || !selected.smooth}
            aria-pressed={!!selected && !selected.smooth}
            onClick={() => p.mode(false)}
          >
            Corner
          </button>
          <button
            {...hint("remove")}
            disabled={busy || !!p.draft || !selected}
            onClick={p.remove}
          >
            Delete node
          </button>
          <span>
            Click a Running path · Drag a node or handle · Double-click a
            segment to insert
          </span>
        </>
      )}
    </div>
  );
}

function command(a: Node, b: Node) {
  const s = segment(a, b);
  const xy = (p: Point) => p.x + " " + p.y;
  return (
    (s.kind === "cubic"
      ? "C" + xy(s.control1) + " " + xy(s.control2) + " "
      : "L") + xy(s.end)
  );
}
export function PathOverlay({
  paths,
  c,
  w,
  h,
  cursor,
  dragging,
}: {
  paths: Paths;
  c: Camera;
  w: number;
  h: number;
  cursor: Point | null;
  dragging: boolean;
}) {
  const { curve, tool, index, color } = paths;
  if (!curve) return null;
  return (
    <CurveOverlay
      curve={curve}
      c={c}
      w={w}
      h={h}
      index={index}
      color={paths.draft ? color : undefined}
      pen={tool === "Pen"}
      cursor={dragging ? null : cursor}
    />
  );
}

export function CurveOverlay({
  curve,
  c,
  w,
  h,
  index,
  color,
  pen,
  cursor,
}: {
  curve: Curve;
  c: Camera;
  w: number;
  h: number;
  index?: number;
  color?: string;
  pen?: boolean;
  cursor?: Point | null;
}) {
  if (!curve.nodes.length) return null;
  const project = (p: Point) => screen(p, c, w, h);
  const nodes = curve.nodes.map((n) => ({
    ...n,
    p: project(n.p),
    incoming: n.incoming && project(n.incoming),
    outgoing: n.outgoing && project(n.outgoing),
  }));
  const first = nodes[0]!,
    last = nodes.at(-1)!;
  const move = (p: Point) => "M" + p.x + " " + p.y;
  const d =
    move(first.p) +
    nodes
      .slice(1)
      .map((n, i) => command(nodes[i]!, n))
      .join("") +
    (curve.closed ? command(last, first) + "Z" : "");
  const pending = !curve.closed && cursor ? project(cursor) : null;
  const close = pen && pending && distance(pending, first.p) <= 7;
  return (
    <svg className="path-overlay" aria-hidden="true">
      {color && <path d={d} stroke={color} />}
      {pending && (
        <path
          className="pending-segment"
          d={move(last.p) + command(last, close ? first : anchor(pending))}
        />
      )}
      {nodes.map((n, i) => (
        <Fragment key={i}>
          {[n.incoming, n.outgoing].map(
            (q, k) =>
              q &&
              distance(q, n.p) > 0.1 && (
                <g key={k}>
                  <line x1={n.p.x} y1={n.p.y} x2={q.x} y2={q.y} />
                  <circle cx={q.x} cy={q.y} r={4} />
                </g>
              ),
          )}
        </Fragment>
      ))}
      {nodes.map(({ p, smooth }, i) => (
        <rect
          key={i}
          className={i === index ? "focused-node" : undefined}
          x={p.x - 4}
          y={p.y - 4}
          width={8}
          height={8}
          rx={smooth ? 4 : 1}
        />
      ))}
      {pen && nodes.length > 1 && (
        <circle
          className="close-cue"
          cx={first.p.x}
          cy={first.p.y}
          r={close ? 11 : 8}
        />
      )}
    </svg>
  );
}
