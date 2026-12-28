import { ToolButton } from "../components/ToolButton";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  CircleDot,
  Grid2X2,
  Maximize,
  Minus,
  Moon,
  Plus,
  Route,
  Scissors,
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

export function Surface({
  r,
  k,
  highlight,
}: {
  r: Replay;
  k: number;
  highlight: number | null;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ x: number; y: number; camera: Camera } | null>(null);
  const [{ w, h, dpr }, resize] = useState({ w: 0, h: 0, dpr: 1 });
  const [manual, setManual] = useState<Camera | null>(null);
  const base = useMemo(() => fit(r.bounds, w, h), [r, w, h]);
  const c = manual ?? base;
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
      resize({
        w: canvas.clientWidth,
        h: canvas.clientHeight,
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
  }, [dpr]);
  useEffect(() => {
    const canvas = ref.current!;
    function wheel(e: WheelEvent) {
      e.preventDefault();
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
  }, [base, w, h]);
  useLayoutEffect(() => {
    if (!w || !h) return;
    const ctx = ref.current!.getContext("2d")!;
    const last = cache.current;
    const reuse =
      last &&
      last.c === c &&
      last.layers === layers &&
      last.w === w &&
      last.h === h &&
      last.dpr === dpr &&
      last.k <= k;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!reuse) ctx.clearRect(0, 0, w, h);
    const start = performance.now();
    draw(ctx, r, reuse ? last.k : 0, k, c, w, h, layers);
    if (import.meta.env.DEV) {
      performance.clearMeasures("viewer.draw");
      performance.measure("viewer.draw", { start, detail: { k } });
    }
    cache.current = { c, layers, k, w, h, dpr };
  }, [c, layers, r, k, w, h, dpr]);
  const needle = screen({ x: r.x[k]!, y: r.y[k]! }, c, w, h);
  const origin = screen({ x: 0, y: 0 }, c, w, h);
  const mm = increment(c.scale),
    unit = mm * c.scale;
  const controls = [
    ["travel", "Travel", Route],
    ["points", "Points", CircleDot],
    ["events", "Events", Scissors],
    ["grid", "Grid", Grid2X2],
  ] as const;
  return (
    <div className={"surface" + (light ? " light" : "")}>
      <canvas
        ref={ref}
        aria-label={r.name + " stitch preview"}
        width={Math.round(w * dpr)}
        height={Math.round(h * dpr)}
        style={
          grid
            ? {
                backgroundSize: unit + "px " + unit + "px",
                backgroundPosition:
                  (origin.x % unit) + "px " + (origin.y % unit) + "px",
              }
            : { backgroundImage: "none" }
        }
        onPointerDown={(e) => {
          if (e.button === 0) {
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = { x: e.clientX, y: e.clientY, camera: c };
          }
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
          setManual({
            ...d.camera,
            x: d.camera.x - (e.clientX - d.x) / d.camera.scale,
            y: d.camera.y + (e.clientY - d.y) / d.camera.scale,
          });
        }}
        onLostPointerCapture={() => {
          drag.current = null;
        }}
      />
      <span
        className={
          events && ["TRIM", "STOP", "COLOR_CHANGE"].includes(r.kind[k]!)
            ? "needle event"
            : "needle"
        }
        style={{ left: needle.x, top: needle.y }}
      />
      <div className="tools">
        <div className="cluster">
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
          <ToolButton label="Fit design" onClick={() => setManual(null)}>
            <Maximize />
            <span className="caption">Fit</span>
          </ToolButton>
        </div>
        <div className="cluster">
          {controls.map(([key, label, Icon]) => (
            <ToolButton
              key={key}
              aria-pressed={switches[key]}
              label={label}
              onClick={() =>
                setSwitches({ ...switches, [key]: !switches[key] })
              }
            >
              <Icon />
              <span className="caption">{label}</span>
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
      <div className="scale">
        <span style={{ width: unit }} />
        {Number(mm.toPrecision(4))} mm
      </div>
      {travel && (
        <div className="legend">
          <span>Detached jump</span>
          <span>Possible float</span>
        </div>
      )}
    </div>
  );
}
