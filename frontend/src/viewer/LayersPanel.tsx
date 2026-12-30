import { useEffect, useState, type PointerEvent } from "react";
import { cancelField, useDismiss } from "./shortcuts";
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  Copy,
  Ellipsis,
  Eye,
  EyeOff,
  GripVertical,
  Lock,
  LockOpen,
  Plus,
  Trash2,
} from "lucide-react";
import type { Layer, Replay } from "./replay";
import type { LayerChange } from "./selection";
import "./layers.css";

type ObjectItem = Layer["objects"][number];
type Target = { layer_id: string } | { object_ids: string[] };
type Drop = { key: string; after: boolean; change: LayerChange };
const writable = (l: Layer) => l.visible && !l.locked;

// Address insertion points by the next remaining sibling, even across layers.
function insertion(
  layers: Layer[],
  moving: Target,
  layer: Layer,
  obj: ObjectItem | undefined,
  after: boolean,
): Drop | null {
  const isLayer = "layer_id" in moving;
  if (!isLayer && !writable(layer)) return null;
  const siblings = isLayer ? layers : layer.objects;
  const target = isLayer ? layer : obj;
  const ids = isLayer ? [moving.layer_id] : moving.object_ids;
  if (target && ids.includes(target.id)) return null;
  const index = target
    ? siblings.findIndex((item) => item.id === target.id) + Number(after)
    : siblings.length;
  const before_id = siblings
    .slice(index)
    .find((item) => !ids.includes(item.id))?.id;
  return {
    key: !isLayer && obj ? "object-" + obj.id : "layer-" + layer.id,
    after: !target || after,
    change: {
      action: "move",
      ...moving,
      destination_id: isLayer ? undefined : layer.id,
      before_id,
    },
  };
}

export function LayersPanel({
  r,
  readOnly,
  busy,
  active,
  setActive,
  selected,
  select,
  commit,
}: {
  r: Replay;
  readOnly: boolean;
  busy: boolean;
  active?: string;
  setActive: (id: string) => void;
  selected: string[];
  select: (ids: string[]) => void;
  commit: (edit: LayerChange) => void;
}) {
  const layers = r.source?.design.layers ?? r.reviewLayers ?? [];
  const [collapsed, collapse] = useState<string[]>([]);
  const [menu, open] = useState("");
  const [drag, start] = useState<Target | null>(null);
  const [marker, mark] = useState<Drop | null>(null);
  const blocked = readOnly || busy;
  function cancel() {
    start(null);
    mark(null);
  }
  useDismiss("drag", !!drag, cancel);
  useDismiss("panel", !!menu, () => open(""));
  useEffect(() => {
    if (!drag) return;
    window.addEventListener("blur", cancel);
    return () => {
      window.removeEventListener("blur", cancel);
    };
  }, [drag]);
  function drop(e: PointerEvent) {
    if (!drag || blocked) return null;
    const row = document
      .elementFromPoint(e.clientX, e.clientY)
      ?.closest<HTMLElement>("[data-layer]");
    const layer = layers.find((l) => l.id === row?.dataset.layer);
    if (!row || !layer) return null;
    const obj = layer.objects.find((o) => o.id === row.dataset.object);
    const rect = row.getBoundingClientRect();
    return insertion(
      layers,
      drag,
      layer,
      obj,
      e.clientY >= rect.top + rect.height / 2,
    );
  }
  function send(change: LayerChange) {
    if (blocked) return;
    open("");
    commit(change);
  }
  function create() {
    const names = new Set(layers.map((l) => l.name));
    let n = layers.length + 1;
    while (names.has("Layer " + n)) n++;
    send({ action: "create", name: "Layer " + n });
  }
  function row(layer: Layer, obj?: ObjectItem) {
    const item = obj ?? layer;
    const key = (obj ? "object-" : "layer-") + item.id;
    const name = item.name ?? item.id;
    const locked = layer.locked || item.locked;
    const visible = layer.visible && item.visible;
    const chosen = !!obj && selected.includes(obj.id);
    const drawing = !readOnly && !obj && active === layer.id;
    const expanded = !collapsed.includes(layer.id);
    const single = obj ? { object_ids: [obj.id] } : { layer_id: layer.id };
    const group: Target = obj
      ? { object_ids: chosen ? selected : [obj.id] }
      : { layer_id: layer.id };
    const protectedGroup =
      locked || (!obj && layer.objects.some((o) => o.locked));
    const thread = obj
      ? r.threads.findIndex((t) => t.id === obj.thread_id)
      : -1;
    const count = obj ? (chosen ? selected.length : 1) : layer.objects.length;
    const visibility = (!visible ? "Show " : "Hide ") + name;
    const lock = (locked ? "Unlock " : "Lock ") + name;
    const markerSide =
      marker?.key === key ? (marker.after ? "after" : "before") : undefined;
    const ids = obj && chosen ? selected : [item.id];
    const siblings = obj ? layer.objects : layers;
    const positions =
      menu === key
        ? siblings.flatMap((s, i) => (ids.includes(s.id) ? [i] : []))
        : [];
    function step(index: number, after: boolean) {
      const adjacent = siblings[index];
      if (!adjacent) return null;
      return obj
        ? insertion(layers, group, layer, layer.objects[index], after)
        : insertion(layers, group, layers[index]!, undefined, after);
    }
    const up = positions.length ? step(positions[0]! - 1, false) : null,
      down = positions.length ? step(positions.at(-1)! + 1, true) : null;
    return (
      <div
        key={key}
        className={obj ? "object-entry" : "layer-entry"}
        data-insert={markerSide}
      >
        <div
          className="layer-row"
          data-object={obj?.id}
          data-layer={layer.id}
          data-selected={chosen}
          data-active={drawing}
          data-visible={visible}
        >
          {!readOnly && (
            <span
              className="drag-grip"
              title={"Drag " + name + " to reorder"}
              data-disabled={busy || protectedGroup}
              onPointerDown={(e) => {
                if (e.button !== 0 || busy || protectedGroup || drag) return;
                e.preventDefault();
                e.currentTarget.setPointerCapture(e.pointerId);
                start(group);
              }}
              onPointerMove={(e) => {
                if (!drag) return;
                const aside = e.currentTarget.closest("aside")!;
                const rect = aside.getBoundingClientRect();
                if (e.clientY < rect.top + 32) aside.scrollTop -= 16;
                if (e.clientY > rect.bottom - 32) aside.scrollTop += 16;
                mark(drop(e));
              }}
              onPointerUp={(e) => {
                const dest = drop(e);
                cancel();
                if (dest) send(dest.change);
              }}
              onPointerCancel={cancel}
              onLostPointerCapture={cancel}
            >
              <GripVertical />
            </span>
          )}
          {!obj && (
            <button
              aria-expanded={expanded}
              aria-label={(expanded ? "Collapse " : "Expand ") + name}
              onClick={() =>
                collapse(
                  expanded
                    ? [...collapsed, layer.id]
                    : collapsed.filter((id) => id !== layer.id),
                )
              }
            >
              {expanded ? <ChevronDown /> : <ChevronRight />}
            </button>
          )}
          <button
            className="entry-name"
            disabled={blocked || locked || !visible}
            aria-pressed={obj ? chosen : drawing}
            title={
              obj
                ? name +
                  " · " +
                  obj.parameters.stitch_type +
                  " · " +
                  obj.thread_id
                : "Draw on " + name
            }
            aria-label={(obj ? "Select " : "Draw on ") + name}
            onClick={(e) => {
              if (!obj) {
                setActive(layer.id);
                return;
              }
              const multi = e.ctrlKey || e.shiftKey || e.metaKey;
              select(
                !multi
                  ? [obj.id]
                  : chosen
                    ? selected.filter((id) => id !== obj.id)
                    : [...selected, obj.id],
              );
            }}
          >
            {obj && (
              <i className="swatch" style={{ background: r.colors[thread] }} />
            )}
            <span>
              <bdi>{name}</bdi>
              <small>
                {obj
                  ? obj.parameters.stitch_type.replaceAll("_", " ") +
                    " · " +
                    obj.thread_id
                  : (drawing ? "Drawing · " : "") +
                    count +
                    (count === 1 ? " object" : " objects")}
              </small>
            </span>
          </button>
          <button
            aria-label={visibility}
            title={obj && !layer.visible ? "Hidden by layer" : visibility}
            disabled={blocked || locked || (!!obj && !layer.visible)}
            onClick={() => send({ ...single, action: "visibility" })}
          >
            {visible ? <Eye /> : <EyeOff />}
          </button>
          <button
            aria-label={lock}
            title={obj && layer.locked ? "Locked by layer" : lock}
            disabled={blocked || (!!obj && layer.locked)}
            onClick={() => send({ ...single, action: "lock" })}
          >
            {locked ? <Lock /> : <LockOpen />}
          </button>
          {!readOnly && (
            <button
              aria-label={"Actions for " + name}
              title="Rename, move, duplicate or delete"
              aria-expanded={menu === key}
              disabled={busy || locked}
              onClick={() => open(menu === key ? "" : key)}
            >
              <Ellipsis />
            </button>
          )}
        </div>
        {menu === key && !readOnly && !locked && (
          <div
            className="layer-actions"
            onKeyDown={(e) => {
              cancelField(e, () => open(""));
            }}
          >
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const name = String(
                  new FormData(e.currentTarget).get("name"),
                ).trim();
                if (name) send({ ...single, action: "rename", name });
              }}
            >
              <input
                aria-label="Name"
                disabled={busy}
                name="name"
                defaultValue={name}
                required
                pattern=".*\S.*"
              />
              <button disabled={busy}>Rename</button>
            </form>
            {obj && count > 1 && (
              <small>
                {count} selected · Move, duplicate or delete together
              </small>
            )}
            <div>
              <button
                aria-label="Move up"
                title="Move up"
                disabled={busy || protectedGroup || !up}
                onClick={() => up && send(up.change)}
              >
                <ArrowUp />
              </button>
              <button
                aria-label="Move down"
                title="Move down"
                disabled={busy || protectedGroup || !down}
                onClick={() => down && send(down.change)}
              >
                <ArrowDown />
              </button>
              <button
                aria-label="Duplicate"
                title="Duplicate"
                disabled={busy || protectedGroup}
                onClick={() => send({ ...group, action: "duplicate" })}
              >
                <Copy />
              </button>
              <button
                aria-label="Delete"
                title="Delete"
                disabled={busy || protectedGroup}
                onClick={() => {
                  if (
                    window.confirm(
                      "Delete " +
                        (obj ? "" : name + " and ") +
                        count +
                        " object" +
                        (count === 1 ? "" : "s") +
                        "? This cannot be undone.",
                    )
                  )
                    send({ ...group, action: "delete" });
                }}
              >
                <Trash2 />
              </button>
            </div>
            {obj && (
              <select
                aria-label="Move to layer"
                disabled={busy || protectedGroup}
                value=""
                onChange={(e) =>
                  send({
                    ...group,
                    action: "move",
                    destination_id: e.target.value,
                  })
                }
              >
                <option value="" disabled>
                  Move to end of…
                </option>
                {layers.filter(writable).map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name ?? l.id}
                  </option>
                ))}
              </select>
            )}
            {protectedGroup && (
              <small>
                Unlock child objects to move, duplicate or delete this layer.
              </small>
            )}
          </div>
        )}
        {!obj && expanded && layer.objects.map((o) => row(layer, o))}
      </div>
    );
  }
  return (
    <section className="layer-manager" aria-label="Layers and objects">
      <div className="order-heading">
        <h3>{r.source ? "Sewing order" : "Saved layer order"}</h3>
        {!readOnly && (
          <button disabled={busy} onClick={create}>
            <Plus /> New layer
          </button>
        )}
      </div>
      <p className="sub">
        {r.source
          ? "First sewn at the top · Hidden objects are excluded from sewing and DST."
          : "Read-only · Imported plans retain their saved stitches."}
      </p>
      {readOnly && r.source && <p>Choose Both or Design outlines to edit.</p>}
      {!readOnly && !active && <p>Show, unlock or create a layer to draw.</p>}
      {!readOnly && (
        <div className="sub">
          Click a layer to draw on it. Shift-click objects to select together.
        </div>
      )}
      {layers.map((l) => row(l))}
    </section>
  );
}
