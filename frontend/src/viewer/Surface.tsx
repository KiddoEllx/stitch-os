import { ToolButton } from "../components/ToolButton";
import {
  memo,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  CircleDot,
  Grid2X2,
  Maximize,
  Minus,
  Moon,
  MousePointer2,
  Hand,
  PenTool,
  Spline,
  Plus,
  Route,
  Scissors,
  ScanSearch,
  Sun,
} from "lucide-react";
import {
  draw,
  fit,
  increment,
  screen,
  world,
  zoom,
  type Camera,
  type Layers,
} from "./draw";
import type { Replay } from "./replay";
import { visibleBounds, type ViewMode } from "./outlines";
import { imageBounds, paintReference, type Reference } from "./reference";
import type { ImageTool } from "./ImageEditor";
import { ImageFrame } from "./ImageFrame";
import { useCanvasPointer } from "./useCanvasPointer";
import type { Selection } from "./useSelection";
import { SelectionFrame } from "./SelectionFrame";
import type { Paths, PathTool } from "./usePaths";
import { PathOptions, PathOverlay } from "./PathTools";
import { digitTools, type DigitTool } from "./useDigitize";
import { DigitizeOptions, DigitizeOverlay } from "./DigitizeTools";
import { shapeTools, type ShapeTool } from "./shapes";
import { defaults, gridPixels, type Guide, type Axis } from "./precision";
import { PrecisionControls } from "./PrecisionControls";
import { PrecisionOverlay } from "./PrecisionOverlay";
import { hint, useCommands } from "./shortcuts";

const Outlines = memo(function Outlines({
  r,
  highlight,
  both,
  selected,
  transform,
  hidden,
}: {
  r: Replay;
  highlight: number | null;
  both: boolean;
  selected: string[];
  transform?: string;
  hidden?: string;
}) {
  return r.design?.paths.map(({ thread, d, target }, i) => {
    if (hidden && target?.object_id === hidden) return null;
    const chosen = target && selected.includes(target.object_id);
    const { red, green, blue } = r.threads[thread]!.color;
    const dark = Math.max(red, green, blue) < 100;
    return (
      <g
        key={i}
        transform={chosen ? transform : undefined}
        className={chosen ? "chosen" : undefined}
        opacity={chosen || highlight === null || thread === highlight ? 1 : 0.2}
      >
        <path
          d={d}
          className="outline-edge"
          stroke={dark ? "var(--color-paper)" : "var(--color-ink)"}
        />
        <path
          d={d}
          stroke={r.colors[thread]}
          strokeWidth={both ? 2.25 : 1.75}
        />
      </g>
    );
  });
});

export function Surface({
  r,
  k,
  highlight,
  mode,
  changeMode,
  selection,
  paths,
  activate,
  busy,
  pending,
  history,
  reference,
  processed,
  imageTool,
  importControl,
}: {
  reference?: Reference;
  processed?: ImageBitmap;
  imageTool?: ImageTool;
  importControl?: React.ReactNode;
  history?: React.ReactNode;
  r: Replay;
  k: number;
  highlight: number | null;
  mode: ViewMode;
  changeMode: (mode: ViewMode) => void;
  selection: Selection;
  paths: Paths;
  activate: (tool: "Select" | "Pan" | PathTool) => void;
  busy: boolean;
  pending: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [{ w, h, dpr }, resize] = useState({ w: 0, h: 0, dpr: 1 });
  const [manual, setManual] = useState<Camera | null>(null);
  const background = imageTool?.draft.mode === "Background Removal";
  const colors =
    imageTool?.draft.mode === "Color Quantization" ||
    imageTool?.draft.mode === "Color Separation";
  const checker = background || colors;
  const visible = mode !== "Stitches" && (!!imageTool || reference?.visible);
  const image = useMemo(() => {
    if (!visible || !reference) return;
    return checker ? { ...reference, opacity: 100 } : reference;
  }, [visible, reference, checker]);
  const base = useMemo(() => {
    const geometry = visibleBounds(r.bounds, r.design?.bounds, mode);
    if (image) {
      const bounds = imageBounds(image);
      return fit(r.n ? visibleBounds(geometry, bounds, "Both") : bounds, w, h);
    }
    return r.n
      ? fit(geometry, w, h)
      : {
          x: 0,
          y: 0,
          scale: Math.max(1, Math.floor(Math.min(w / 100, h / 70))),
        };
  }, [r, mode, w, h, image]);
  const c = manual ?? base;
  const [settings, set] = useState(defaults);
  const [guides, setGuides] = useState<Guide[]>([]);
  const nextGuide = useRef(1);
  const guideControls = {
    guides,
    setGuides,
    add(axis: Axis, value: number) {
      const id = nextGuide.current++;
      setGuides((prev) => [...prev, { axis, value, id }]);
    },
  };
  const editable = !imageTool && mode !== "Stitches" && !!r.source;
  const { handlers, armed, arm, box, cursor, dragging, feedback } =
    useCanvasPointer(
      c,
      w,
      h,
      base.scale,
      setManual,
      selection,
      paths,
      busy,
      settings,
      guides,
      editable ? r.source?.design.layers : undefined,
      imageTool,
    );
  const { draft } = selection;
  const editing = !!draft || !!paths.draft;
  const ready = !busy && !editing && !dragging;
  const canSelect = ready && editable && selection.available;
  const canPen = ready && editable && !!paths.layer;
  const canEditNodes = ready && editable && paths.hasPaths;
  function chooseTool(tool: "Select" | "Pen" | "Edit Nodes") {
    arm(false);
    activate(tool);
  }
  const fitDesign = () => setManual(null);
  useCommands({
    fit: ready && fitDesign,
    select: canSelect && (() => chooseTool("Select")),
    pen: canPen && (() => chooseTool("Pen")),
    nodes: canEditNodes && (() => chooseTool("Edit Nodes")),
  });
  const stitches = !!r.n && mode !== "Design outlines" && !editing;
  const drawingBox = !!box;
  const [switches, setSwitches] = useState({
    grid: false,
    points: false,
    events: false,
    travel: false,
    light: false,
  });
  const { grid, points, events, travel, light } = switches;
  const layers = useMemo(
    () => ({ points, travel, events, highlight }),
    [points, travel, events, highlight],
  );
  const cache = useRef<{
    replay: Replay;
    image?: Reference;
    processed?: ImageBitmap;
    c: Camera;
    layers: Layers;
    k: number;
    w: number;
    h: number;
    dpr: number;
  }>(null);
  useLayoutEffect(() => {
    const canvas = ref.current!;
    function update() {
      const rect = canvas.getBoundingClientRect();
      resize({
        w: rect.width,
        h: rect.height,
        dpr: window.devicePixelRatio || 1,
      });
    }
    update();
    const observer = new ResizeObserver(update);
    observer.observe(canvas);
    window.addEventListener("resize", update);
    const resolution = matchMedia("(resolution: " + dpr + "dppx)");
    resolution.addEventListener("change", update);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", update);
      resolution.removeEventListener("change", update);
    };
  }, [dpr, settings.rulers]);
  useEffect(() => {
    const canvas = ref.current!;
    function wheel(e: WheelEvent) {
      e.preventDefault();
      if (drawingBox || draft || dragging) return;
      const rect = canvas.getBoundingClientRect();
      const pointer = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      setManual((prev) =>
        zoom(
          prev ?? base,
          world(pointer, prev ?? base, w, h),
          Math.exp(-e.deltaY * 0.002),
          base.scale,
        ),
      );
    }
    canvas.addEventListener("wheel", wheel, { passive: false });
    return () => canvas.removeEventListener("wheel", wheel);
  }, [base, w, h, drawingBox, draft, dragging]);
  useLayoutEffect(() => {
    if (!w || !h) return;
    const canvas = ref.current!;
    const ctx = canvas.getContext("2d")!;
    // Only the backing bitmap has integer dimensions. Keep subpixel CSS
    // dimensions for the camera, SVG, pointer and needle.
    ctx.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0);
    ctx.imageSmoothingEnabled = !checker;
    if (!stitches) {
      ctx.clearRect(0, 0, w, h);
      if (image) paintReference(ctx, image, c, w, h, processed);
      cache.current = null;
      return;
    }
    const last = cache.current;
    const reuse =
      last &&
      last.replay === r &&
      last.image === image &&
      last.processed === processed &&
      last.c === c &&
      last.layers === layers &&
      last.w === w &&
      last.h === h &&
      last.dpr === dpr &&
      last.k <= k;
    if (!reuse) {
      ctx.clearRect(0, 0, w, h);
      if (image) paintReference(ctx, image, c, w, h, processed);
    }
    const start = performance.now();
    draw(ctx, r, reuse ? last.k : 0, k, c, w, h, layers);
    if (import.meta.env.DEV) {
      performance.clearMeasures("viewer.draw");
      performance.measure("viewer.draw", { start, detail: { k } });
    }
    cache.current = { replay: r, image, processed, c, layers, k, w, h, dpr };
  }, [c, layers, r, k, w, h, dpr, stitches, image, processed, checker]);
  const origin = screen({ x: 0, y: 0 }, c, w, h);
  const needle = stitches
    ? screen({ x: r.x[k]!, y: r.y[k]! }, c, w, h)
    : origin;
  const mm = increment(c.scale),
    unit = mm * c.scale;
  const step = gridPixels(settings.spacing, c.scale);
  function gridLine(direction: string, origin: number) {
    const offset = origin % step;
    const start = offset > 0 ? offset - step : offset;
    return (
      "repeating-linear-gradient(to " +
      direction +
      ",var(--grid) " +
      start +
      "px " +
      (start + 1) +
      "px, transparent " +
      (start + 1) +
      "px " +
      (start + step) +
      "px)"
    );
  }
  const controls = [
    ["travel", "Travel", Route],
    ["points", "Points", CircleDot],
    ["events", "Events", Scissors],
    ["grid", "Grid", Grid2X2],
  ] as const;
  return (
    <>
      <div className="view-bar">
        {history}
        {importControl}
        <PrecisionControls
          {...guideControls}
          settings={settings}
          set={set}
          editable={editable}
        />
        <div role="group" aria-label="Canvas view">
          {(["Stitches", "Design outlines", "Both"] as const).map((view) => (
            <button
              key={view}
              aria-pressed={mode === view}
              disabled={
                busy ||
                editing ||
                (imageTool && view === "Stitches") ||
                (!r.n && view === "Stitches") ||
                (!r.design && view !== "Stitches")
              }
              onClick={() => changeMode(view)}
            >
              {view}
            </button>
          ))}
        </div>
        {!r.design && (
          <span className="sub">No visible source paths available</span>
        )}
        {!imageTool &&
          mode !== "Stitches" &&
          (selection.available || paths.layer) && (
            <div role="group" aria-label="Canvas tool">
              <button
                aria-pressed={!selection.active && !armed && !paths.tool}
                disabled={busy || editing}
                onClick={() => {
                  arm(false);
                  activate("Pan");
                }}
              >
                <Hand />
                Pan
              </button>
              <button
                {...hint("select")}
                aria-pressed={selection.active && !armed}
                disabled={!canSelect}
                onClick={() => chooseTool("Select")}
              >
                <MousePointer2 />
                Select
              </button>
              {(["Pen", "Edit Nodes"] as const).map((tool) => (
                <button
                  key={tool}
                  aria-pressed={paths.tool === tool && !armed}
                  {...hint(tool === "Pen" ? "pen" : "nodes")}
                  disabled={tool === "Pen" ? !canPen : !canEditNodes}
                  onClick={() => chooseTool(tool)}
                >
                  {tool === "Pen" ? <PenTool /> : <Spline />}
                  {tool}
                </button>
              ))}
              <select
                className="shape-menu"
                aria-label="Shapes"
                value={paths.shape ?? ""}
                disabled={busy || editing || !paths.layer}
                onChange={(e) => {
                  arm(false);
                  activate(e.target.value as ShapeTool);
                }}
              >
                <option value="" disabled hidden>
                  Shapes
                </option>
                {shapeTools.map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
              <select
                className="shape-menu"
                aria-label="Digitize"
                value={paths.digit.tool ?? ""}
                disabled={busy || editing || !editable}
                onChange={(e) => {
                  arm(false);
                  activate(e.target.value as DigitTool);
                  e.target.blur();
                }}
              >
                <option value="" disabled hidden>
                  Digitize
                </option>
                {digitTools.map((name) => {
                  const reason = paths.digit.reason(name);
                  return (
                    <option key={name} value={name} disabled={!!reason}>
                      {name}
                      {reason ? " · " + reason : ""}
                    </option>
                  );
                })}
              </select>
            </div>
          )}
        {mode !== "Stitches" &&
          r.design &&
          !selection.available &&
          !paths.layer && (
            <span className="sub">
              {r.source
                ? r.n
                  ? "All visible objects are locked · Show, unlock or create a layer in Layers"
                  : "Show, unlock or create a drawing layer in Layers"
                : "Read-only · Missing regeneration settings"}
            </span>
          )}
        {mode === "Both" && selection.available && (
          <span className="sub outline-key">Design outlines</span>
        )}
        <span className="cursor-mm" dir="ltr">
          Cursor
          <b>X {cursor ? cursor.x.toFixed(3) : "—"}</b>
          <b>Y {cursor ? cursor.y.toFixed(3) : "—"}</b> mm
        </span>
        {imageTool ? (
          <span className="sub">
            {background
              ? "Pick background · Middle-drag to pan · Esc cancels"
              : colors || imageTool.draft.mode === "Enhance"
                ? "Edit Image · Drag to pan · Esc cancels"
                : "Edit Image · Drag outside or middle-drag to pan · Esc cancels"}
          </span>
        ) : paths.digit.tool ? (
          <DigitizeOptions
            paths={paths}
            r={r}
            cursor={cursor}
            busy={busy || dragging}
          />
        ) : (
          paths.tool && (
            <PathOptions paths={paths} r={r} busy={busy || dragging} />
          )
        )}
      </div>
      <div className="tools" role="group" aria-label="View controls">
        <div className="cluster" role="group" aria-label="Zoom">
          <ToolButton
            label="Zoom out"
            className="icon"
            disabled={c.scale <= base.scale / 10}
            onClick={() => setManual(zoom(c, c, 1 / 1.4, base.scale))}
          >
            <Minus />
          </ToolButton>
          <span title="Zoom relative to fit">
            {Math.round((c.scale / base.scale) * 100)}%
          </span>
          <ToolButton
            label="Zoom in"
            className="icon"
            disabled={c.scale >= base.scale * 256}
            onClick={() => setManual(zoom(c, c, 1.4, base.scale))}
          >
            <Plus />
          </ToolButton>
          <ToolButton
            label="Fit design"
            {...hint("fit")}
            className="icon"
            aria-pressed={manual === null}
            onClick={fitDesign}
          >
            <Maximize />
          </ToolButton>
          <ToolButton
            label="Zoom area"
            className="icon"
            disabled={!!imageTool}
            aria-pressed={armed}
            onClick={() => arm(!armed)}
          >
            <ScanSearch />
          </ToolButton>
        </div>
        <div className="cluster" role="group" aria-label="Visibility">
          {controls.map(([key, label, Icon]) => (
            <ToolButton
              key={key}
              aria-pressed={switches[key]}
              disabled={!stitches && key !== "grid"}
              label={label}
              className="icon"
              onClick={() =>
                setSwitches({ ...switches, [key]: !switches[key] })
              }
            >
              <Icon />
            </ToolButton>
          ))}
          <ToolButton
            label="Light surface"
            className="icon"
            aria-pressed={light}
            onClick={() => setSwitches({ ...switches, light: !light })}
          >
            {light ? <Moon /> : <Sun />}
          </ToolButton>
        </div>
      </div>
      <div className={"surface" + (light ? " light" : "")}>
        <div className={"canvas-viewport" + (settings.rulers ? " ruled" : "")}>
          {checker && <ImageFrame {...imageTool.draft} c={c} w={w} h={h} />}
          <canvas
            ref={ref}
            tabIndex={0}
            className={
              imageTool
                ? background
                  ? "pick-background"
                  : colors
                    ? "quantizing"
                    : imageTool.draft.mode === "Enhance"
                      ? undefined
                      : "image-pointer"
                : armed || box
                  ? "zoom-area"
                  : paths.tool === "Pen" || paths.shape
                    ? "pen-tool"
                    : selection.active || paths.tool
                      ? "select-tool"
                      : undefined
            }
            aria-label={
              r.name +
              (mode === "Stitches"
                ? " stitch preview"
                : mode === "Both"
                  ? " stitch and outline preview"
                  : " design outlines")
            }
            width={Math.round(w * dpr)}
            height={Math.round(h * dpr)}
            style={
              grid && Number.isFinite(step)
                ? {
                    backgroundImage:
                      gridLine("right", origin.x) +
                      "," +
                      gridLine("bottom", origin.y),
                  }
                : { backgroundImage: "none" }
            }
            {...handlers}
          />
          {mode !== "Stitches" && (
            <svg
              className={mode === "Both" ? "outlines both" : "outlines"}
              aria-hidden="true"
            >
              <g
                transform={`translate(${origin.x} ${origin.y}) scale(${c.scale} ${-c.scale})`}
              >
                <Outlines
                  r={r}
                  highlight={highlight}
                  both={mode === "Both"}
                  selected={imageTool ? [] : selection.ids}
                  hidden={paths.draft?.id}
                  transform={
                    draft ? `matrix(${draft.matrix.join(" ")})` : undefined
                  }
                />
              </g>
            </svg>
          )}
          {imageTool?.draft.mode === "Color Separation" &&
            imageTool.trace.path && (
              <svg className="outlines trace" aria-hidden="true">
                <g
                  transform={`translate(${origin.x} ${origin.y}) scale(${c.scale} ${-c.scale})`}
                >
                  <path
                    className="outline-edge"
                    style={{ strokeWidth: 4 / c.scale }}
                    d={imageTool.trace.path}
                  />
                  <path
                    style={{ strokeWidth: 2 / c.scale }}
                    d={imageTool.trace.path}
                  />
                </g>
              </svg>
            )}
          {imageTool ? (
            !checker &&
            imageTool.draft.mode !== "Enhance" && (
              <ImageFrame {...imageTool.draft} c={c} w={w} h={h} />
            )
          ) : paths.digit.tool ? (
            <DigitizeOverlay
              paths={paths}
              c={c}
              w={w}
              h={h}
              cursor={dragging || armed || busy ? null : cursor}
            />
          ) : (
            paths.tool && (
              <PathOverlay
                paths={paths}
                c={c}
                w={w}
                h={h}
                cursor={cursor}
                dragging={dragging || armed || busy}
              />
            )
          )}
          {!imageTool && selection.active && selection.bounds && (
            <SelectionFrame
              bounds={selection.bounds}
              camera={c}
              w={w}
              h={h}
              matrix={draft?.matrix}
            />
          )}
          {editing && (
            <span className="edit-status" role="status">
              {pending
                ? "Rebuilding stitches…"
                : draft
                  ? "Transform preview"
                  : (paths.draft?.shape?.dimensions ?? "Path preview")}{" "}
              · Esc cancels
            </span>
          )}
          {stitches && (
            <span
              className={
                events && ["TRIM", "STOP", "COLOR_CHANGE"].includes(r.kind[k]!)
                  ? "needle event"
                  : "needle"
              }
              style={{ left: needle.x, top: needle.y }}
            />
          )}
          {box && (
            <div
              className="zoom-box"
              style={{
                left: Math.min(box.start.x, box.end.x),
                top: Math.min(box.start.y, box.end.y),
                width: Math.abs(box.start.x - box.end.x),
                height: Math.abs(box.start.y - box.end.y),
              }}
            />
          )}
          <div className="scale">
            <span style={{ width: unit }} />
            {Number(mm.toPrecision(4))} mm
          </div>
          {stitches && travel && (
            <div className="legend">
              <span>Detached jump</span>
              <span>Possible float</span>
            </div>
          )}
          <PrecisionOverlay
            {...guideControls}
            canvas={ref}
            c={c}
            w={w}
            h={h}
            rulers={settings.rulers}
            cursor={cursor}
            feedback={feedback}
          />
        </div>
      </div>
    </>
  );
}
