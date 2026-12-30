import { useEffect, useMemo, useState } from "react";
import { threadHex, type Replay } from "./replay";
import type { ThreadChange } from "./selection";
import { ThreadForm } from "./ThreadForm";
import "./threads.css";

type Props = {
  r: Replay;
  ids: string[];
  busy: boolean;
  readOnly: boolean;
  active: number;
  setActive: (index: number) => void;
  setDirty: (dirty: boolean) => void;
  commit: (change: ThreadChange, accepted: (next: Replay) => void) => void;
};

function usage(r: Replay) {
  const layers = r.source?.design.layers ?? r.reviewLayers;
  const counts = new Map(
    r.threads.map((t) => [
      t.id,
      { total: 0, hidden: 0, locked: 0, editable: 0 },
    ]),
  );
  const editable = new Map<string, string>();
  for (const layer of layers ?? [])
    for (const obj of layer.objects) {
      const count = counts.get(obj.thread_id)!;
      const hidden = !layer.visible || !obj.visible;
      const locked = layer.locked || obj.locked;
      count.total++;
      if (hidden) count.hidden++;
      if (locked) count.locked++;
      if (!hidden && !locked) {
        count.editable++;
        editable.set(obj.id, obj.thread_id);
      }
    }
  return { counts, editable, known: !!layers };
}

export function ThreadsPanel({
  r,
  ids,
  busy,
  readOnly,
  active,
  setActive,
  setDirty,
  commit,
}: Props) {
  const [search, filter] = useState("");
  const [chosen, choose] = useState(r.threads[active]!.id);
  const [editing, edit] = useState<"create" | "edit" | "fork" | null>(null);
  useEffect(() => {
    setDirty(!!editing);
    return () => setDirty(false);
  }, [editing, setDirty]);
  const { counts, editable, known } = useMemo(() => usage(r), [r]);
  const drawing = r.threads[active]!;
  const selected = r.threads.find((t) => t.id === chosen) ?? drawing;
  const count = counts.get(selected.id)!;
  const canAssign =
    ids.length > 0 &&
    ids.every((id) => editable.has(id)) &&
    ids.some((id) => editable.get(id) !== selected.id);
  const query = search.trim().toLowerCase();
  const matches = r.threads.filter((t) =>
    [t.name, t.id, t.manufacturer, t.catalog_number, threadHex(t.color)]
      .join(" ")
      .toLowerCase()
      .includes(query),
  );
  const full = r.threads.length >= 1024;
  const creating = editing === "create";
  const fork = editing === "fork";
  function submit(
    action: ThreadChange["thread_action"],
    details?: ThreadChange["details"],
  ) {
    if (readOnly || busy) return;
    commit(
      {
        thread_action: action,
        active_id: drawing.id,
        thread_id: action === "create" ? undefined : selected.id,
        object_ids: action === "assign" ? ids : undefined,
        details,
      },
      (next) => {
        if (next.threads.length !== r.threads.length) {
          filter("");
          choose(action === "delete" ? drawing.id : next.threads.at(-1)!.id);
        }
      },
    );
    edit(null);
  }
  if (editing && !readOnly)
    return (
      <div className="thread-manager">
        <h3>
          {creating
            ? "New thread"
            : fork
              ? "New thread for editable objects"
              : "Edit shared thread"}
        </h3>
        <div className="sub">
          {creating
            ? "Adds a palette entry. Drawing and existing objects stay unchanged."
            : fork
              ? "Visible, unlocked uses of " +
                selected.id +
                " receiving a new ID · " +
                count.editable +
                ". Locked and hidden uses keep the original."
              : "All uses of " +
                selected.id +
                " will change. Affected objects · " +
                count.total +
                " (" +
                count.hidden +
                " hidden)"}
        </div>
        <ThreadForm
          original={creating ? undefined : selected}
          busy={busy}
          cancel={() => edit(null)}
          apply={
            creating
              ? "Create thread"
              : fork
                ? "Create and assign"
                : "Apply everywhere"
          }
          save={(details) => submit(editing, details)}
        />
      </div>
    );
  return (
    <div className="thread-manager">
      <h3>
        Project palette <span>{r.threads.length}</span>
      </h3>
      {readOnly ? (
        <div className="sub">
          {r.source
            ? "Stitches is read-only. Switch to Both or Design outlines to edit."
            : "Read-only project. Regeneration settings are unavailable."}
        </div>
      ) : (
        <div className="thread-drawing">
          <i className="swatch" style={{ background: r.colors[active] }} />
          Pen &amp; Shapes ·{" "}
          <bdi>
            {drawing.name} ({drawing.id})
          </bdi>
        </div>
      )}
      <div className="thread-search">
        <input
          type="search"
          aria-label="Search threads"
          placeholder="Search threads"
          value={search}
          onChange={(e) => filter(e.target.value)}
        />
        {!readOnly && (
          <button disabled={busy || full} onClick={() => edit("create")}>
            New thread
          </button>
        )}
      </div>
      <div className="thread-list">
        {matches.map((t) => {
          const c = counts.get(t.id)!;
          const hex = threadHex(t.color);
          return (
            <button
              key={t.id}
              aria-pressed={selected.id === t.id}
              onClick={() => choose(t.id)}
            >
              <i className="swatch" style={{ background: hex }} />
              <span>
                <bdi>{t.name}</bdi> · <bdi>{t.id}</bdi>
                <small>
                  {hex} ·{" "}
                  {known
                    ? c.total +
                      (c.total === 1 ? " object" : " objects") +
                      (c.hidden ? " · " + c.hidden + " hidden" : "")
                    : "Usage unavailable"}
                </small>
                {(t.manufacturer || t.catalog_number) && (
                  <small>
                    {[t.manufacturer, t.catalog_number]
                      .filter(Boolean)
                      .join(" · ")}
                  </small>
                )}
              </span>
            </button>
          );
        })}
        {!matches.length && <div className="sub">No matching threads.</div>}
      </div>
      {!readOnly && matches.includes(selected) && (
        <section>
          <h3>
            <bdi>
              {selected.name} · {selected.id}
            </bdi>
          </h3>
          <fieldset disabled={busy}>
            <button
              disabled={drawing.id === selected.id}
              onClick={() => setActive(r.threads.indexOf(selected))}
            >
              {drawing.id === selected.id
                ? "Active for Pen & Shapes"
                : "Set active for Pen & Shapes"}
            </button>
            <button
              className="primary"
              disabled={!canAssign}
              onClick={() => submit("assign")}
            >
              Assign to selection ({ids.length})
            </button>
            {count.locked ? (
              <>
                <p>Shared edits blocked · {count.locked} locked</p>
                <button
                  disabled={full || !count.editable}
                  onClick={() => edit("fork")}
                >
                  New for editable uses ({count.editable})
                </button>
              </>
            ) : (
              <button onClick={() => edit("edit")}>
                Edit everywhere ({count.total})
              </button>
            )}
            <div className="thread-channels">
              <button disabled={full} onClick={() => submit("duplicate")}>
                Duplicate
              </button>
              <button
                disabled={count.total > 0 || drawing.id === selected.id}
                onClick={() => {
                  if (
                    window.confirm(
                      "Delete unused thread " +
                        selected.name +
                        " (" +
                        selected.id +
                        ")?",
                    )
                  )
                    submit("delete");
                }}
              >
                Delete unused
              </button>
            </div>
          </fieldset>
          {full && (
            <p>
              Palette limit reached. Remove an unused thread to add another.
            </p>
          )}
        </section>
      )}
      <section>
        <h3>
          Sewing order{" "}
          <span>
            {r.changes} {r.changes === 1 ? "change" : "changes"}
          </span>
        </h3>
        {r.threadOrder.length ? (
          <ol aria-label="Sewing order">
            {r.threadOrder.map((index, i) => {
              const t = r.threads[index]!;
              return (
                <li key={i} title={t.name + " · " + threadHex(t.color)}>
                  <i
                    className="swatch"
                    style={{ background: r.colors[index] }}
                  />
                  <bdi>{t.id}</bdi>
                </li>
              );
            })}
          </ol>
        ) : (
          <div className="sub">No visible stitches.</div>
        )}
      </section>
    </div>
  );
}
