import { useEffect, useRef, useState } from "react";
import { History, Redo2, Undo2 } from "lucide-react";
import { ToolButton } from "../components/ToolButton";
import type { Timeline } from "./history";
import "./history.css";
import { hint, useCommands, useDismiss } from "./shortcuts";

export function HistoryControls({
  history,
  disabled,
  restore,
}: {
  history: Timeline;
  disabled: boolean;
  restore: (index: number) => void;
}) {
  const { cursor, entries } = history;
  const [open, show] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const undo = cursor > 0 ? entries[cursor] : undefined;
  const redo = entries[cursor + 1];
  useCommands({
    undo: !disabled && !!undo && (() => restore(cursor - 1)),
    redo: !disabled && !!redo && (() => restore(cursor + 1)),
  });
  useDismiss("panel", open, () => {
    show(false);
    trigger.current?.focus();
  });
  useEffect(() => {
    function outside(e: PointerEvent) {
      if (open && !panel.current?.contains(e.target as Node)) show(false);
    }
    window.addEventListener("pointerdown", outside);
    return () => {
      window.removeEventListener("pointerdown", outside);
    };
  });
  useEffect(() => {
    if (open)
      panel.current
        ?.querySelector('[aria-current="step"]')
        ?.scrollIntoView?.({ block: "nearest" });
  }, [open, cursor]);
  return (
    <div
      className="history-tools"
      role="group"
      aria-label="Document history"
      ref={panel}
    >
      <ToolButton
        className="icon"
        label={undo ? "Undo " + undo.name : "Undo"}
        {...hint("undo")}
        disabled={disabled || !undo}
        onClick={() => restore(cursor - 1)}
      >
        <Undo2 />
      </ToolButton>
      <ToolButton
        className="icon"
        label={redo ? "Redo " + redo.name : "Redo"}
        {...hint("redo")}
        disabled={disabled || !redo}
        onClick={() => restore(cursor + 1)}
      >
        <Redo2 />
      </ToolButton>
      <button ref={trigger} aria-expanded={open} onClick={() => show(!open)}>
        <History />
        History
      </button>
      {open && (
        <section aria-label="History states">
          <div>
            Session history · {cursor + 1} of {entries.length}
          </div>
          {!entries[0]!.baseline && <small>Earlier states evicted</small>}
          <ol>
            {entries.map((entry, i) => (
              <li key={i}>
                <button
                  disabled={disabled || i === cursor}
                  aria-current={i === cursor ? "step" : undefined}
                  onClick={() => restore(i)}
                >
                  <span aria-hidden="true">{i === cursor ? "●" : i + 1}</span>
                  {entry.name}
                </button>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}
