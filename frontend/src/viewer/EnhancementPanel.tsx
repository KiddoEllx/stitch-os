import { Eye, RotateCcw } from "lucide-react";
import {
  controls,
  enhanced,
  neutral,
  validEnhancement,
  type Channel,
  type Noise,
} from "./enhancement";
import type { ImageTool } from "./ImageEditor";

export function EnhancementPanel({ tool }: { tool: ImageTool }) {
  const { draft, set, enhancement } = tool;
  const { image, original } = draft;
  const values = image.enhancement ?? neutral;
  const { noise } = values;
  const strength = noise?.strength ?? 50;
  function changeNoise(next?: Noise, text?: string) {
    const settings = { ...values, noise: next };
    if (!validEnhancement(settings)) {
      set({
        ...draft,
        strength: text,
        problem: "Enter a whole strength from 0 to 100%.",
      });
      return;
    }
    set({ image: { ...image, enhancement: settings }, mode: "Enhance" });
  }
  function changeStrength(text: string) {
    if (noise)
      changeNoise(
        { ...noise, strength: text === "" ? NaN : Number(text) },
        text,
      );
  }
  function change(key: Channel, text: string, editing = false) {
    const inputs = { ...draft.inputs, [key]: text };
    const settings = { ...values };
    for (const [name] of controls) {
      const raw = inputs[name];
      if (raw !== undefined) settings[name] = raw === "" ? NaN : Number(raw);
    }
    if (!validEnhancement(settings)) {
      set({
        ...draft,
        inputs,
        problem: "Enter values within the displayed ranges.",
      });
      return;
    }
    set({
      image: { ...image, enhancement: settings },
      mode: "Enhance",
      inputs: editing ? { [key]: text } : undefined,
    });
  }
  return (
    <>
      <button
        className="compare-image"
        aria-pressed={!!original}
        disabled={!enhanced(values) && !image.removal && !image.maxColors}
        onClick={() => set({ ...draft, original: !original, bypass: false })}
      >
        <Eye /> Show Original
      </button>
      <div className="compare-caption" aria-live="polite">
        {original
          ? "Original colors · placement unchanged"
          : enhancement.pending
            ? "Updating preview…"
            : enhancement.error
              ? "Preview unavailable"
              : draft.bypass
                ? "Noise reduction bypassed"
                : enhanced(values) || image.removal || image.maxColors
                  ? "Enhanced preview"
                  : "Original colors"}
      </div>
      <fieldset disabled={!!draft.problem && draft.strength === undefined}>
        <h4>
          <label htmlFor="noise-method">Noise Reduction</label>
        </h4>
        <select
          id="noise-method"
          value={noise?.method ?? "off"}
          onChange={(event) => {
            const method = event.target.value;
            if (method === "off") changeNoise();
            else if (method === "median" || method === "bilateral")
              changeNoise({ method, strength });
          }}
        >
          <option value="off">Off</option>
          <option value="bilateral">Edge-preserving · grain</option>
          <option value="median">Median · isolated specks</option>
        </select>
        {noise?.method === "median" && <p>Median can erase fine details.</p>}
        <div className="noise-strength">
          <label htmlFor="noise-strength">Strength (%)</label>
          <input
            id="noise-strength"
            type="number"
            min="0"
            max="100"
            step="1"
            required
            disabled={!noise}
            aria-invalid={draft.strength !== undefined}
            value={draft.strength ?? strength}
            onChange={(e) => changeStrength(e.target.value)}
          />
          <div className="enhancement-range">
            <span>0%</span>
            <input
              type="range"
              aria-label="Strength slider"
              min="0"
              max="100"
              step="1"
              disabled={!noise}
              value={strength}
              onChange={(e) => changeStrength(e.target.value)}
            />
            <span>100%</span>
          </div>
        </div>
        <button
          aria-pressed={!!draft.bypass}
          disabled={
            !noise?.strength ||
            (!draft.bypass && (enhancement.pending || enhancement.error))
          }
          onClick={() =>
            set({ ...draft, bypass: !draft.bypass, original: false })
          }
        >
          <Eye /> Bypass Noise Reduction
        </button>
        <button disabled={!noise} onClick={() => changeNoise()}>
          <RotateCcw /> Reset Noise Reduction
        </button>
      </fieldset>
      <fieldset disabled={draft.strength !== undefined}>
        <h4>Enhancements</h4>
        {controls.map(([key, label, min, max]) => {
          const text = draft.inputs?.[key];
          const invalid =
            text !== undefined &&
            (text === "" ||
              !Number.isFinite(Number(text)) ||
              Number(text) < min ||
              Number(text) > max);
          return (
            <div key={key} className="enhancement-control">
              <label htmlFor={"enhance-" + key}>{label}</label>
              <input
                id={"enhance-" + key}
                type="number"
                min={min}
                max={max}
                step="any"
                value={text ?? values[key]}
                aria-invalid={invalid}
                onChange={(event) => change(key, event.target.value, true)}
                onBlur={() => {
                  if (!draft.problem && text !== undefined)
                    set({ ...draft, inputs: undefined });
                }}
              />
              <button
                aria-label={"Reset " + key}
                title={"Reset " + key + " to " + neutral[key]}
                disabled={!invalid && values[key] === neutral[key]}
                onClick={() => change(key, String(neutral[key]))}
              >
                <RotateCcw />
              </button>
              <div className="enhancement-range">
                <span>{min}</span>
                <input
                  aria-label={label + " slider"}
                  type="range"
                  min={min}
                  max={max}
                  step="0.01"
                  value={values[key]}
                  onChange={(event) => change(key, event.target.value)}
                />
                <span>{max}</span>
              </div>
            </div>
          );
        })}
        <button
          onClick={() =>
            set({
              mode: "Enhance",
              image: { ...image, enhancement: { ...neutral, noise } },
            })
          }
        >
          <RotateCcw />
          Reset Enhancements
        </button>
      </fieldset>
    </>
  );
}
