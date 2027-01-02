import { Eye, EyeOff, Palette, RotateCcw } from "lucide-react";
import type { ImageTool } from "./ImageEditor";
import { TracePanel } from "./TracePanel";

export function SeparationPanel({ tool }: { tool: ImageTool }) {
  const { draft, set, enhancement } = tool;
  const { image, mode, solo, original } = draft;
  const { palette, counts } = enhancement;
  const hidden = image.hiddenColors ?? [];
  if (!image.maxColors)
    return (
      <>
        <p>
          Separate the reference into one layer per quantized color. Choose a
          color limit first.
        </p>
        <button onClick={() => set({ image, mode: "Color Quantization" })}>
          <Palette /> Set up Color Quantization
        </button>
      </>
    );
  const total = counts?.reduce((a, b) => a + b, 0) ?? 0;
  const active = palette?.filter((hex) => hidden.includes(hex)) ?? [];
  function update(colors: string[]) {
    set({
      mode,
      image: {
        ...image,
        hiddenColors: colors.length ? colors.sort() : undefined,
      },
    });
  }
  return (
    <>
      <p>
        Use the eye buttons to set visibility. Solo previews one color without
        changing what Apply saves.
      </p>
      <button
        className="compare-image"
        aria-pressed={!!original}
        onClick={() => set({ ...draft, original: !original })}
      >
        <Eye /> Show Original
      </button>
      {palette && counts && (
        <>
          <h4 aria-live="polite">
            Color layers
            <span>
              {original
                ? "Showing original"
                : solo
                  ? `Solo · ${solo}`
                  : `${palette.length - active.length} of ${palette.length} visible`}
            </span>
          </h4>
          {total ? (
            <>
              <p>{total.toLocaleString()} source pixels before separation</p>
              <ul className="separations" aria-label="Color layers">
                {palette.map((hex, i) => {
                  const visible = !hidden.includes(hex);
                  const count = counts[i]!;
                  return (
                    <li key={hex}>
                      <span
                        className="layer-color"
                        style={{ backgroundColor: hex }}
                      />
                      <span>
                        <b>{hex}</b>
                        <small>
                          {count.toLocaleString()} px ·{" "}
                          {((100 * count) / total).toFixed(1)}%
                        </small>
                      </span>
                      <button
                        aria-label={`Visible ${hex}`}
                        title={visible ? "Hide color" : "Show color"}
                        aria-pressed={visible}
                        onClick={() =>
                          update(
                            visible
                              ? [...active, hex]
                              : active.filter((c) => c !== hex),
                          )
                        }
                      >
                        {visible ? <Eye /> : <EyeOff />}
                      </button>
                      <button
                        aria-label={`Solo ${hex}`}
                        aria-pressed={solo === hex && !original}
                        onClick={() =>
                          set({
                            mode,
                            image,
                            solo: solo === hex && !original ? undefined : hex,
                          })
                        }
                      >
                        Solo
                      </button>
                    </li>
                  );
                })}
              </ul>
            </>
          ) : (
            <p>No visible pixels in the crop.</p>
          )}
          {active.length < hidden.length && (
            <p>
              Some hidden colors are absent from this palette. Changing
              visibility will clear those choices.
            </p>
          )}
        </>
      )}
      <button disabled={!hidden.length && !solo} onClick={() => update([])}>
        <RotateCcw /> Reset Color Separation
      </button>
      <TracePanel tool={tool} />
    </>
  );
}
