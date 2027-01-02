import {
  Check,
  Crop,
  FlipHorizontal2,
  FlipVertical2,
  Move,
  Pipette,
  Palette,
  Layers,
  SlidersHorizontal,
  RotateCcw,
  RotateCw,
  X,
} from "lucide-react";
import { cancelField } from "./shortcuts";
import {
  fullCrop,
  imageBounds,
  normalizeAngle,
  recrop,
  resetTransform,
  resizeImage,
  suspended,
  validCrop,
  validView,
  type ImageView,
  type ImageMode,
} from "./imageGeometry";
import type { useReference } from "./useReference";
import type { useEnhancement } from "./useEnhancement";
import type { useTrace } from "./useTrace";
import type { Channel } from "./enhancement";
import { EnhancementPanel } from "./EnhancementPanel";
import { BackgroundPanel } from "./BackgroundPanel";
import { QuantizationPanel } from "./QuantizationPanel";
import { SeparationPanel } from "./SeparationPanel";
import type { Removal } from "./reference";
import "./imageEditor.css";

type Field =
  | "left"
  | "top"
  | "pixelsX"
  | "pixelsY"
  | "x"
  | "y"
  | "width"
  | "height"
  | "angle";
export type ImageDraft = {
  image: ImageView;
  mode: ImageMode;
  raw?: Partial<Record<Field, string>>;
  problem?: string;
  original?: boolean;
  solo?: string;
  bypass?: boolean;
  strength?: string;
  pick?: Removal;
  pickError?: string;
  tolerance?: string;
  colorInput?: string;
  inputs?: Partial<Record<Channel, string>>;
};
// A tentative pick only enters the draft after Rust confirms a visible source pixel.
export function previewImage(draft?: ImageDraft) {
  return draft?.pick ? { ...draft.image, removal: draft.pick } : draft?.image;
}
export type ImageTool = {
  draft: ImageDraft;
  set: (draft: ImageDraft) => void;
  cancel: () => void;
  blocked: boolean;
  enhancement: ReturnType<typeof useEnhancement>;
  trace: ReturnType<typeof useTrace>;
};
const number = (n: number) => Number(n.toPrecision(7));
const measure = (n: number) => (n < 0.001 ? number(n) : Number(n.toFixed(3)));
const cropKeys = ["left", "top", "pixelsX", "pixelsY"] as const;
function values({ image }: ImageDraft) {
  const { crop, x, y, width, height, angle } = image;
  return {
    left: crop.left,
    top: crop.top,
    pixelsX: crop.width,
    pixelsY: crop.height,
    x,
    y,
    width,
    height,
    angle,
  };
}
// Keep incomplete numeric input separate from the last valid preview. This
// lets X and width be entered in either order even at the right source edge.
export function editField(
  draft: ImageDraft,
  key: Field,
  text: string,
): ImageDraft {
  const { image } = draft;
  const raw = { ...draft.raw, [key]: text };
  const read = (field: Field) =>
    raw[field] === undefined
      ? values(draft)[field]
      : raw[field] === ""
        ? NaN
        : Number(raw[field]);
  const [left, top, width, height] = cropKeys.map(read) as [
    number,
    number,
    number,
    number,
  ];
  const crop = { left, top, width, height };
  if (!validCrop(image, crop))
    return {
      ...draft,
      raw,
      problem: "Use whole pixels and a nonempty crop inside the source.",
    };
  let next = cropKeys.some((k) => raw[k] !== undefined)
    ? recrop(image, crop)
    : image;
  for (const field of ["width", "height", "x", "y", "angle"] as const) {
    if (raw[field] === undefined) continue;
    const n = read(field);
    if (field === "width" || field === "height")
      next = resizeImage(next, field, n);
    else next = { ...next, [field]: field === "angle" ? normalizeAngle(n) : n };
  }
  if (!validView(next))
    return {
      ...draft,
      raw,
      problem: "Check the center, positive physical dimensions and rotation.",
    };
  return { image: next, mode: draft.mode, raw: { [key]: text } };
}

export function ImageEditor({
  tool,
  session,
  done,
}: {
  tool: ImageTool;
  session: ReturnType<typeof useReference>;
  done: () => void;
}) {
  const { draft, set, cancel, blocked } = tool;
  const { image, mode, problem } = draft;
  const bounds = imageBounds(image);
  const update = (next: ImageView) => set({ mode, image: next });
  const rotate = (by: number) =>
    update({ ...image, angle: normalizeAngle(image.angle + by) });
  function field(key: Field, label: string, name: string, px = false) {
    return (
      <label>
        {label}
        <input
          aria-label={name}
          type="number"
          step={px ? 1 : "any"}
          required
          aria-invalid={!!problem && draft.raw?.[key] !== undefined}
          value={draft.raw?.[key] ?? number(values(draft)[key])}
          onChange={(e) => {
            const base =
              !problem && draft.raw?.[key] === undefined
                ? { image, mode }
                : draft;
            set(editField(base, key, e.target.value));
          }}
          onBlur={() => {
            if (!problem) set({ mode, image });
          }}
        />
      </label>
    );
  }
  const original = fullCrop(image);
  const restored = recrop(image, original);
  return (
    <section
      className="image-editor"
      aria-label="Edit Image"
      onKeyDown={(e) => cancelField(e, cancel)}
    >
      <h3>
        Edit Image <span>{session.embedded ? "Embedded" : "Session only"}</span>
      </h3>
      {!image.visible && (
        <p>Previewing a hidden reference. It will stay hidden after Apply.</p>
      )}
      <fieldset disabled={blocked}>
        <div className="image-modes">
          {(
            [
              "Crop",
              "Transform",
              "Enhance",
              "Background Removal",
              "Color Quantization",
              "Color Separation",
            ] as const
          ).map((m) => (
            <button
              key={m}
              aria-pressed={mode === m}
              disabled={(!!problem || !!draft.pick) && m !== mode}
              onClick={() =>
                set({
                  ...draft,
                  mode: m,
                  original: false,
                  bypass: false,
                  solo: undefined,
                  pickError: undefined,
                })
              }
            >
              {m === "Crop" ? (
                <Crop />
              ) : m === "Enhance" ? (
                <SlidersHorizontal />
              ) : m === "Background Removal" ? (
                <Pipette />
              ) : m === "Color Quantization" ? (
                <Palette />
              ) : m === "Color Separation" ? (
                <Layers />
              ) : (
                <Move />
              )}
              {m}
            </button>
          ))}
        </div>
        {suspended(image) && (
          <p role="status">
            Background removal suspended. Restore the crop or pick a new point.
          </p>
        )}
        {mode === "Color Separation" ? (
          <SeparationPanel tool={tool} />
        ) : mode === "Color Quantization" ? (
          <QuantizationPanel tool={tool} />
        ) : mode === "Background Removal" ? (
          <BackgroundPanel tool={tool} />
        ) : mode === "Enhance" ? (
          <EnhancementPanel tool={tool} />
        ) : (
          <>
            <p>
              {mode === "Crop"
                ? "Drag edges or corners to crop or reveal pixels."
                : "Drag to move. Use handles to resize."}
            </p>
            <h4>
              Crop · px{" "}
              <span>
                Source {original.width} × {original.height}
              </span>
            </h4>
            <div className="image-fields">
              {field("left", "X", "Crop X (px)", true)}
              {field("top", "Y", "Crop Y (px)", true)}
              {field("pixelsX", "Width", "Crop width (px)", true)}
              {field("pixelsY", "Height", "Crop height (px)", true)}
            </div>
            <button
              disabled={!validView(restored)}
              onClick={() => update(restored)}
            >
              <RotateCcw />
              Reset Crop
            </button>
            <h4>Placement · mm</h4>
            <div className="image-fields">
              {field("x", "Center X", "Image center X (mm)")}
              {field("y", "Center Y", "Image center Y (mm)")}
              {field("width", "Width", "Image width (mm)")}
              {field("height", "Height", "Image height (mm)")}
            </div>
            <label className="image-lock">
              <input
                type="checkbox"
                checked={image.locked}
                disabled={!!problem}
                onChange={() => update({ ...image, locked: !image.locked })}
              />
              Lock aspect ratio
            </label>
            <div className="image-rotation">
              {field("angle", "Rotation °", "Rotation (degrees)")}
              <button
                disabled={!!problem}
                aria-label="Rotate +90°"
                onClick={() => rotate(90)}
              >
                <RotateCcw />
                +90°
              </button>
              <button
                disabled={!!problem}
                aria-label="Rotate −90°"
                onClick={() => rotate(-90)}
              >
                <RotateCw />
                −90°
              </button>
            </div>
            <div className="image-fields">
              <button
                disabled={!!problem}
                aria-pressed={image.flipX}
                onClick={() => update({ ...image, flipX: !image.flipX })}
              >
                <FlipHorizontal2 />
                Flip horizontal
              </button>
              <button
                disabled={!!problem}
                aria-pressed={image.flipY}
                onClick={() => update({ ...image, flipY: !image.flipY })}
              >
                <FlipVertical2 />
                Flip vertical
              </button>
            </div>
            <button onClick={() => update(resetTransform(image))}>
              <RotateCcw />
              Reset Transform
            </button>
          </>
        )}
        <div className="image-bounds">
          World bounds{" "}
          <b>
            {measure(bounds.right - bounds.left)} ×{" "}
            {measure(bounds.top - bounds.bottom)} mm
          </b>
        </div>
      </fieldset>
      <div className="image-confirm">
        {tool.enhancement.error && (
          <div role="alert">
            {mode === "Color Separation"
              ? "Cannot preview color separation."
              : image.maxColors
                ? "Cannot preview color quantization."
                : image.removal || draft.pick
                  ? "Cannot preview background removal."
                  : "Cannot enhance this image."}{" "}
            <button disabled={blocked} onClick={tool.enhancement.retry}>
              Retry
            </button>
          </div>
        )}
        {tool.enhancement.pending && mode !== "Enhance" && (
          <span role="status">Updating preview…</span>
        )}
        {(problem || session.error) && (
          <div role="alert">
            {problem || session.error}
            {session.alternative && (
              <button
                disabled={blocked}
                onClick={() => {
                  session.sessionOnly(image);
                  done();
                }}
              >
                Apply session only
              </button>
            )}
          </div>
        )}
        <p>
          Embedding keeps cropped-out pixels and original metadata, possibly
          including GPS.
        </p>
        <button onClick={cancel}>
          <X />
          Cancel
        </button>
        <button
          className="primary"
          disabled={
            blocked ||
            !!problem ||
            !!draft.pick ||
            !validView(image) ||
            tool.enhancement.pending ||
            tool.enhancement.error
          }
          onClick={() => void session.applyEdit(image, done)}
        >
          <Check />
          Apply
        </button>
      </div>
    </section>
  );
}
