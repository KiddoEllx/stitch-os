import { useLayoutEffect, useRef, useState } from "react";
import { Keyboard, Search, X } from "lucide-react";
import { hint, shortcuts, useCommands } from "./shortcuts";
import "./shortcuts.css";

const entries = Object.values(shortcuts);
const groups = [...new Set(entries.map((entry) => entry.group))];
const symbols: Record<string, string> = {
  ArrowLeft: "←",
  ArrowRight: "→",
  ArrowUp: "↑",
  ArrowDown: "↓",
};

export function KeyboardShortcuts() {
  const [open, show] = useState(false);
  useCommands({ help: () => show(true) });
  return (
    <>
      <button
        className="shortcut-trigger"
        {...hint("help")}
        aria-haspopup="dialog"
        aria-label={shortcuts.help.label}
        onClick={() => show(true)}
      >
        <Keyboard />
        <span>{shortcuts.help.label}</span>
      </button>
      {open && <Reference close={() => show(false)} />}
    </>
  );
}

function Reference({ close }: { close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [query, search] = useState("");
  useLayoutEffect(() => {
    const dialog = ref.current!;
    const trigger = document.activeElement;
    dialog.showModal();
    dialog.querySelector("input")?.focus();
    return () => {
      dialog.close();
      if (trigger instanceof HTMLElement && trigger.isConnected)
        trigger.focus();
    };
  }, []);
  const terms = query
    .trim()
    .toLowerCase()
    .replace(/\s*\+\s*/g, "+")
    .split(/\s+/);
  const results = entries.filter(({ group, label, keys, note }) =>
    terms.every((term) =>
      term.length === 1
        ? keys.some((key) => key.toLowerCase().split("+").includes(term))
        : [group, label, ...keys, note].join(" ").toLowerCase().includes(term),
    ),
  );
  return (
    <dialog
      ref={ref}
      className="shortcut-reference"
      aria-labelledby="shortcut-title"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <div className="shortcut-heading">
        <Keyboard />
        <h2 id="shortcut-title">{shortcuts.help.label}</h2>
        <button aria-label="Close shortcuts" className="icon" onClick={close}>
          <X />
        </button>
      </div>
      <label>
        <Search />
        <input
          dir="auto"
          aria-label="Search shortcuts"
          placeholder="Search by action or key"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
      </label>
      <p>
        Click or Tab to the canvas for letter keys. Text fields keep their own
        editing keys.
      </p>
      <div className="shortcut-list" tabIndex={0} key={query}>
        {!results.length && (
          <p role="status">No shortcuts found. Try a key or tool name.</p>
        )}
        {groups.map((group) => {
          const rows = results.filter((entry) => entry.group === group);
          return (
            rows.length > 0 && (
              <section key={group}>
                <h3>{group}</h3>
                <dl>
                  {rows.map(({ label, keys, note }) => (
                    <div key={label}>
                      <dt>{label}</dt>
                      <dd>
                        {keys.map((key) => (
                          <kbd key={key}>
                            {key
                              .split("+")
                              .map((k) => symbols[k] ?? k)
                              .join("+")}
                          </kbd>
                        ))}
                      </dd>
                      {note && <dd className="sub">{note}</dd>}
                    </div>
                  ))}
                </dl>
              </section>
            )
          );
        })}
      </div>
    </dialog>
  );
}
