import { makeShape, type ShapeTool } from "./shapes";
import type { Paths } from "./usePaths";

export function ShapePanel({
  paths,
  shape,
  disabled,
}: {
  paths: Paths;
  shape: ShapeTool;
  disabled: boolean;
}) {
  const { values, setValues } = paths;
  const radial = shape === "Polygon" || shape === "Star";
  const origin = radial ? "Center" : shape === "Line" ? "Start" : "Min";
  const live = paths.draft?.shape;
  const result = paths.draft ?? makeShape(shape, values);
  function field(key: keyof typeof values, label: string) {
    const count = key === "tips" || key === "sides";
    return (
      <label>
        {label}
        <input
          name={key}
          type="number"
          required
          step={count ? 1 : "any"}
          min={count ? 3 : undefined}
          max={count ? 64 : undefined}
          disabled={disabled}
          value={
            live
              ? Number(live.values[key].toFixed(6))
              : Number.isFinite(values[key])
                ? values[key]
                : ""
          }
          onChange={(e) =>
            setValues({ ...values, [key]: e.target.valueAsNumber })
          }
        />
      </label>
    );
  }
  return (
    <div className="transform-panel">
      <h3>
        {shape} <span>mm</span>
      </h3>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!disabled) paths.createShape();
        }}
      >
        {field("x", origin + " X (mm)")}
        {field("y", origin + " Y (mm)")}
        {radial ? (
          <>
            {field("radius", "Outer radius (mm)")}
            {field("angle", "Tip angle (°)")}
            {shape === "Star" ? (
              <>
                {field("tips", "Tips (3–64)")}
                {field("ratio", "Inner ratio")}
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() =>
                    setValues({
                      ...values,
                      tips: 8,
                      ratio: Math.SQRT2 / (2 * Math.cos(Math.PI / 8)),
                    })
                  }
                >
                  Moroccan · 8 tips
                </button>
              </>
            ) : (
              field("sides", "Sides (3–64)")
            )}
          </>
        ) : shape === "Line" ? (
          <>
            {field("endX", "End X (mm)")}
            {field("endY", "End Y (mm)")}
          </>
        ) : shape === "Circle" ? (
          field("diameter", "Diameter (mm)")
        ) : (
          <>
            {field("width", "Width (mm)")}
            {field("height", "Height (mm)")}
            {shape === "Rounded rectangle" &&
              field("corner", "Corner radius (mm)")}
          </>
        )}
        <button
          className="primary"
          type="submit"
          disabled={disabled || !paths.validPitch || typeof result === "string"}
        >
          Create shape
        </button>
      </form>
      <div className="sub">
        {typeof result === "string" ? result : result.shape?.dimensions}
        {shape === "Rounded rectangle" &&
          " · Radius capped at half the shorter side."}
      </div>
    </div>
  );
}
