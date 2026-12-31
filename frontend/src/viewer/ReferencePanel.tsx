import {
  Eye,
  EyeOff,
  ImagePlus,
  Crop,
  LockKeyhole,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { cancelField } from "./shortcuts";
import { heightMm, initialPlacement } from "./reference";
import type { useReference } from "./useReference";
import "./reference.css";
import {
  resizeImage,
  view,
  resetTransform,
  extended,
  suspended,
} from "./imageGeometry";
import type { useEnhancement } from "./useEnhancement";
import { enhanced } from "./enhancement";

type Session = ReturnType<typeof useReference>;

export function ImportReference({
  session,
  disabled,
  accepted,
}: {
  session: Session;
  disabled: boolean;
  accepted: () => void;
}) {
  return (
    <div className="reference-import">
      {session.loading ? (
        <button onClick={session.cancel}>Cancel image import</button>
      ) : (
        <button
          disabled={disabled}
          onClick={() => void session.importImage(accepted)}
          title="Choose a local still PNG or JPEG"
        >
          <ImagePlus /> Import Reference Image
        </button>
      )}
      <span>{session.embedded ? "Embedded" : "Session only"}</span>
      {session.error && (
        <span role="alert">
          {session.error}{" "}
          {session.alternative && (
            <button
              disabled={disabled}
              onClick={() => session.sessionOnly(session.alternative)}
            >
              Use session only
            </button>
          )}{" "}
          <button onClick={session.clearError}>Dismiss</button>
        </span>
      )}
    </div>
  );
}

export function ReferencePanel({
  session,
  disabled,
  stitchesOnly,
  enhancement,
  begin,
}: {
  session: Session;
  disabled: boolean;
  stitchesOnly: boolean;
  enhancement: ReturnType<typeof useEnhancement>;
  begin: () => void;
}) {
  const { image, setImage } = session;
  if (!image) return null;
  const { raster, visible, opacity } = image;
  return (
    <div className="reference-panel">
      <h3>
        Reference image{" "}
        <span>{session.embedded ? "Embedded" : "Session only"}</span>
      </h3>
      <div className="reference-size">
        <span>
          {raster.pixelsWide} × {raster.pixelsHigh} px
        </span>
        <button
          disabled={disabled || session.loading}
          aria-label={visible ? "Hide reference" : "Show reference"}
          onClick={() => setImage({ ...image, visible: !visible })}
        >
          {visible ? <Eye /> : <EyeOff />}
          {visible ? "Hide" : "Show"}
        </button>
      </div>
      {stitchesOnly && (
        <div className="sub">
          Switch to Both or Design outlines to see the image.
        </div>
      )}
      <fieldset disabled={disabled || session.loading}>
        <label className="reference-embed">
          <input
            type="checkbox"
            checked={session.embedded}
            onChange={(e) =>
              e.target.checked ? void session.embed() : session.sessionOnly()
            }
          />
          Embed in project
        </label>
        <div className="sub">
          Embedding keeps cropped-out content and original metadata, possibly
          GPS location, even when hidden.
        </div>
        {(["x", "y", "width"] as const).map((key) => {
          const label =
            key === "width" ? "Width" : `Center ${key.toUpperCase()}`;
          return (
            <label key={key}>
              {label} (mm)
              <input
                type="number"
                aria-label={`Reference ${label} (mm)`}
                required
                step="any"
                min={key === "width" ? 0.001 : -1000000}
                max={1000000}
                key={image[key]}
                defaultValue={image[key]}
                onBlur={(e) => {
                  const field = e.currentTarget;
                  if (!field.checkValidity()) {
                    field.value = String(image[key]);
                    return;
                  }
                  const value = field.valueAsNumber;
                  if (key === "width" && image.height !== undefined)
                    setImage(resizeImage(view(image), key, value));
                  else setImage({ ...image, [key]: value });
                }}
                onKeyDown={(e) => {
                  const field = e.currentTarget;
                  cancelField(e, () => {
                    field.value = String(image[key]);
                  });
                  if (
                    e.key === "Enter" &&
                    !e.nativeEvent.isComposing &&
                    field.reportValidity()
                  )
                    field.blur();
                }}
              />
            </label>
          );
        })}
        <div className="reference-height">
          {image.locked !== false && <LockKeyhole />} Height{" "}
          {Number(heightMm(image).toPrecision(6))} mm
        </div>
        <label className="reference-opacity">
          Opacity
          <input
            type="range"
            min="0"
            max="100"
            value={opacity}
            onChange={(e) =>
              setImage({ ...image, opacity: e.target.valueAsNumber })
            }
          />
          <span>{opacity}%</span>
        </label>
        <div className="reference-actions">
          <button
            onClick={() =>
              setImage(
                image.height !== undefined
                  ? resetTransform(view(image))
                  : { ...image, ...initialPlacement },
              )
            }
          >
            <RotateCcw /> Reset placement
          </button>
          <button aria-label="Remove reference" onClick={session.remove}>
            <Trash2 /> Remove
          </button>
        </div>
        {!stitchesOnly && (
          <button className="image-start" onClick={begin}>
            <Crop /> Edit Image
          </button>
        )}
        {enhancement.error ? (
          <div role="alert">
            {image.hiddenColors
              ? "Color separation failed."
              : image.maxColors
                ? "Color quantization failed."
                : image.removal
                  ? "Background preview failed."
                  : "Enhancement failed."}{" "}
            Showing original colors.{" "}
            <button onClick={enhancement.retry}>Retry</button>
          </div>
        ) : (
          (enhanced(image.enhancement) || image.removal || image.maxColors) && (
            <div className="sub">
              {enhancement.pending
                ? "Updating preview…"
                : suspended(image)
                  ? "Background removal suspended · picked point outside crop"
                  : image.hiddenColors && enhancement.palette
                    ? `Color separation applied · ${enhancement.palette.filter((hex) => image.hiddenColors!.includes(hex)).length} hidden`
                    : enhancement.palette
                      ? `Color quantization applied · ${enhancement.palette.length} colors`
                      : image.removal
                        ? "Background removal applied"
                        : "Enhancements applied"}
              {!enhancement.pending && image.minColorWidth
                ? ` · minimum width ${image.minColorWidth} px`
                : ""}
            </div>
          )
        )}
        {extended(image) && (
          <div className="sub">
            Crop {view(image).crop.width} × {view(image).crop.height} px ·{" "}
            {view(image).angle}°{image.flipX ? " · Flip H" : ""}
            {image.flipY ? " · Flip V" : ""}
          </div>
        )}
      </fieldset>
      <div className="sub">
        {session.embedded
          ? "Saved in projects and recovery copies."
          : "Session only. Reimport after reopening."}{" "}
        Only embroidery is exported.
      </div>
    </div>
  );
}
