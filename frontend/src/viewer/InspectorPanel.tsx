import { useEffect, useRef, useState, type ReactNode } from "react";
import { RotateCcw } from "lucide-react";
import { ToolButton } from "../components/ToolButton";
import { useCommands, useDismiss } from "./shortcuts";

const storageKey = "stitch-os.viewer.inspector";
const defaultWidth = 288;
const minWidth = 248;
const narrowAt = 850;

function clamp(width: number, max = 448) {
  return Math.max(minWidth, Math.min(max, Math.round(width)));
}

function readPreference() {
  try {
    const saved: { width?: unknown; collapsed?: unknown } | null = JSON.parse(
      localStorage.getItem(storageKey) ?? "null",
    );
    if (
      typeof saved?.width === "number" &&
      Number.isFinite(saved.width) &&
      typeof saved.collapsed === "boolean"
    )
      return { width: clamp(saved.width), collapsed: saved.collapsed };
  } catch {
    // Invalid or unavailable storage should not prevent opening a plan.
  }
  return { width: defaultWidth, collapsed: false };
}

export function useInspector() {
  const [preference, setPreference] = useState(readPreference);
  const [viewport, setViewport] = useState(window.innerWidth);
  const [narrowOpen, setNarrowOpen] = useState(false);
  useEffect(() => {
    function resize() {
      setViewport(window.innerWidth);
      if (window.innerWidth >= narrowAt) setNarrowOpen(false);
    }
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);

  function save(next: typeof preference) {
    setPreference(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      // Keep the in-memory preference when storage is blocked or full.
    }
  }

  const narrow = viewport < narrowAt;
  // Reserve the tool rail, divider and canvas even when explicitly reopened.
  const max = clamp(viewport - (narrow ? 352 : 580));
  return {
    open: narrow ? narrowOpen : !preference.collapsed,
    toggle: () =>
      narrow
        ? setNarrowOpen(!narrowOpen)
        : save({ ...preference, collapsed: !preference.collapsed }),
    width: clamp(preference.width, max),
    max,
    setWidth: (width: number) =>
      save({ ...preference, width: clamp(width, max) }),
    reset: () => save({ ...preference, width: defaultWidth }),
  };
}

const tabs = ["Inspector", "Layers", "Properties", "Threads"] as const;
export type InspectorTab = (typeof tabs)[number];

export function InspectorPanel({
  layout,
  tab,
  setTab,
  locked = false,
  children,
}: {
  layout: ReturnType<typeof useInspector>;
  tab: InspectorTab;
  setTab: (tab: InspectorTab) => void;
  locked?: boolean;
  children: ReactNode;
}) {
  const { width, max, setWidth, reset } = layout;
  const drag = useRef<{
    id: number;
    start: number;
    handle: HTMLElement;
  } | null>(null);
  const [draft, setDraft] = useState<number | null>(null);
  const shown = clamp(draft ?? width, max);
  useDismiss("drag", draft !== null, () => {
    const active = drag.current;
    drag.current = null;
    setDraft(null);
    if (active?.handle.hasPointerCapture(active.id))
      active.handle.releasePointerCapture(active.id);
  });
  useCommands({
    resize: (e) => setWidth(width + (e.key === "ArrowLeft" ? 16 : -16)),
    limit: (e) => setWidth(e.key === "Home" ? minWidth : max),
    reset,
    tab:
      !locked &&
      ((e) => {
        const buttons = (e.target as Element)
          .closest('[role="tablist"]')!
          .querySelectorAll("button");
        const i = Array.from(buttons).indexOf(e.target as HTMLButtonElement);
        const next =
          (i + (e.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
        setTab(tabs[next]!);
        buttons[next]?.focus();
      }),
  });
  return (
    <>
      <div
        className="divider"
        role="separator"
        tabIndex={0}
        aria-label="Inspector width"
        aria-controls="inspector"
        aria-orientation="vertical"
        aria-valuemin={minWidth}
        aria-valuemax={max}
        aria-valuenow={shown}
        aria-valuetext={shown + " pixels"}
        title="Drag or use Left and Right to resize. Enter resets width."
        onPointerDown={(e) => {
          if (e.button !== 0 || drag.current) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = {
            id: e.pointerId,
            start: e.clientX + width,
            handle: e.currentTarget,
          };
          setDraft(width);
        }}
        onPointerMove={(e) => {
          if (drag.current?.id === e.pointerId)
            setDraft(drag.current.start - e.clientX);
        }}
        onPointerUp={(e) => {
          if (drag.current?.id === e.pointerId) {
            const next = drag.current.start - e.clientX;
            if (next !== width) setWidth(next);
          }
        }}
        onLostPointerCapture={() => {
          drag.current = null;
          setDraft(null);
        }}
      />
      <aside
        id="inspector"
        aria-label="Stitch inspector"
        style={{ width: shown }}
      >
        <div className="inspector-heading">
          <div
            className="inspector-tabs"
            role="tablist"
            aria-label="Inspector sections"
          >
            {tabs.map((name) => (
              <button
                key={name}
                role="tab"
                disabled={locked && tab !== name}
                aria-selected={tab === name}
                tabIndex={tab === name ? 0 : -1}
                onClick={() => setTab(name)}
              >
                {name}
              </button>
            ))}
          </div>
          <ToolButton
            label="Reset inspector width"
            className="icon"
            onClick={reset}
          >
            <RotateCcw />
          </ToolButton>
        </div>
        {children}
      </aside>
    </>
  );
}
