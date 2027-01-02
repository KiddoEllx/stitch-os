import { Eye, Palette, RotateCcw } from "lucide-react";
import { enhanced } from "./enhancement";
import type { ImageTool } from "./ImageEditor";
import { isColorWidth, validColorLimit } from "./imageGeometry";
import { colorWidths, type ColorWidth } from "./reference";

export function QuantizationPanel({ tool }: { tool: ImageTool }) {
  const { draft, set, enhancement } = tool;
  const { image, mode, original } = draft;
  const { maxColors, minColorWidth, distinctColors } = image;
  const { palette, cleaned } = enhancement;
  const limit = maxColors ?? 8;
  function update(next?: number) {
    set({
      mode,
      image: {
        ...image,
        maxColors: next,
        distinctColors: next ? true : undefined,
        hiddenColors: next ? image.hiddenColors : undefined,
        minColorWidth: next ? minColorWidth : undefined,
      },
    });
  }
  function clean(next?: ColorWidth) {
    set({ mode, image: { ...image, minColorWidth: next } });
  }
  function change(text: string) {
    const n = Number(text);
    if (!validColorLimit(n)) {
      set({
        ...draft,
        colorInput: text,
        problem: "Enter a whole color limit from 2 to 32.",
      });
      return;
    }
    update(n);
  }
  return (
    <>
      <p>
        Reducing colors may merge subtle details. The checkerboard shows
        transparency at full image opacity.
      </p>
      <button
        className="compare-image"
        aria-pressed={!!original}
        disabled={!maxColors && !image.removal && !enhanced(image.enhancement)}
        onClick={() => set({ ...draft, original: !original })}
      >
        <Eye /> Show Original
      </button>
      <h4>
        <label className="image-lock">
          <input
            type="checkbox"
            id="limit-colors"
            checked={!!maxColors}
            onChange={(e) => update(e.target.checked ? 8 : undefined)}
          />
          Limit colors
        </label>
        <span>{maxColors ? "On" : "Off"}</span>
      </h4>
      <fieldset disabled={!maxColors}>
        <div className="noise-strength">
          <label htmlFor="max-colors">Maximum colors</label>
          <input
            id="max-colors"
            type="number"
            required
            min="2"
            max="32"
            step="1"
            aria-invalid={draft.colorInput !== undefined}
            value={draft.colorInput ?? limit}
            onChange={(e) => change(e.target.value)}
          />
          <div className="enhancement-range">
            <span>2</span>
            <input
              type="range"
              aria-label="Maximum colors slider"
              min="2"
              max="32"
              step="1"
              value={limit}
              onChange={(e) => change(e.target.value)}
            />
            <span>32</span>
          </div>
        </div>
      </fieldset>
      {maxColors && !distinctColors && (
        <>
          <p>
            This project uses the earlier color rule, which can give clearly
            different colors the same color. Changing the limit also switches to
            the current rule. Hidden colors may reappear.
          </p>
          <button
            disabled={draft.colorInput !== undefined}
            onClick={() => update(maxColors)}
          >
            <Palette /> Keep different colors apart
          </button>
        </>
      )}
      {palette && (
        <>
          <h4 aria-live="polite">
            Output colors <span>{palette.length}</span>
          </h4>
          {palette.length ? (
            <ol className="output-colors" aria-label="Output colors">
              {palette.map((hex) => (
                <li
                  key={hex}
                  title={hex}
                  aria-label={hex}
                  style={{ backgroundColor: hex }}
                />
              ))}
            </ol>
          ) : (
            <p>No visible pixels in the crop.</p>
          )}
          {original && (
            <p>Showing original · palette reflects the edited image.</p>
          )}
        </>
      )}
      <button disabled={!maxColors} onClick={() => update()}>
        <RotateCcw /> Reset Color Quantization
      </button>
      {(image.hiddenColors || minColorWidth) && (
        <p>
          Turning off quantization also resets{" "}
          {[
            image.hiddenColors && "color visibility",
            minColorWidth && "minimum color width",
          ]
            .filter(Boolean)
            .join(" and ")}
          .
        </p>
      )}
      <h4>
        <label htmlFor="min-color-width">Minimum color width</label>
        <span>{minColorWidth ? "On" : "Off"}</span>
      </h4>
      <fieldset disabled={!maxColors || draft.colorInput !== undefined}>
        <select
          id="min-color-width"
          value={minColorWidth ?? 0}
          onChange={(e) => {
            const n = Number(e.target.value);
            clean(isColorWidth(n) ? n : undefined);
          }}
        >
          <option value={0}>Off</option>
          {colorWidths.map((n) => (
            <option key={n} value={n}>
              {n} source pixels
            </option>
          ))}
        </select>
        <p>
          Gives color areas narrower than this the nearest wider color. This can
          erase thin lines that belong to the artwork.
        </p>
        {!maxColors && <p>Turn on Limit colors first.</p>}
      </fieldset>
      {cleaned && (
        <p aria-live="polite">
          {cleaned.changed.toLocaleString()} source pixels changed ·{" "}
          {cleaned.left.toLocaleString()} thin pixels left with no wider color
          in reach
        </p>
      )}
      <button disabled={!minColorWidth} onClick={() => clean()}>
        <RotateCcw /> Reset Minimum Color Width
      </button>
    </>
  );
}
