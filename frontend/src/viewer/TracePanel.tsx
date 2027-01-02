import { Palette, Spline } from "lucide-react";
import type { ImageTool } from "./ImageEditor";
import { traceLimits, type TraceField } from "./trace";

const plural = (n: number, one: string, many = one + "s") =>
  `${n.toLocaleString()} ${n === 1 ? one : many}`;

export function TracePanel({ tool }: { tool: ImageTool }) {
  const { draft, set, enhancement, trace } = tool;
  const { image } = draft;
  const { palette } = enhancement;
  if (!image.distinctColors)
    return (
      <>
        <h4>Trace color</h4>
        <p>
          This image uses the earlier color rule, which can give different
          shapes the same color. Tracing would then join them. Switch to the new
          rule with Keep different colors apart in Color Quantization. Hidden
          colors may reappear.
        </p>
        <button
          title="Opens Color Quantization without changing the image"
          onClick={() => set({ image, mode: "Color Quantization" })}
        >
          <Palette /> Use new color rule…
        </button>
      </>
    );
  const { settings, valid } = trace;
  const color =
    settings.color && palette?.includes(settings.color) ? settings.color : "";
  function field(key: TraceField, label: string, step: number) {
    const id = "trace-" + key;
    return (
      <label htmlFor={id}>
        {label}
        <input
          id={id}
          type="number"
          min="0"
          max={traceLimits[key]}
          step={step}
          required
          aria-invalid={!valid[key]}
          value={settings[key]}
          onChange={(e) => trace.set({ ...settings, [key]: e.target.value })}
        />
      </label>
    );
  }
  const problem = !valid.minArea
    ? `Enter a smallest area from 0 to ${traceLimits.minArea.toLocaleString()} mm².`
    : !valid.tolerance
      ? `Enter a simplification from 0 to ${traceLimits.tolerance} mm.`
      : trace.error;
  const result = trace.trace;
  return (
    <>
      <h4>
        Trace color <span>Preview only</span>
      </h4>
      <p>
        Outlines one color at full source resolution. This adds nothing to the
        design and is not saved.
      </p>
      <div className="trace-color">
        <span
          className="layer-color"
          style={{ backgroundColor: color || undefined }}
        />
        <select
          aria-label="Color to trace"
          value={color}
          onChange={(e) =>
            trace.set({ ...settings, color: e.target.value || undefined })
          }
        >
          <option value="">Choose a color</option>
          {palette?.map((hex) => (
            <option key={hex}>{hex}</option>
          ))}
        </select>
      </div>
      <div className="image-fields">
        {field("minArea", "Smallest area (mm²)", 0.5)}
        {field("tolerance", "Simplification (mm)", 0.05)}
      </div>
      <button
        disabled={
          !color ||
          !trace.run ||
          trace.pending ||
          enhancement.pending ||
          enhancement.error
        }
        onClick={() => void trace.run?.()}
      >
        <Spline /> Trace color
      </button>
      {problem && <div role="alert">{problem}</div>}
      <div className="trace-result" role="status">
        {trace.pending && "Tracing…"}
        {result && (
          <>
            <b>
              {plural(result.areas.length, "area")} ·{" "}
              {plural(result.holes, "hole")} · {plural(result.points, "point")}
            </b>
            <span>
              {result.ignored
                ? `${plural(result.ignored, "smaller area")} ignored`
                : "No areas ignored"}
            </span>
            {result.faint > 0 && (
              <span>
                {plural(result.faint, "pixel")} less than half opaque left out
              </span>
            )}
            {result.filled > 0 && (
              <span>{plural(result.filled, "tiny hole")} filled</span>
            )}
            {result.repaired > 0 && (
              <span>
                {plural(result.repaired, "section")} simplified less, so that no
                boundaries cross
              </span>
            )}
          </>
        )}
      </div>
    </>
  );
}
