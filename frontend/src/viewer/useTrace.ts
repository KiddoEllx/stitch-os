import { invoke } from "@tauri-apps/api/core";
import { useLayoutEffect, useRef, useState } from "react";
import { mapping, rgbBytes, type ImageView } from "./imageGeometry";
import { referenceKey } from "./reference";
import {
  readTrace,
  traceDefaults,
  tracePath,
  traceValue,
  type Trace,
} from "./trace";
import { parameters } from "./useEnhancement";

type State = { key: string } & (
  | { status: "pending" }
  | { status: "failed"; message: string }
  | { status: "ready"; trace: Trace; path: string }
);

// A preview only. Nothing here reaches the design, history or saved data.
// Every result carries the exact request that it answers, and is dropped as
// soon as the image, its placement, the color or a setting differs.
export function useTrace(image?: ImageView) {
  const [settings, set] = useState<typeof traceDefaults & { color?: string }>(
    traceDefaults,
  );
  const [state, publish] = useState<State>();
  const minArea = traceValue("minArea", settings.minArea);
  const tolerance = traceValue("tolerance", settings.tolerance);
  const { color } = settings;
  // Visibility does not change which pixels have a color.
  const source = image && { ...image, hiddenColors: undefined };
  const params = parameters(source);
  const key =
    source?.distinctColors &&
    params !== "invalid" &&
    color &&
    minArea !== undefined &&
    tolerance !== undefined
      ? JSON.stringify([referenceKey(source), color, minArea, tolerance])
      : "";
  const live = useRef({ key, ticket: 0 });
  useLayoutEffect(() => {
    // Changing back to an earlier request must not accept its late answer.
    live.current = { key, ticket: live.current.ticket + 1 };
  }, [key]);
  useLayoutEffect(
    () => () => {
      // A pending answer must not reach a closed document.
      live.current = { key: "", ticket: live.current.ticket + 1 };
    },
    [],
  );
  const current = key && state?.key === key ? state : undefined;
  if (state && !current) publish(undefined);

  async function run() {
    if (!source || !key || !color) return;
    const ticket = ++live.current.ticket;
    const active = () =>
      live.current.ticket === ticket && live.current.key === key;
    publish({ key, status: "pending" });
    try {
      const { sx, sy } = mapping(source);
      const bytes = await source.raster.original.arrayBuffer();
      if (!active()) return;
      const packet = await invoke<ArrayBuffer>(
        "trace_reference",
        new Uint8Array(bytes),
        {
          headers: {
            "x-enhancement": params,
            "x-trace": JSON.stringify({
              color: rgbBytes(color),
              min_area_mm2: minArea,
              tolerance_mm: tolerance,
              pixel_mm: [Math.abs(sx), Math.abs(sy)],
            }),
          },
        },
      );
      if (!active()) return;
      const trace = readTrace(packet, source);
      publish({ key, status: "ready", trace, path: tracePath(trace) });
    } catch (reason) {
      if (active())
        publish({
          key,
          status: "failed",
          message:
            typeof reason === "string"
              ? reason
              : "Cannot trace this color. Try again.",
        });
    }
  }
  return {
    settings,
    set,
    valid: {
      minArea: minArea !== undefined,
      tolerance: tolerance !== undefined,
    },
    run: key ? run : undefined,
    pending: current?.status === "pending",
    error: current?.status === "failed" ? current.message : undefined,
    trace: current?.status === "ready" ? current.trace : undefined,
    path: current?.status === "ready" ? current.path : undefined,
  };
}
