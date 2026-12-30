import type { Bounds, Point, Replay } from "./replay";

export interface Camera {
  x: number;
  y: number;
  scale: number;
}
export interface Layers {
  travel: boolean;
  points: boolean;
  events: boolean;
  highlight: number | null;
}

export function fit(b: Bounds, w: number, h: number): Camera {
  const x = (b.left + b.right) / 2,
    y = (b.bottom + b.top) / 2;
  const sx =
    b.right === b.left ? Infinity : Math.max(1, w - 88) / (b.right - b.left);
  const sy =
    b.top === b.bottom ? Infinity : Math.max(1, h - 112) / (b.top - b.bottom);
  return { x, y, scale: Math.min(1e9, sx, sy) };
}
const screenX = (x: number, c: Camera, w: number) =>
  w / 2 + (x - c.x) * c.scale;
const screenY = (y: number, c: Camera, h: number) =>
  h / 2 - (y - c.y) * c.scale;
export function screen(p: Point, c: Camera, w: number, h: number): Point {
  return { x: screenX(p.x, c, w), y: screenY(p.y, c, h) };
}
export function world(p: Point, c: Camera, w: number, h: number): Point {
  return { x: c.x + (p.x - w / 2) / c.scale, y: c.y - (p.y - h / 2) / c.scale };
}
export function zoom(
  c: Camera,
  anchor: Point,
  factor: number,
  base: number,
): Camera {
  const scale = Math.max(base / 10, Math.min(base * 256, c.scale * factor));
  return {
    scale,
    x: anchor.x + ((c.x - anchor.x) * c.scale) / scale,
    y: anchor.y + ((c.y - anchor.y) * c.scale) / scale,
  };
}
export function increment(scale: number) {
  const target = 44 / scale;
  const power = 10 ** Math.floor(Math.log10(target));
  return [1, 2, 5, 10].find((n) => n * power >= target)! * power;
}

export function zoomArea(
  start: Point,
  end: Point,
  c: Camera,
  w: number,
  h: number,
  base: number,
) {
  const dx = Math.abs(start.x - end.x),
    dy = Math.abs(start.y - end.y);
  if (dx < 8 || dy < 8) return null;
  const center = world(
    { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 },
    c,
    w,
    h,
  );
  const scale = Math.min(base * 256, c.scale * Math.min(w / dx, h / dy));
  return { ...center, scale };
}

export function draw(
  ctx: CanvasRenderingContext2D,
  r: Replay,
  from: number,
  to: number,
  c: Camera,
  w: number,
  h: number,
  layers: Layers,
) {
  const sx = (i: number) => screenX(r.x[i]!, c, w);
  const sy = (i: number) => screenY(r.y[i]!, c, h);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  // Only batch uninterrupted runs. Every control ends the current path.
  for (let k = from + 1; k <= to; k++) {
    const kind = r.kind[k],
      id = r.thread[k]!;
    ctx.globalAlpha =
      layers.highlight === null || layers.highlight === id ? 1 : 0.15;
    const color = r.colors[id]!;
    if (kind === "STITCH") {
      const start = k;
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.65;
      ctx.beginPath();
      ctx.moveTo(sx(k - 1), sy(k - 1));
      for (;;) {
        ctx.lineTo(sx(k), sy(k));
        if (k === to || k - start >= 1023 || r.kind[k + 1] !== "STITCH") break;
        k++;
      }
      ctx.stroke();
      if (layers.points) {
        ctx.fillStyle = color;
        ctx.strokeStyle = "#1b1a25";
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let i = start; i <= k; i++) {
          ctx.moveTo(sx(i) + 2.7, sy(i));
          ctx.arc(sx(i), sy(i), 2.7, 0, 2 * Math.PI);
        }
        ctx.fill();
        ctx.stroke();
      }
    } else if (kind === "JUMP" && layers.travel) {
      ctx.strokeStyle = r.attached[k - 1] ? "#ff983c" : "#a984ff";
      ctx.lineWidth = 1.6;
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.moveTo(sx(k - 1), sy(k - 1));
      ctx.lineTo(sx(k), sy(k));
      ctx.stroke();
      ctx.setLineDash([]);
    } else if (
      layers.events &&
      (kind === "TRIM" || kind === "STOP" || kind === "COLOR_CHANGE")
    ) {
      const x = sx(k),
        y = sy(k);
      ctx.beginPath();
      if (kind === "TRIM") {
        ctx.moveTo(x - 4, y - 4);
        ctx.lineTo(x + 4, y + 4);
        ctx.moveTo(x + 4, y - 4);
        ctx.lineTo(x - 4, y + 4);
      } else if (kind === "STOP") {
        ctx.rect(x - 5, y - 5, 10, 10);
      } else ctx.arc(x, y, 5, 0, 2 * Math.PI);
      ctx.lineWidth = 4;
      ctx.strokeStyle = "#171724";
      ctx.stroke();
      ctx.lineWidth = 2;
      ctx.strokeStyle =
        kind === "COLOR_CHANGE"
          ? color
          : kind === "STOP"
            ? "#ffd764"
            : "#ff8598";
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
}
