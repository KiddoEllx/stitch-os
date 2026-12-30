import { FlipHorizontal2, FlipVertical2 } from "lucide-react";
import { cancelField } from "./shortcuts";
import { center, rotateAt, scaleAt } from "./selection";
import type { Selection } from "./useSelection";

export function TransformPanel({
  selection,
  disabled,
}: {
  selection: Selection;
  disabled: boolean;
}) {
  const { bounds: b, ids, apply } = selection;
  if (!b)
    return (
      <div>
        <h3>Select objects</h3>
        <div className="sub">
          Click a contour or fill. Shift-click to toggle. Drag around whole
          objects to select a group.
        </div>
      </div>
    );
  const mid = center(b),
    width = b.right - b.left,
    height = b.top - b.bottom;
  const fields = [
    ["Center X (mm)", mid.x],
    ["Center Y (mm)", mid.y],
    ["Width (mm)", width],
    ["Height (mm)", height],
    ["Rotate (°)", 0],
  ] as const;
  return (
    <div className="transform-panel">
      <h3>
        Transform{" "}
        <span>{ids.length === 1 ? ids[0] : ids.length + " objects"}</span>
      </h3>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const values = fields.map(([name, value]) => {
            const field = e.currentTarget.elements.namedItem(
              name,
            ) as HTMLInputElement;
            return field.value === field.defaultValue
              ? value
              : field.valueAsNumber;
          });
          const sx = width ? values[2]! / width : 1,
            sy = height ? values[3]! / height : 1;
          const [a, b, c, d] = rotateAt(mid, values[4]!);
          // Keep the last committed values visible if the edit fails or is canceled.
          e.currentTarget.reset();
          apply([
            a * sx,
            b * sx,
            c * sy,
            d * sy,
            values[0]! - a * sx * mid.x - c * sy * mid.y,
            values[1]! - b * sx * mid.x - d * sy * mid.y,
          ]);
        }}
        onKeyDown={(e) => {
          cancelField(e, () => e.currentTarget.reset());
        }}
      >
        {fields.map(([name, value], i) => {
          const dimension = i === 2 || i === 3;
          return (
            <label key={name}>
              {name}
              <input
                type="number"
                name={name}
                required
                step="any"
                defaultValue={Number(value.toFixed(6))}
                min={dimension ? 0.000001 : undefined}
                disabled={disabled || (dimension && !value)}
              />
            </label>
          );
        })}
        <button type="submit" className="primary" disabled={disabled}>
          Apply
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={() => apply(scaleAt(mid, -1, 1))}
        >
          <FlipHorizontal2 />
          Flip horizontal
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={() => apply(scaleAt(mid, 1, -1))}
        >
          <FlipVertical2 />
          Flip vertical
        </button>
      </form>
      <div className="sub">
        Resize about center, then rotate. Positive angles turn counterclockwise.
      </div>
    </div>
  );
}
