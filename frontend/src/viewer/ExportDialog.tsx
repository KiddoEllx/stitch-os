import { ToolButton } from "../components/ToolButton";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { AlertTriangle, Download, FileText, X } from "lucide-react";
import type { Loaded } from "./load";
import { threadHex } from "./replay";
import "./export.css";

interface Report {
  label: string;
  commands: number;
  stitches: number;
  logical_jumps: number;
  trims: number;
  changes: number;
  emitted_jumps: number;
  records: number;
  file_bytes: number;
  start_mm: number[];
  placement_offset_mm: number[];
  final_units: number[];
  size_mm: number[];
  max_error_mm: number[];
  max_displacement_mm: number;
  thread_ids: string[];
  warnings: string[];
  hoop_checked: boolean;
}

export function ExportDialog({
  data,
  close,
}: {
  data: Loaded;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [strict, setStrict] = useState(false);
  const [saving, setSaving] = useState(false);
  useLayoutEffect(() => {
    const d = dialog.current!;
    const trigger = document.activeElement;
    d.showModal();
    d.querySelector("select")?.focus();
    return () => {
      d.close();
      if (trigger instanceof HTMLElement && trigger.isConnected)
        trigger.focus();
    };
  }, []);
  return (
    <dialog
      ref={dialog}
      className="dst"
      aria-labelledby="dst-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!saving) close();
      }}
    >
      <div className="dst-head">
        <div>
          <h2 id="dst-title">Export DST</h2>
          {data.replay.source?.design.layers.some(
            (l) =>
              l.visible &&
              l.objects.some(
                (o) => o.visible && o.parameters.stitch_type === "MANUAL",
              ),
          ) && (
            <p>
              Manual stitches are never split. DST rounds to 0.1 mm. A movement
              that collapses or exceeds 12.1 mm on either axis blocks export.
            </p>
          )}
          <p>
            <bdi>{data.replay.name}</bdi> · Rev {data.replay.revision} · Full
            plan
          </p>
        </div>
        <ToolButton
          className="icon"
          disabled={saving}
          label="Close export"
          onClick={close}
        >
          <X />
        </ToolButton>
      </div>
      <label className="policy">
        Trim policy
        <select
          value={strict ? "reject" : "three"}
          disabled={saving}
          onChange={(e) => setStrict(e.target.value === "reject")}
        >
          <option value="three">Three jumps per trim</option>
          <option value="reject">Strict · Reject trims</option>
        </select>
      </label>
      <Review
        close={close}
        key={String(strict)}
        data={data}
        strict={strict}
        saving={saving}
        setSaving={setSaving}
      />
    </dialog>
  );
}

function Review({
  close,
  data,
  strict,
  saving,
  setSaving,
}: {
  data: Loaded;
  close: () => void;
  strict: boolean;
  saving: boolean;
  setSaving: (v: boolean) => void;
}) {
  const [prepared, ready] = useState<{ report: Report; ticket: string }>();
  const [error, fail] = useState("");
  const [message, notify] = useState("");
  const lock = useRef(false);
  useEffect(() => {
    let active = true;
    const ticket = crypto.randomUUID();
    async function prepare() {
      await Promise.resolve();
      if (!active) return;
      try {
        const report = await invoke<Report>("prepare_dst", data.snapshot, {
          headers: {
            "x-ticket": ticket,
            "x-trims": strict ? "reject" : "three",
          },
        });
        if (active) ready({ report, ticket });
      } catch (e) {
        if (active) fail(String(e));
      }
    }
    void prepare();
    return () => {
      active = false;
      void invoke("discard_dst", { ticket }).catch(() => {});
    };
  }, [data, strict]);
  async function save(sheet: boolean) {
    if (!prepared || lock.current) return;
    lock.current = true;
    setSaving(true);
    fail("");
    notify("");
    try {
      const ok = await invoke<boolean>("save_dst", {
        ticket: prepared.ticket,
        sheet,
      });
      notify(
        ok ? (sheet ? "Thread sheet saved." : "DST saved.") : "Save canceled.",
      );
    } catch (e) {
      fail(String(e));
    } finally {
      lock.current = false;
      setSaving(false);
    }
  }
  if (!prepared)
    return error ? (
      <p role="alert">{error}</p>
    ) : (
      <p role="status">Checking the full plan…</p>
    );
  const p = prepared.report;
  const excluded =
    data.replay.source?.design.layers.flatMap((layer) =>
      layer.objects
        .filter((obj) => !layer.visible || !obj.visible)
        .map((obj) => (layer.name ?? layer.id) + " / " + (obj.name ?? obj.id)),
    ) ?? [];
  const palette = new Map(
    data.replay.threads.map((t, i) => [
      t.id,
      { ...t, rgb: data.replay.colors[i] },
    ]),
  );
  const rows = [
    ["Output span", p.size_mm.join(" × ") + " mm"],
    ["File", p.file_bytes.toLocaleString() + " bytes"],
    ["Sewn stitches", p.stitches],
    ["Color changes", p.changes],
    ["Source jumps / trims", p.logical_jumps + " / " + p.trims],
    ["Emitted jumps", p.emitted_jumps],
    ["Commands → records", p.commands + " → " + p.records],
    ["Header label", p.label],
    ["Start", p.start_mm.join(", ") + " mm"],
    ["Placement offset", p.placement_offset_mm.join(", ") + " mm"],
    ["Final offset", p.final_units.map((n) => n / 10).join(", ") + " mm"],
    ["Max displacement", p.max_displacement_mm.toFixed(5) + " mm"],
    [
      "Max X / Y error",
      p.max_error_mm.map((v) => v.toFixed(5)).join(" / ") + " mm",
    ],
    ["Usable hoop", p.hoop_checked ? "Checked" : "Unverified"],
  ];
  return (
    <>
      <div className="dst-body">
        <div className="dst-stats">
          <h3>File details</h3>
          {rows.map(([key, val]) => (
            <div className="metric" key={key}>
              {key}
              <b>{val}</b>
            </div>
          ))}
        </div>
        <div className="dst-review">
          {excluded.length > 0 && (
            <div className="warnings">
              <h3>Hidden · excluded from DST ({excluded.length})</h3>
              <ul>
                {excluded.map((name, i) => (
                  <li key={i}>{name}</li>
                ))}
              </ul>
            </div>
          )}
          <h3>Thread order</h3>
          <ol>
            {p.thread_ids.map((id, i) => {
              const t = palette.get(id)!;
              return (
                <li key={i}>
                  <span>{i + 1}.</span>
                  <i className="swatch" style={{ background: t.rgb }} />
                  <div>
                    <bdi>{t.name}</bdi> · <bdi>{id}</bdi>{" "}
                    <bdi>
                      {t.manufacturer} {t.catalog_number}
                    </bdi>
                  </div>
                  <small>{threadHex(t.color)}</small>
                </li>
              );
            })}
          </ol>
          <div className="warnings">
            <h3>
              <AlertTriangle />
              Operator checks
            </h3>
            <ul>
              {p.warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
              {data.replay.diagnostics.map((d, i) => (
                <li key={i}>{d.message}</li>
              ))}
            </ul>
          </div>
        </div>
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="dst-actions">
        <span role="status">{saving ? "Saving…" : message}</span>
        <button disabled={saving} onClick={() => save(true)}>
          <FileText />
          Save thread sheet
        </button>
        <button disabled={saving} onClick={close}>
          Cancel
        </button>
        <button
          className="export primary"
          disabled={saving}
          onClick={() => save(false)}
        >
          <Download />
          Save DST
        </button>
      </div>
    </>
  );
}
