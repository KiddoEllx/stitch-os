import { Fragment } from "react";
import { hint } from "./shortcuts";
import { distance, fromPath, split } from "./bezier";
import { screen, type Camera } from "./draw";
import { CurveOverlay } from "./PathTools";
import type { Point, Replay } from "./replay";
import { fillAngle, openCurve, type Digitizer } from "./useDigitize";
import type { Paths } from "./usePaths";

export function DigitizeOptions({
  paths,
  r,
  cursor,
  busy,
}: {
  paths: Paths;
  r: Replay;
  cursor: Point | null;
  busy: boolean;
}) {
  const d = paths.digit;
  const { rails, stage, guides, direction } = d.data;
  const points = rails[0];
  const last = points.at(-1)?.p;
  const previous = points.at(-2)?.p;
  const satin = d.column && !d.column.left_rail.closed;
  const reverse = !!satin || !!(d.running && !d.running.closed);
  const angle = direction
    ? fillAngle(direction)
    : d.selected?.parameters.angle_deg;
  return (
    <fieldset disabled={busy} className="path-options digit-options">
      {d.creating && (
        <>
          <bdi className="drawing-layer">{paths.layer?.name}</bdi>
          <i className="swatch" style={{ background: paths.color }} />
          <select
            aria-label="Digitizing thread"
            value={paths.thread}
            onChange={(e) => paths.setThread(+e.target.value)}
          >
            {r.threads.map((t, i) => (
              <option key={t.id} value={i}>
                {t.name} ({t.id})
              </option>
            ))}
          </select>
        </>
      )}
      {d.tool === "Entry and exit" ? (
        <>
          <strong>{d.selected?.name}</strong>
          <button
            disabled={!reverse}
            onClick={() => d.submit("reverse", "Reverse traversal")}
          >
            Reverse traversal
          </button>
          <button
            disabled={!satin}
            onClick={() => d.submit("swap", "Swap starting rail")}
          >
            Swap starting rail
          </button>
          <div>
            {d.running?.closed
              ? "Click an outline anchor to move the seam."
              : satin
                ? "Open Satin · Reverse both rails or start on the other rail."
                : d.running
                  ? "Open Running · Reverse to exchange entry and exit."
                  : "Traversal is fixed for this type. Choose open Running or Satin, or a closed Running seam."}
          </div>
        </>
      ) : d.tool === "Tatami direction" ? (
        <>
          <strong>{angle?.toFixed(2)}°</strong>Drag along the fill direction ·
          Counterclockwise from +X · Esc cancels
        </>
      ) : (
        <>
          {d.manual ? (
            <>
              <strong>{Math.max(0, points.length - 1)} movements</strong>
              {last && previous && (
                <div>Last {distance(previous, last).toFixed(3)} mm</div>
              )}
              {last && cursor && d.placing && (
                <div>Next {distance(last, cursor).toFixed(3)} mm</div>
              )}
              <div>
                {d.insert
                  ? "Click to insert after the selected point."
                  : d.placing
                    ? "First click sets start · Enter finishes · Backspace removes"
                    : "Drag a point or choose its number in Inspector."}
              </div>
            </>
          ) : d.placing ? (
            <>
              <strong>Rail {stage === 0 ? "A" : "B"}</strong>Click for a corner
              · Drag for a smooth anchor · Draw both rails in the same direction
            </>
          ) : (
            <>
              <button aria-pressed={!d.rungs} onClick={() => d.editRails(true)}>
                Edit rails
              </button>
              <button aria-pressed={d.rungs} onClick={() => d.editRails(false)}>
                Direction rungs ({guides.length})
              </button>
              <div>
                {d.rungs
                  ? "Drag A to B or move a rung endpoint. Rungs control embroidery."
                  : "Drag rail anchors or Bézier handles."}
              </div>
            </>
          )}
          <button
            {...hint("finish")}
            className="primary"
            disabled={!paths.draft}
            onClick={d.finish}
          >
            {d.manual
              ? d.creating
                ? "Finish stitches"
                : "Apply points"
              : stage === 0
                ? "Next rail"
                : stage === 1
                  ? "Finish rails"
                  : "Apply column"}
          </button>
          <button
            {...hint("cancel")}
            onClick={d.cancel}
            disabled={!paths.draft && !d.insert}
          >
            Cancel
          </button>
        </>
      )}
    </fieldset>
  );
}

export function PointEditor({
  digit: d,
  busy,
}: {
  digit: Digitizer;
  busy: boolean;
}) {
  const { rails, guides, stage } = d.data;
  if (d.tool === "Tatami direction" || d.tool === "Entry and exit") return null;
  if (d.rungs)
    return (
      <div className="transform-panel">
        <h3>Satin direction rungs</h3>
        <p className="sub">
          Connect opposite rails in order. Rungs are part of the column. Ruler
          guides are view only.
        </p>
        {guides.length > 0 && (
          <>
            <select
              aria-label="Direction rung"
              value={d.rung}
              disabled={busy}
              onChange={(e) => d.setRung(+e.target.value)}
            >
              <option value={-1}>Choose a rung</option>
              {guides.map((_, i) => (
                <option value={i} key={i}>
                  Rung {i + 1}
                </option>
              ))}
            </select>
            <button
              {...hint("remove")}
              disabled={busy || d.rung < 0}
              onClick={() => d.remove()}
            >
              Delete rung
            </button>
          </>
        )}
        {d.creating && (
          <p className="sub">
            Same-side spacing 0.5 mm · Maximum 7 mm · No split or compensation.
            Adjust in Properties after applying.
          </p>
        )}
      </div>
    );
  const p = d.focusNode?.p;
  const place = d.placing || d.insert;
  const side = d.focus?.side ?? 0;
  return (
    <div className="transform-panel">
      <h3>
        {d.manual ? "Manual points" : "Rail anchors"} <span>mm</span>
      </h3>
      <select
        aria-label="Point order"
        value={d.focusNode ? side + ":" + d.focus!.index : ""}
        disabled={busy}
        onChange={(e) => {
          const [side, index] = e.target.value.split(":");
          d.select({ side: side === "0" ? 0 : 1, index: Number(index) });
          d.inserting(false);
        }}
      >
        <option value="" disabled>
          Choose a point
        </option>
        {rails.map((rail, j) =>
          rail.map((n, i) => (
            <option key={j + ":" + i} value={j + ":" + i}>
              {d.manual
                ? i === 0
                  ? "Start"
                  : "Target " + i
                : "AB"[j] + " " + (i + 1)}{" "}
              · {+n.p.x.toFixed(3)}, {+n.p.y.toFixed(3)}
            </option>
          )),
        )}
      </select>
      <form
        key={JSON.stringify([d.tool, d.focus, p, d.insert, stage])}
        onSubmit={(e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          const point = { x: Number(form.get("x")), y: Number(form.get("y")) };
          if (!busy && [point.x, point.y].every(Number.isFinite)) {
            if (place) d.place(point);
            else d.move(point);
          }
        }}
      >
        {(["x", "y"] as const).map((axis) => (
          <label key={axis}>
            {axis.toUpperCase()} (mm)
            <input
              name={axis}
              type="number"
              step="any"
              required
              disabled={busy || (!place && !p)}
              defaultValue={p?.[axis] ?? 0}
            />
          </label>
        ))}
        <button className="primary" disabled={busy || (!place && !p)}>
          {d.insert ? "Insert point" : place ? "Add point" : "Move point"}
        </button>
        <button
          {...hint("remove")}
          type="button"
          disabled={busy || !p}
          onClick={() => d.remove()}
        >
          Delete point
        </button>
        {d.manual && !d.placing && (
          <button
            type="button"
            aria-pressed={d.insert}
            disabled={busy || !p}
            onClick={() => d.inserting(!d.insert)}
          >
            Insert after
          </button>
        )}
        {stage === 2 && (
          <>
            <button
              type="button"
              disabled={busy || !p || d.focus!.index >= rails[side].length - 1}
              onClick={() => d.refine(true)}
            >
              Divide segment
            </button>
            <button
              type="button"
              disabled={busy || !p || d.focusNode?.smooth}
              onClick={() => d.refine(false)}
            >
              Smooth anchor
            </button>
          </>
        )}
      </form>
      {d.manual && (
        <p className="sub">
          One stitch per target. Returns are preserved. DST uses 0.1 mm units
          and allows up to 12.1 mm per axis.
        </p>
      )}
    </div>
  );
}

export function DigitizeOverlay({
  paths,
  c,
  w,
  h,
  cursor,
}: {
  paths: Paths;
  c: Camera;
  w: number;
  h: number;
  cursor: Point | null;
}) {
  const d = paths.digit;
  const { rails, guides, direction, stage } = d.data;
  const project = (p: Point) => screen(p, c, w, h);
  function label(p: Point, text: string, dy = -10) {
    const q = project(p);
    return (
      <text x={q.x + 7} y={q.y + dy}>
        {text}
      </text>
    );
  }
  function arrow(a: Point, b: Point) {
    const u = project(a),
      v = project(b);
    return (
      <path
        d="M-8 -5L0 0L-8 5"
        transform={
          "translate(" +
          v.x +
          " " +
          v.y +
          ") rotate(" +
          (Math.atan2(v.y - u.y, v.x - u.x) * 180) / Math.PI +
          ")"
        }
      />
    );
  }
  function line(a: Point, b: Point) {
    const u = project(a),
      v = project(b);
    return <line x1={u.x} y1={u.y} x2={v.x} y2={v.y} />;
  }
  const numbers = new Map<string, { p: Point; ids: number[] }>();
  if (d.manual)
    rails[0].forEach(({ p }, i) => {
      const key = p.x + "," + p.y;
      const row = numbers.get(key) ?? { p, ids: [] };
      row.ids.push(i);
      numbers.set(key, row);
    });
  return (
    <>
      {d.tool === "Entry and exit" && d.running?.closed && (
        <CurveOverlay curve={fromPath(d.running)} c={c} w={w} h={h} />
      )}
      {rails.map((nodes, i) => (
        <CurveOverlay
          key={i}
          c={c}
          w={w}
          h={h}
          curve={openCurve(nodes)}
          index={d.focus?.side === i ? d.focus.index : undefined}
          color={
            d.manual
              ? paths.color
              : i === 0
                ? "var(--color-focus)"
                : "var(--color-warning)"
          }
          cursor={d.placing && stage === i ? cursor : null}
        />
      ))}
      <svg className="path-overlay digit-marks" aria-hidden="true">
        {Array.from(numbers, ([key, { p, ids }]) => (
          <g key={key}>{label(p, ids.join(" / "))}</g>
        ))}
        {!d.manual &&
          rails.map((nodes, i) => {
            if (!nodes.length) return null;
            const mid =
              nodes.length > 1
                ? split(openCurve(nodes), 0, 0.37).nodes[1]
                : undefined;
            return (
              <g
                key={i}
                stroke={i === 0 ? "var(--color-focus)" : "var(--color-warning)"}
              >
                {label(nodes[0]!.p, i === 0 ? "A" : "B")}
                {mid && arrow(mid.incoming ?? nodes[0]!.p, mid.p)}
              </g>
            );
          })}
        {guides.map((g, i) => (
          <g
            key={i}
            stroke={
              i === d.rung ? "var(--color-warning)" : "var(--color-success)"
            }
          >
            {line(g.start, g.end)}
            {[g.start, g.end].map((p, j) => (
              <circle key={j} cx={project(p).x} cy={project(p).y} r={5} />
            ))}
            {label(
              { x: (g.start.x + g.end.x) / 2, y: (g.start.y + g.end.y) / 2 },
              String(i + 1),
              4,
            )}
          </g>
        ))}
        {direction && (
          <g stroke="var(--color-warning)">
            {line(...direction)}
            {arrow(...direction)}
          </g>
        )}
        {d.tool === "Entry and exit" &&
          d.endpoints?.map((p, i) => (
            <Fragment key={i}>
              <circle
                cx={project(p).x}
                cy={project(p).y}
                r={i ? 5 : 9}
                stroke={i ? "var(--color-warning)" : "var(--color-success)"}
              />
              {label(p, i ? "Exit" : "Entry", i ? 20 : -12)}
            </Fragment>
          ))}
      </svg>
    </>
  );
}
