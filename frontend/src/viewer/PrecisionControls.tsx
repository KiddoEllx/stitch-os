import {
  useRef,
  useState,
  useEffect,
  type Dispatch,
  type SetStateAction,
} from "react";
import {
  Eye,
  EyeOff,
  Lock,
  LockOpen,
  Magnet,
  Ruler,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import { ToolButton } from "../components/ToolButton";
import type { Axis, Guide, Settings } from "./precision";
import "./precision.css";
import { cancelField, shortcuts, useDismiss } from "./shortcuts";

export interface GuideControls {
  guides: Guide[];
  setGuides: Dispatch<SetStateAction<Guide[]>>;
  add: (axis: Axis, value: number) => void;
}
function Measurement({
  label,
  value,
  positive = false,
  disabled = false,
  save,
}: {
  label: string;
  value: number;
  positive?: boolean;
  disabled?: boolean;
  save: (n: number) => void;
}) {
  const [draft, set] = useState<string>();
  const number = Number(draft);
  const invalid =
    draft !== undefined &&
    (!draft || !Number.isFinite(number) || (positive && number <= 0));
  return (
    <label>
      {label}
      <input
        type="number"
        step="any"
        disabled={disabled}
        value={draft ?? value}
        aria-invalid={invalid}
        onChange={(e) => set(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.nativeEvent.isComposing)
            e.currentTarget.blur();
          cancelField(e, () => set(undefined));
        }}
        onBlur={() => {
          if (draft !== undefined && !invalid) {
            save(number);
            set(undefined);
          }
        }}
      />
      {invalid && (
        <small role="alert">
          {positive ? "Enter a positive number" : "Enter a coordinate"}
        </small>
      )}
    </label>
  );
}
export function PrecisionControls({
  settings,
  set,
  guides,
  setGuides,
  add,
  editable,
}: GuideControls & {
  settings: Settings;
  set: Dispatch<SetStateAction<Settings>>;
  editable: boolean;
}) {
  const [open, show] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useDismiss("panel", open, () => {
    show(false);
    trigger.current?.focus();
  });
  useEffect(() => {
    if (!open) return;
    function outside(e: PointerEvent) {
      if (!panel.current?.contains(e.target as Node)) {
        if (
          document.activeElement instanceof HTMLInputElement &&
          panel.current?.contains(document.activeElement)
        )
          document.activeElement.blur();
        show(false);
      }
    }
    window.addEventListener("pointerdown", outside);
    return () => {
      window.removeEventListener("pointerdown", outside);
    };
  }, [open]);
  const change = (patch: Partial<Settings>) =>
    set((prev) => ({ ...prev, ...patch }));
  function edit(id: number, patch: Partial<Guide>) {
    setGuides((prev) =>
      prev.map((g) => (g.id === id ? { ...g, ...patch } : g)),
    );
  }
  return (
    <div
      className="precision"
      role="group"
      aria-label="Precision tools"
      ref={panel}
    >
      <ToolButton
        label="Rulers"
        className="icon"
        aria-pressed={settings.rulers}
        onClick={() => change({ rulers: !settings.rulers })}
      >
        <Ruler />
      </ToolButton>
      <button
        disabled={!editable}
        aria-pressed={settings.enabled && editable}
        onClick={() => change({ enabled: !settings.enabled })}
        title={`Snap while editing · Hold ${shortcuts.bypass.keys[0]} to bypass`}
      >
        <Magnet />
        Snap
      </button>
      <button ref={trigger} aria-expanded={open} onClick={() => show(!open)}>
        <SlidersHorizontal />
        Precision
      </button>
      {open && (
        <section aria-label="Precision settings">
          <Measurement
            label="Grid spacing (mm)"
            positive
            value={settings.spacing}
            save={(spacing) => change({ spacing })}
          />
          <Measurement
            label="Snap tolerance (px)"
            positive
            value={settings.tolerance}
            save={(tolerance) => change({ tolerance })}
          />
          <fieldset>
            <legend>Snap to</legend>
            {(["grid", "guides", "anchors", "centers", "bounds"] as const).map(
              (key) => (
                <label key={key}>
                  <input
                    type="checkbox"
                    checked={settings[key]}
                    onChange={() => change({ [key]: !settings[key] })}
                  />
                  {
                    {
                      grid: "Grid",
                      guides: "Guides",
                      anchors: "Anchors",
                      centers: "Centers",
                      bounds: "Bounds",
                    }[key]
                  }
                </label>
              ),
            )}
          </fieldset>
          <span className="sub">
            {editable
              ? "Hold Alt to bypass snapping."
              : "Snapping requires an editable view."}
          </span>
          <h3>Guides · mm</h3>
          <span className="sub">
            Drag from a ruler. Move guides by their handles.
          </span>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const data = new FormData(e.currentTarget);
              const value = Number(data.get("position"));
              if (data.get("position") && Number.isFinite(value))
                add(data.get("axis") as Axis, value);
            }}
          >
            <select name="axis" aria-label="Guide axis">
              <option value="x">Vertical X</option>
              <option value="y">Horizontal Y</option>
            </select>
            <input
              type="number"
              name="position"
              step="any"
              required
              defaultValue="0"
              aria-label="Guide position (mm)"
            />
            <button>Add guide</button>
          </form>
          {guides.map((g) => (
            <div key={g.id} className="guide-row">
              <Measurement
                label={"#" + g.id + " " + g.axis.toUpperCase() + " (mm)"}
                disabled={g.locked}
                value={g.value}
                save={(value) => edit(g.id, { value })}
              />
              <button
                aria-label={(g.hidden ? "Show" : "Hide") + " guide " + g.id}
                onClick={() => edit(g.id, { hidden: !g.hidden })}
              >
                {g.hidden ? <EyeOff /> : <Eye />}
              </button>
              <button
                aria-label={(g.locked ? "Unlock" : "Lock") + " guide " + g.id}
                onClick={() => edit(g.id, { locked: !g.locked })}
              >
                {g.locked ? <Lock /> : <LockOpen />}
              </button>
              <button
                disabled={g.locked}
                aria-label={"Delete guide " + g.id}
                onClick={() =>
                  setGuides((prev) => prev.filter((row) => row.id !== g.id))
                }
              >
                <Trash2 />
              </button>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
