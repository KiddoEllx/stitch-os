import { Eye, RotateCcw } from "lucide-react";
import { useLayoutEffect } from "react";
import { enhanced } from "./enhancement";
import { suspended } from "./imageGeometry";
import type { ImageTool } from "./ImageEditor";
import type { Removal } from "./reference";

export function BackgroundPanel({ tool }: { tool: ImageTool }) {
  const { draft, set, enhancement } = tool;
  const { image, mode, pick, original } = draft;
  const { removal } = image;
  const { sample, transparent } = enhancement;
  useLayoutEffect(() => {
    if (!pick) return;
    if (transparent)
      set({
        mode,
        image,
        pickError: "That pixel is transparent. Pick a visible pixel.",
      });
    else if (sample) set({ mode, image: { ...image, removal: pick } });
  }, [pick, transparent, sample, set, image, mode]);

  function update(next?: Removal) {
    set({ mode, image: { ...image, removal: next } });
  }
  function tolerance(text: string) {
    if (!removal) return;
    const value = Number(text);
    if (text === "" || !Number.isInteger(value) || value < 0 || value > 255) {
      set({
        ...draft,
        tolerance: text,
        problem: "Enter a whole tolerance from 0 to 255.",
      });
    } else update({ ...removal, tolerance: value });
  }
  return (
    <>
      <p>
        Click a background pixel to pick or replace the color. The checkerboard
        shows transparency at full image opacity.
      </p>
      {draft.pickError && <div role="alert">{draft.pickError}</div>}
      <button
        className="compare-image"
        disabled={
          !!pick ||
          (!removal && !enhanced(image.enhancement) && !image.maxColors)
        }
        aria-pressed={!!original}
        onClick={() => set({ ...draft, original: !original })}
      >
        <Eye /> Show Original
      </button>
      <h4>
        Background{" "}
        <span>
          {pick
            ? "Sampling…"
            : suspended(image)
              ? "Suspended"
              : removal
                ? "On"
                : "Off"}
        </span>
      </h4>
      {removal && (
        <>
          <div className="background-sample" aria-live="polite">
            {sample && (
              <>
                <span style={{ backgroundColor: sample.hex }} />
                {sample.hex}
              </>
            )}
            <span>
              Pixel {removal.x}, {removal.y}
            </span>
          </div>
          {sample && (
            <p>
              {sample.count.toLocaleString()} source pixels removed
              {original ? " · Showing original" : ""}
            </p>
          )}
        </>
      )}
      <fieldset disabled={!removal || !!pick}>
        <label htmlFor="background-mode">Removal mode</label>
        <select
          id="background-mode"
          disabled={!!draft.problem}
          value={removal?.mode ?? "connected"}
          onChange={(e) => {
            const value = e.target.value;
            if (removal && (value === "all" || value === "connected"))
              update({ ...removal, mode: value });
          }}
        >
          <option value="connected">Connected</option>
          <option value="all">All Matching</option>
        </select>
        <p>
          {removal?.mode === "all"
            ? "All Matching can erase interior details."
            : "Connected follows matching pixels up, down, left and right."}
        </p>
        <div className="noise-strength">
          <label htmlFor="background-tolerance">Tolerance</label>
          <input
            id="background-tolerance"
            type="number"
            required
            min="0"
            max="255"
            step="1"
            aria-invalid={draft.tolerance !== undefined}
            value={draft.tolerance ?? removal?.tolerance ?? 0}
            onChange={(e) => tolerance(e.target.value)}
          />
          <div className="enhancement-range">
            <span>0</span>
            <input
              type="range"
              aria-label="Tolerance slider"
              min="0"
              max="255"
              step="1"
              value={removal?.tolerance ?? 0}
              onChange={(e) => tolerance(e.target.value)}
            />
            <span>255</span>
          </div>
        </div>
      </fieldset>
      <button disabled={!removal && !pick} onClick={() => update()}>
        <RotateCcw /> Reset Background Removal
      </button>
    </>
  );
}
