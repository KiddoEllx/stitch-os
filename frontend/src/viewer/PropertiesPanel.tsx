import { useEffect, useState } from "react";
import { cancelField, useDismiss } from "./shortcuts";
import type { Replay, StitchSettings } from "./replay";
import type { PropertyChange } from "./selection";
import {
  chooseUnderlay,
  maximumFillStitch,
  underlayForm,
  type UnderlayDraft,
  type UnderlayKey,
} from "./underlay";
import "./properties.css";

export function selectionCount(
  r: Replay,
  ids: string[],
  roles = ["SOURCE", "UNDERLAY"],
) {
  if (!r.provenance) return;
  const selected = new Set(ids);
  let sewn = 0;
  for (const block of r.provenance)
    if (roles.includes(block.role) && selected.has(block.source.object_id))
      sewn += r.stitches[block.stop]! - r.stitches[block.start]!;
  return sewn;
}

function shared<T>(values: T[]) {
  return values.every((value) => value === values[0]) ? values[0] : undefined;
}

function pattern(p: StitchSettings) {
  if (!p.stagger) return "0";
  const { cycle_rows, offset_fraction } = p.stagger;
  return cycle_rows <= 4 && offset_fraction === 1 / cycle_rows
    ? String(cycle_rows)
    : "custom";
}

const lengths = {
  stitch_length_mm: "Stitch length",
  same_side_spacing_mm: "Same-side spacing",
  maximum_stitch_length_mm: "Maximum stitch length",
  piece: "Maximum split piece",
  pull_compensation_mm: "Pull compensation",
  row_spacing_mm: "Row spacing",
  angle_deg: "Angle",
};
type Field = keyof typeof lengths;
type Draft = Partial<
  Record<Field | "split" | "stagger" | "stitch_type", string>
> &
  UnderlayDraft;
type Props = {
  anglePreview?: number;
  r: Replay;
  ids: string[];
  stitchesOnly: boolean;
  busy: boolean;
  result?: string;
  setDirty: (value: boolean) => void;
  commit: (change: PropertyChange) => void;
};

export function PropertiesPanel({
  anglePreview,
  r,
  ids,
  stitchesOnly,
  busy,
  result,
  setDirty,
  commit,
}: Props) {
  const [draft, setDraft] = useState<Draft>({});
  const dirty = Object.keys(draft).length > 0;
  useDismiss("draft", dirty && !busy, () => setDraft({}));
  useEffect(() => {
    setDirty(dirty);
    return () => setDirty(false);
  }, [dirty, setDirty]);

  if (!r.source)
    return (
      <div>Read-only project. Stitch generation settings are unavailable.</div>
    );
  if (stitchesOnly)
    return (
      <div>
        Stitches is read-only. Switch to Both or Design outlines to edit
        properties.
      </div>
    );
  if (!ids.length)
    return (
      <div>
        Select an object on the canvas or in Layers to edit stitch properties.
        Hidden and locked objects are read-only.
      </div>
    );
  const lookup = new Map(
    r.source.design.layers
      .filter((l) => l.visible && !l.locked)
      .flatMap((l) =>
        l.objects
          .filter((o) => o.visible && !o.locked)
          .map((o) => [o.id, o] as const),
      ),
  );
  const objects = ids.map((id) => lookup.get(id)!);
  if (objects.some((o) => !o))
    return <div>Select visible, unlocked objects on an unlocked layer.</div>;
  const first = objects[0]!;
  const params = objects.map((o) => o.parameters);
  const type = shared(params.map((p) => p.stitch_type));
  const running = params.every((p) =>
    ["RUNNING", "TRIPLE_RUNNING"].includes(p.stitch_type),
  );
  const satin = type === "SATIN";
  const tatami = type === "TATAMI_FILL";
  const hasFill = params.some((p) => p.stitch_type === "TATAMI_FILL");
  const length = params.every((p) =>
    ["RUNNING", "TRIPLE_RUNNING", "TATAMI_FILL"].includes(p.stitch_type),
  );
  const canFill =
    running &&
    ids.length === 1 &&
    r.design?.paths.some(
      ({ target }) => target?.object_id === first.id && target.can_fill,
    );
  const threadId = shared(objects.map((o) => o.thread_id));
  const thread = r.threads.findIndex((t) => t.id === threadId);
  const count = selectionCount(r, ids);
  const underlaid = selectionCount(r, ids, ["UNDERLAY"]);
  const underlay =
    type === "SATIN" || type === "TATAMI_FILL"
      ? underlayForm(type, params, draft)
      : undefined;
  const skipped = r.diagnostics.filter(
    (d) =>
      ["UNDERLAY_SKIPPED", "UNDERLAY_PARTIAL"].includes(d.code) &&
      ids.includes(d.source_object_id ?? ""),
  );
  const split = shared(params.map((p) => (p.split ? "on" : "off")));
  const splitOn = (draft.split ?? split) === "on";
  const patch: PropertyChange["properties"] = {};
  const errors: Partial<Record<Field | UnderlayKey, string>> = {
    ...underlay?.errors,
  };
  if (underlay?.patch) patch.underlay = underlay.patch;
  const fields: Field[] = [];
  if (tatami) fields.push("row_spacing_mm");
  if (length) fields.push("stitch_length_mm");
  if (tatami) fields.push("angle_deg");
  if (satin) fields.push("same_side_spacing_mm", "maximum_stitch_length_mm");
  if (satin || tatami) fields.push("pull_compensation_mm");
  if (splitOn) fields.push("piece");
  const initial = (key: Field) =>
    shared(
      params.map((p) =>
        key === "piece"
          ? p.split?.maximum_piece_length_mm
          : key === "same_side_spacing_mm"
            ? 2 * p.spacing_mm!
            : p[key],
      ),
    );

  for (const key of fields) {
    const raw = draft[key];
    if (raw === undefined) continue;
    const n = Number(raw);
    if (!raw || !Number.isFinite(n)) errors[key] = "Enter a finite number.";
    else if (key === "angle_deg") {
      if (n < 0 || n >= 360) errors[key] = "Use 0° up to, but excluding, 360°.";
    } else if (key !== "pull_compensation_mm" && n <= 0)
      errors[key] = "Enter a positive length.";
    else if (key === "stitch_length_mm" && hasFill && n > maximumFillStitch)
      errors[key] = `Tatami allows up to ${maximumFillStitch} mm.`;
    if (key === "piece") patch.split = { maximum_piece_length_mm: n };
    else patch[key] = n;
  }
  if (draft.split === "off") patch.split = null;
  if (draft.split === "on" && draft.piece === undefined)
    errors.piece = "Set a piece length to enable splitting.";
  if (
    satin &&
    params.some((p) => {
      const limit =
        patch.maximum_stitch_length_mm ?? p.maximum_stitch_length_mm!;
      const piece = patch.split === undefined ? p.split : patch.split;
      return piece && piece.maximum_piece_length_mm > limit;
    })
  )
    errors.maximum_stitch_length_mm =
      "The maximum must cover every split piece.";
  if (draft.stitch_type) patch.stitch_type = draft.stitch_type;
  if (draft.stagger) {
    const rows = Number(draft.stagger);
    patch.stagger = rows
      ? { cycle_rows: rows, offset_fraction: 1 / rows }
      : null;
  }
  const invalid = Object.keys(errors).length > 0;
  function change(key: keyof Draft, text: string, original?: number | string) {
    let next = { ...draft };
    if (
      text === String(original) ||
      (typeof original === "number" && text && Number(text) === original)
    )
      delete next[key];
    else next[key] = text;
    if (key === "split") delete next.piece;
    if (key === "underlay") next = chooseUnderlay(next, text);
    setDraft(next);
  }
  function choice(
    key: "stitch_type" | "split" | "stagger" | "underlay",
    label: string,
    value: string | undefined,
    options: Record<string, string>,
  ) {
    return (
      <label>
        {label}
        <select
          name={key}
          value={draft[key] ?? value ?? ""}
          onChange={(e) => change(key, e.target.value, value)}
        >
          {!value && (
            <option value="" disabled>
              Mixed
            </option>
          )}
          {value === "custom" && (
            <option value="custom" disabled>
              {key === "underlay" ? "Custom layers" : "Custom repeat"}
            </option>
          )}
          {Object.entries(options).map(([k, name]) => (
            <option key={k} value={k}>
              {name}
            </option>
          ))}
        </select>
      </label>
    );
  }
  function numeric(key: Field) {
    const original = initial(key);
    const label =
      lengths[key] +
      (key === "pull_compensation_mm"
        ? satin
          ? " per side"
          : " · boundary offset"
        : "");
    return entry(key, label, original);
  }
  function entry(
    key: Field | UnderlayKey,
    label: string,
    original?: number | null,
  ) {
    return (
      <div key={key}>
        <label>
          {label} ({key === "angle_deg" ? "°" : "mm"})
          <input
            type="number"
            name={key}
            step="any"
            value={
              (key === "angle_deg" ? anglePreview : undefined) ??
              draft[key] ??
              original ??
              ""
            }
            placeholder={
              original === undefined && ids.length > 1 ? "Mixed" : undefined
            }
            aria-invalid={!!errors[key]}
            aria-describedby={errors[key] ? key + "-error" : undefined}
            onChange={(e) => change(key, e.target.value, original ?? undefined)}
          />
        </label>
        {errors[key] && (
          <p role="alert" id={key + "-error"}>
            {errors[key]}
          </p>
        )}
      </div>
    );
  }
  return (
    <div className="stitch-properties">
      <h3>
        {ids.length === 1
          ? (first.name ?? first.id)
          : ids.length + " objects selected"}
      </h3>
      <div className="sub">
        {type?.replaceAll("_", " ") ?? "Mixed stitch types"} ·{" "}
        {count == null ? "Count unavailable" : count + " sewn"}
        {!!underlaid && ` · ${underlaid} underlay`}
      </div>
      <div className="active">
        {thread >= 0 ? (
          <>
            <i className="swatch" style={{ background: r.colors[thread] }} />
            <bdi>{r.threads[thread]!.name}</bdi> · {threadId}
          </>
        ) : (
          "Mixed threads"
        )}
      </div>
      {result && (
        <div className="property-result" role="status">
          {result}
        </div>
      )}
      {type === "MANUAL" ? (
        <p>
          Each target is one stitch. Use Digitize → Edit manual points to change
          the sequence.
        </p>
      ) : !fields.length ? (
        <p>
          No shared stitch settings. Select objects with compatible stitch
          types.
        </p>
      ) : (
        <form
          noValidate
          onKeyDown={(e) => {
            cancelField(e, () => setDraft({}));
          }}
          onSubmit={(e) => {
            e.preventDefault();
            if (invalid || !dirty || busy) return;
            commit({ object_ids: ids, properties: patch });
            setDraft({});
          }}
        >
          <fieldset disabled={busy}>
            {running && (
              <>
                {choice("stitch_type", "Stitch type", type, {
                  RUNNING: "Running",
                  TRIPLE_RUNNING: "Triple Running",
                })}
                {(draft.stitch_type ?? type) === "TRIPLE_RUNNING" && (
                  <div className="sub">
                    {shared(params.map((p) => p.repeat_count ?? 3)) ?? "Mixed"}{" "}
                    traversals per span, alternating forward and back. The last
                    traversal ends forward.
                  </div>
                )}
              </>
            )}
            {tatami && (
              <div className="sub">
                Smaller spacing makes rows denser. Length is limited to 4 mm.
              </div>
            )}
            {fields.filter((k) => k !== "piece").map(numeric)}
            {satin && (
              <>
                {choice("split", "Split long stitches", split, {
                  off: "Off",
                  on: "On",
                })}
                {splitOn && numeric("piece")}
              </>
            )}
            {tatami && (
              <>
                {choice(
                  "stagger",
                  "Stagger pattern",
                  shared(params.map(pattern)),
                  {
                    "0": "None · balanced",
                    "2": "Half",
                    "3": "Third",
                    "4": "Quarter",
                  },
                )}
                <div className="sub">
                  Positive compensation expands the outside and shrinks holes.
                </div>
              </>
            )}
            {underlay && (
              <>
                {choice(
                  "underlay",
                  "Underlay",
                  underlay.original,
                  underlay.choices,
                )}
                {underlay.groups.map(({ kind, name, fields }) => (
                  <div
                    key={kind}
                    role="group"
                    aria-label={name + " settings"}
                    className="underlay-layer"
                  >
                    <div className="sub">{name} · Not tested on fabric</div>
                    {fields.map((f) => entry(f.key, f.label, f.value))}
                  </div>
                ))}
                {skipped.map((d, i) => (
                  <p key={i} role="status">
                    {d.message}
                  </p>
                ))}
              </>
            )}
            <div className="property-actions">
              <button
                type="submit"
                className="primary"
                disabled={invalid || !dirty}
              >
                Apply
              </button>
              <button
                type="button"
                disabled={!dirty}
                onClick={() => setDraft({})}
              >
                Cancel
              </button>
            </div>
            {canFill && (
              <div className="property-copy">
                <button
                  type="button"
                  disabled={dirty}
                  onClick={() =>
                    commit({
                      object_ids: ids,
                      properties: {},
                      create_tatami: true,
                    })
                  }
                >
                  Create Tatami copy
                </button>
                <div className="sub">
                  Both objects will sew. The fill runs immediately before this
                  outline.
                </div>
              </div>
            )}
          </fieldset>
        </form>
      )}
    </div>
  );
}
