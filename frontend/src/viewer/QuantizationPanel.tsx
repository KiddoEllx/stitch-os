import { Eye, RotateCcw } from "lucide-react";
import { enhanced } from "./enhancement";
import type { ImageTool } from "./ImageEditor";
import { validColorLimit } from "./imageGeometry";

export function QuantizationPanel({ tool }: { tool: ImageTool }) {
  const { draft, set, enhancement } = tool;
  const { image, mode, original } = draft;
  const { maxColors } = image;
  const { palette } = enhancement;
  const limit = maxColors ?? 8;
  function update(next?: number) {
    set({
      mode,
      image: {
        ...image,
        maxColors: next,
        hiddenColors: next ? image.hiddenColors : undefined,
      },
    });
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
      {image.hiddenColors && (
        <p>Turning off quantization also resets color visibility.</p>
      )}
    </>
  );
}
