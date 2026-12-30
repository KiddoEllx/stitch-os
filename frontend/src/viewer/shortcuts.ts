import {
  createContext,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

type Scope =
  | "global"
  | "canvas"
  | "workspace"
  | "selection"
  | "playback"
  | "divider"
  | "tabs";
function binding(
  group: string,
  label: string,
  keys: string,
  scope: Scope,
  note = "",
  repeat = false,
) {
  return { group, label, keys: keys.split(" "), scope, note, repeat };
}

const arrows = "ArrowLeft ArrowRight ArrowUp ArrowDown";
export const shortcuts = {
  open: binding(
    "Project",
    "Open Project",
    "Ctrl+O",
    "global",
    "Also available on the dashboard.",
  ),
  save: binding(
    "Project",
    "Save",
    "Ctrl+S",
    "global",
    "Choose a filename on first save.",
  ),
  saveAs: binding("Project", "Save As", "Ctrl+Shift+S", "global"),
  export: binding(
    "Project",
    "Export DST",
    "Ctrl+Shift+E",
    "global",
    "Review the full plan before saving.",
  ),
  help: binding("Project", "Keyboard Shortcuts", "F1", "global"),
  undo: binding(
    "Editing",
    "Undo",
    "Ctrl+Z",
    "global",
    "Both or Design outlines, with no pending edit.",
  ),
  redo: binding("Editing", "Redo", "Ctrl+Y Ctrl+Shift+Z", "global"),
  nudge: binding(
    "Editing",
    "Nudge 0.1 mm",
    arrows,
    "selection",
    "With an editable selection. Hold to repeat.",
    true,
  ),
  coarse: binding(
    "Editing",
    "Nudge 1 mm",
    arrows
      .split(" ")
      .map((k) => "Shift+" + k)
      .join(" "),
    "selection",
    "With an editable selection.",
    true,
  ),
  select: binding(
    "Canvas",
    "Select",
    "V",
    "canvas",
    "Choose objects in Both or Design outlines.",
  ),
  nodes: binding(
    "Canvas",
    "Edit Nodes",
    "N",
    "canvas",
    "Unlocked Running paths.",
  ),
  pen: binding(
    "Canvas",
    "Pen",
    "P",
    "canvas",
    "Draw on a visible, unlocked layer.",
  ),
  fit: binding("Canvas", "Fit design", "F", "canvas"),
  bypass: binding(
    "Canvas",
    "Bypass snapping",
    "Alt",
    "workspace",
    "Hold while placing or dragging.",
  ),
  finish: binding(
    "Drafts",
    "Finish or advance",
    "Enter",
    "workspace",
    "Finish an open path or manual stitches, advance rails or apply Satin.",
  ),
  back: binding(
    "Drafts",
    "Remove last point",
    "Backspace",
    "workspace",
    "While drawing. In point editing, remove the selected point or rung.",
  ),
  remove: binding(
    "Drafts",
    "Delete selected point",
    "Delete",
    "workspace",
    "Node, manual point, rail point or rung.",
  ),
  cancel: binding(
    "Drafts",
    "Cancel or dismiss",
    "Escape",
    "global",
    "Closes the top dialog, panel, drag or edit first.",
  ),
  play: binding(
    "Playback",
    "Play or pause",
    "Space",
    "workspace",
    "Stitches or Both, outside drawing tools.",
  ),
  previous: binding(
    "Playback",
    "Previous command",
    "ArrowLeft",
    "playback",
    "Without a selection.",
    true,
  ),
  next: binding(
    "Playback",
    "Next command",
    "ArrowRight",
    "playback",
    "Without a selection.",
    true,
  ),
  previousStitch: binding(
    "Playback",
    "Previous STITCH",
    "Shift+ArrowLeft",
    "playback",
    "Without a selection.",
    true,
  ),
  nextStitch: binding(
    "Playback",
    "Next STITCH",
    "Shift+ArrowRight",
    "playback",
    "Without a selection.",
    true,
  ),
  start: binding("Playback", "Start", "Home", "workspace"),
  end: binding("Playback", "End", "End", "workspace"),
  resize: binding(
    "Inspector",
    "Resize inspector",
    "ArrowLeft ArrowRight",
    "divider",
    "Focus the divider.",
    true,
  ),
  limit: binding(
    "Inspector",
    "Minimum or maximum width",
    "Home End",
    "divider",
    "Focus the divider.",
  ),
  reset: binding(
    "Inspector",
    "Reset width",
    "Enter",
    "divider",
    "Focus the divider.",
  ),
  tab: binding(
    "Inspector",
    "Switch section",
    "ArrowLeft ArrowRight",
    "tabs",
    "Focus an inspector tab.",
    true,
  ),
};
export type Action = keyof typeof shortcuts;
const ids = Object.keys(shortcuts) as Action[];
type Focus = "canvas" | "viewer" | "other" | "divider" | "tabs";
function matches(scope: Scope, focus: Focus, selected: boolean) {
  if (scope === "global" || scope === focus) return true;
  if (focus !== "canvas" && focus !== "viewer") return false;
  return (
    scope === "workspace" || scope === (selected ? "selection" : "playback")
  );
}

// Enumerate the same mutually exclusive contexts used at dispatch time.
export function checkBindings(
  entries: Record<string, ReturnType<typeof binding>>,
) {
  for (const focus of [
    "canvas",
    "viewer",
    "other",
    "divider",
    "tabs",
  ] as const) {
    for (const selected of [true, false]) {
      const used = new Map<string, string>();
      for (const [id, action] of Object.entries(entries)) {
        if (!matches(action.scope, focus, selected)) continue;
        for (const key of action.keys) {
          const chord = key.toLowerCase();
          if (used.has(chord))
            throw Error(
              `Shortcut conflict: ${key} (${used.get(chord)}, ${id})`,
            );
          used.set(chord, id);
        }
      }
    }
  }
}
checkBindings(shortcuts);

export function hint(id: Action) {
  const { label, keys } = shortcuts[id];
  return {
    title: `${label} (${keys.join(" / ")})`,
    "aria-keyshortcuts": keys.join(" ").replaceAll("Ctrl+", "Control+"),
  };
}

type Handler = (event: KeyboardEvent) => void;
export type Commands = Partial<Record<Action, Handler | false | undefined>>;
type Layer = "tip" | "notice" | "draft" | "request" | "panel" | "drag";
const priority: Layer[] = [
  "drag",
  "panel",
  "request",
  "draft",
  "notice",
  "tip",
];
type Registry = {
  commands: Map<Action, Handler>;
  dismiss: Map<Layer, Set<Handler>>;
};
export const ShortcutContext = createContext<Registry | null>(null);

// Components supply only currently available actions. Layout cleanup also
// retires callbacks before a replacement document can receive an event.
export function useCommands(commands: Commands) {
  const registry = useContext(ShortcutContext);
  useLayoutEffect(() => {
    if (!registry) return;
    const active = Object.keys(commands) as Action[];
    for (const id of active) {
      const run = commands[id];
      if (!run) continue;
      if (registry.commands.has(id))
        throw Error(`Duplicate shortcut owner: ${id}`);
      registry.commands.set(id, run);
    }
    return () => {
      for (const id of active) if (commands[id]) registry.commands.delete(id);
    };
  });
}

export function useDismiss(layer: Layer, enabled: boolean, run: Handler) {
  const registry = useContext(ShortcutContext);
  const latest = useRef(run);
  useLayoutEffect(() => {
    latest.current = run;
  });
  useLayoutEffect(() => {
    if (!registry || !enabled) return;
    const dismiss: Handler = (e) => latest.current(e);
    const stack = registry.dismiss.get(layer) ?? new Set<Handler>();
    registry.dismiss.set(layer, stack);
    stack.add(dismiss);
    return () => {
      stack.delete(dismiss);
    };
  }, [registry, layer, enabled]);
}

function focusOf(target: Element): Focus {
  if (target instanceof HTMLCanvasElement && target === document.activeElement)
    return "canvas";
  if (target.closest('[role="separator"]')) return "divider";
  if (target.closest('[role="tablist"]')) return "tabs";
  if (
    target.closest(
      "aside,.precision,.history-tools,.layer-manager,.thread-manager,.stitch-properties",
    )
  )
    return "other";
  return "viewer";
}

function chord(e: KeyboardEvent) {
  if (
    e.defaultPrevented ||
    e.isComposing ||
    e.keyCode === 229 ||
    e.metaKey ||
    e.getModifierState("AltGraph") ||
    (e.altKey && e.key !== "Alt")
  )
    return;
  const key =
    e.key === " "
      ? "Space"
      : /^[a-z]$/i.test(e.key)
        ? e.key.toUpperCase()
        : e.key;
  return (
    (e.ctrlKey ? "Ctrl+" : "") +
    (e.shiftKey && key !== "Alt" ? "Shift+" : "") +
    key
  );
}

// A local form owns Escape before the window dispatcher. Native input
// behavior and IME composition otherwise stay with the focused control.
export function cancelField(e: React.KeyboardEvent, cancel: () => void) {
  if (chord(e.nativeEvent) !== shortcuts.cancel.keys[0]) return;
  e.preventDefault();
  if (!e.repeat) cancel();
}

export function useKeyboard(active = true) {
  const [registry] = useState<Registry>(() => ({
    commands: new Map(),
    dismiss: new Map(),
  }));
  useLayoutEffect(() => {
    if (!active) return;
    const { commands, dismiss } = registry;
    function key(e: KeyboardEvent) {
      const target = e.target;
      const pressed = chord(e);
      if (
        !pressed ||
        !(target instanceof Element) ||
        document.querySelector("dialog[open]") ||
        target.closest(
          'dialog,input,textarea,select,[contenteditable],[role="textbox"]',
        )
      )
        return;
      const focus = focusOf(target);
      const id = ids.find(
        (name) =>
          shortcuts[name].keys.includes(pressed) &&
          matches(shortcuts[name].scope, focus, commands.has("nudge")),
      );
      if (!id) return;
      if (id === "cancel") {
        for (const layer of priority) {
          const stack = dismiss.get(layer);
          if (!stack?.size) continue;
          if (
            layer === "tip" &&
            !target.closest(".tool") &&
            !document.querySelector(".tool:hover")
          )
            return;
          e.preventDefault();
          if (!e.repeat) [...stack].at(-1)!(e);
          return;
        }
        return;
      }
      if (
        (id === "finish" || id === "play") &&
        target.closest("button,a,[role=button]")
      )
        return;
      if (dismiss.get("drag")?.size && id !== "bypass") return;
      const run = commands.get(id);
      if (!run) return;
      e.preventDefault();
      if (!e.repeat || shortcuts[id].repeat) run(e);
    }
    function release(e: KeyboardEvent) {
      if (shortcuts.bypass.keys.includes(e.key)) commands.get("bypass")?.(e);
    }
    window.addEventListener("keydown", key);
    window.addEventListener("keyup", release);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("keyup", release);
    };
  }, [active, registry]);
  return registry;
}
