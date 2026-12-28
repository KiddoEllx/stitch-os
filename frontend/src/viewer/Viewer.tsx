import { ToolButton } from "../components/ToolButton";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  FolderOpen,
  Download,
  PanelRight,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  X,
} from "lucide-react";
import { Surface } from "./Surface";
import { ExportDialog } from "./ExportDialog";
import {
  advance,
  sourceAt,
  stepStitch,
  togglePlay,
  type Replay,
} from "./replay";
import { load, type Input, type Loaded } from "./load";
import "./viewer.css";

export function Viewer() {
  const file = useRef<HTMLInputElement>(null);
  const [request, setRequest] = useState<{ input: Input; id: number } | null>({
    input: "motif",
    id: 0,
  });
  const [current, setCurrent] = useState<(Loaded & { id: number }) | null>(
    null,
  );
  const [error, setError] = useState("");
  const [exporting, setExporting] = useState(false);
  const [inspect, setInspect] = useState(() => window.innerWidth >= 850);
  const serial = useRef(0);
  function open(input: Input) {
    setExporting(false);
    setError("");
    setRequest({ input, id: ++serial.current });
  }
  useEffect(() => {
    if (!request) return;
    const abort = new AbortController();
    const { signal } = abort;
    Promise.resolve()
      .then(() => {
        signal.throwIfAborted();
        return load(request.input, signal);
      })
      .then((data) => {
        if (signal.aborted) return;
        setCurrent({ ...data, id: request.id });
        setRequest(null);
      })
      .catch((err) => {
        if (signal.aborted) return;
        setError(err instanceof Error ? err.message : String(err));
        setRequest(null);
      });
    return () => abort.abort();
  }, [request]);
  const selected = current
    ? typeof current.input === "string"
      ? current.input
      : "project"
    : "";
  const busy = !!request;
  return (
    <div
      className="viewer"
      onKeyDownCapture={(e) => {
        if (e.key === "Escape" && !exporting) {
          if (busy) setRequest(null);
          else if (error) setError("");
          else e.currentTarget.dataset.hideTips = "true";
        }
      }}
      onFocusCapture={(e) => delete e.currentTarget.dataset.hideTips}
      onPointerOver={(e) => delete e.currentTarget.dataset.hideTips}
    >
      <header>
        <a href="#" className="button tool icon" aria-label="Back to dashboard">
          <ArrowLeft />
          <span className="tip" role="tooltip">
            Back to dashboard
          </span>
        </a>
        <h1>Stitch Viewer</h1>
        <select
          aria-label="Design examples"
          value={selected}
          onChange={(e) => open(e.target.value as "motif" | "hole")}
        >
          {!current && (
            <option value="" disabled>
              Choose example
            </option>
          )}
          {selected === "project" && (
            <option value="project" disabled>
              {current?.replay.name}
            </option>
          )}
          <optgroup label="Examples">
            <option value="motif">Example · Zellige star</option>
            <option value="hole">Example · Protected central hole</option>
          </optgroup>
        </select>
        <input
          type="file"
          accept=".json,application/json"
          hidden
          ref={file}
          aria-label="Project file"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) open(f);
          }}
        />
        <button
          className="open tool"
          aria-label="Open Project JSON"
          onClick={() => file.current?.click()}
        >
          <FolderOpen />
          <span>Open Project JSON</span>
          <span role="tooltip" className="tip">
            Open Project JSON
          </span>
        </button>
        <button
          className="export primary"
          aria-haspopup="dialog"
          disabled={!current || busy}
          onClick={() => setExporting(true)}
        >
          <Download />
          Export DST
        </button>
        <ToolButton
          className="icon"
          label="Inspector"
          aria-pressed={inspect}
          disabled={!current}
          onClick={() => setInspect(!inspect)}
        >
          <PanelRight />
        </ToolButton>
      </header>
      {(error || busy) && (
        <div className="notice" role={error ? "alert" : "status"}>
          <span>
            {error || "Loading preview…"}{" "}
            {current && "Still showing " + current.replay.name + "."}
          </span>
          {busy ? (
            <button onClick={() => setRequest(null)}>Cancel</button>
          ) : (
            <ToolButton
              label="Dismiss error"
              className="icon"
              onClick={() => setError("")}
            >
              <X />
            </ToolButton>
          )}
        </div>
      )}
      {current && (
        <Player
          key={current.id}
          data={current}
          inspect={inspect}
          busy={busy || exporting}
        />
      )}
      {current && exporting && (
        <ExportDialog data={current} close={() => setExporting(false)} />
      )}
    </div>
  );
}

function Player({
  data,
  inspect,
  busy,
}: {
  data: Loaded;
  inspect: boolean;
  busy: boolean;
}) {
  const r = data.replay;
  const [{ k, playing }, setPlayback] = useState({ k: r.n, playing: false });
  const [speed, setSpeed] = useState(100);
  const [highlight, mark] = useState<number | null>(null);
  const seek = useCallback(
    (next: number) =>
      setPlayback({ k: Math.min(r.n, Math.max(0, next)), playing: false }),
    [r.n],
  );
  const toggle = () => setPlayback(togglePlay(r, k, playing));
  useEffect(() => {
    if (!playing || busy) return;
    let id: number,
      last = performance.now(),
      fraction = 0;
    function tick(now: number) {
      fraction += (Math.max(0, Math.min(100, now - last)) * speed) / 1000;
      last = now;
      const steps = Math.floor(fraction);
      fraction -= steps;
      if (steps)
        setPlayback((prev) =>
          prev.playing ? advance(r, prev.k, steps) : prev,
        );
      id = requestAnimationFrame(tick);
    }
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [playing, r, speed, busy]);
  useEffect(() => {
    function keyboard(e: KeyboardEvent) {
      if (
        busy ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        !(e.target instanceof HTMLElement) ||
        e.target.closest("input,select,textarea,[contenteditable]")
      )
        return;
      if (e.key === " " && !e.target.closest("button,a")) {
        if (!e.repeat) setPlayback(togglePlay(r, k, playing));
      } else if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        const dir = e.key === "ArrowRight" ? 1 : -1;
        seek(e.shiftKey ? stepStitch(r, k, dir) : k + dir);
      } else if (e.key === "Home") seek(0);
      else if (e.key === "End") seek(r.n);
      else return;
      e.preventDefault();
    }
    window.addEventListener("keydown", keyboard);
    return () => window.removeEventListener("keydown", keyboard);
  }, [r, k, playing, busy, seek]);
  const buttons = [
    ["Start", SkipBack, 0],
    ["Previous STITCH", ChevronsLeft, stepStitch(r, k, -1)],
    ["Previous command", ChevronLeft, k - 1],
    [playing ? "Pause" : "Play", playing ? Pause : Play, null],
    ["Next command", ChevronRight, k + 1],
    ["Next STITCH", ChevronsRight, stepStitch(r, k, 1)],
    ["End", SkipForward, r.n],
  ] as const;
  return (
    <>
      <div className="workspace">
        <Surface r={r} k={k} highlight={highlight} />
        {inspect && <Inspector r={r} k={k} highlight={highlight} mark={mark} />}
      </div>
      <footer>
        <div className="timeline">
          <label>
            Command{" "}
            <input
              aria-label="Applied commands"
              type="number"
              min={0}
              max={r.n}
              value={k}
              onChange={(e) => seek(Math.trunc(Number(e.target.value)))}
            />{" "}
            / {r.n}
          </label>
          <input
            aria-label="Command timeline"
            type="range"
            min={0}
            max={r.n}
            value={k}
            onChange={(e) => seek(Number(e.target.value))}
          />
          <span>
            Stitches{" "}
            <b>
              {r.stitches[k]} / {r.penetrations.length}
            </b>
          </span>
        </div>
        <div className="transport">
          <span>{r.moves[k]} movements</span>
          <div>
            {buttons.map(([title, Icon, target]) => (
              <ToolButton
                key={title === "Pause" ? "Play" : title}
                label={title}
                className={target === null ? "primary play" : "icon"}
                disabled={
                  busy ||
                  (target !== null &&
                    (target < 0 ||
                      target > r.n ||
                      target === k ||
                      (title === "Next STITCH" &&
                        k >= r.penetrations.at(-1)!) ||
                      (title === "Previous STITCH" && k <= r.penetrations[0]!)))
                }
                onClick={() => (target === null ? toggle() : seek(target))}
              >
                <Icon />
              </ToolButton>
            ))}
          </div>
          <select
            aria-label="Commands per second"
            value={speed}
            onChange={(e) => setSpeed(Number(e.target.value))}
          >
            {[1, 5, 10, 25, 50, 100, 250, 500, 1000, 5000].map((v) => (
              <option key={v} value={v}>
                {v} cmd/s
              </option>
            ))}
          </select>
        </div>
      </footer>
    </>
  );
}

const mm = (n: number) => Number(n.toFixed(3));
function Inspector({
  r,
  k,
  highlight,
  mark,
}: {
  r: Replay;
  k: number;
  highlight: number | null;
  mark: (id: number | null) => void;
}) {
  const b = r.bounds,
    active = r.threads[r.thread[k]!]!,
    block = sourceAt(r, k),
    s = block?.source;
  const rows = [
    ["Stitches", r.penetrations.length],
    ["Jumps", r.jumps],
    ["Trims", r.trims],
    ["Color changes", r.changes],
    ["Stops", r.stops.length],
    ...(r.ties === undefined ? [] : [["Tie stitches", r.ties]]),
    ["Sewn", mm(r.sewn) + " mm"],
    ["Travel", mm(r.travel) + " mm"],
  ];
  return (
    <aside aria-label="Stitch inspector">
      <div>
        <h2 dir="auto" tabIndex={0}>
          {r.name}
        </h2>
        <div className="sub">
          {mm(b.right - b.left)} × {mm(b.top - b.bottom)} mm · Rev {r.revision}
        </div>
        {r.diagnostics.map((d, i) => (
          <p key={i}>
            {d.code} · {d.message}
          </p>
        ))}
      </div>
      <div>
        <h3>
          Current command <strong>{r.kind[k]}</strong>
        </h3>
        <div className="coords">
          <span>X {mm(r.x[k]!)}</span> <span>Y {mm(r.y[k]!)} mm</span>
        </div>
        <div className="active">
          <i
            className="swatch"
            style={{ background: r.colors[r.thread[k]!] }}
          />
          <span>
            Active <bdi>{active.id}</bdi> ·{" "}
            {r.attached[k] ? "Attached" : "Detached"}
          </span>
          {r.kind[k] === "JUMP" && !!r.attached[k] && " · Possible float"}
        </div>
        {s && (
          <div className="sub">
            {block.role} · {s.object_id}
            {s.row_id != null && " · Row " + s.row_id}
            {s.interval_id != null && " · Interval " + s.interval_id}
          </div>
        )}
      </div>
      <div>
        <h3>
          Threads <span>{r.threads.length}</span>
        </h3>
        <div className="palette">
          {r.threads.map((t, i) => (
            <button
              key={t.id}
              aria-current={i === r.thread[k] ? "true" : undefined}
              aria-label={"Highlight " + t.name + " (" + t.id + ")"}
              aria-pressed={highlight === i}
              onClick={() => mark(highlight === i ? null : i)}
            >
              <i className="swatch" style={{ background: r.colors[i] }} />
              <span dir="auto">{t.name}</span>
              <small>
                <bdi>{t.id}</bdi>
              </small>
              {i === r.thread[k] && <span className="current">Active</span>}
              {highlight === i && <Check aria-hidden="true" />}
            </button>
          ))}
        </div>
      </div>
      <div>
        <h3>Plan totals</h3>
        {rows.map(([name, value]) => (
          <div className="metric" key={name}>
            {name}
            <b>{value}</b>
          </div>
        ))}
      </div>
    </aside>
  );
}
