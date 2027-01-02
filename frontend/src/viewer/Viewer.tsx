import { ToolButton } from "../components/ToolButton";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  FolderOpen,
  FilePlus2,
  Download,
  PanelRight,
  Pause,
  Play,
  Save,
  SaveAll,
  SkipBack,
  SkipForward,
  X,
} from "lucide-react";
import { Surface } from "./Surface";
import { referenceKey } from "./reference";
import { useReference, type CommitReference } from "./useReference";
import { spaceError } from "./portable";
import { ImportReference, ReferencePanel } from "./ReferencePanel";
import {
  ImageEditor,
  previewImage,
  type ImageDraft,
  type ImageTool,
} from "./ImageEditor";
import { view } from "./imageGeometry";
import { useEnhancement } from "./useEnhancement";
import { useTrace } from "./useTrace";
import type { ViewMode } from "./outlines";
import {
  InspectorPanel,
  useInspector,
  type InspectorTab,
} from "./InspectorPanel";
import { PropertiesPanel, selectionCount } from "./PropertiesPanel";
import { ExportDialog } from "./ExportDialog";
import {
  advance,
  sourceAt,
  stepStitch,
  togglePlay,
  type Replay,
} from "./replay";
import { load, type Input, type NativeInput } from "./load";
import { ProjectFiles, type DocumentState } from "./projectFiles";
import { useProjectActions } from "./ProjectActions";
import {
  translate,
  unchanged,
  valid,
  type Edit,
  type Change,
  type LayerChange,
  type ProfileChange,
  type PropertyChange,
  type ThreadChange,
} from "./selection";
import {
  usePaths,
  type Drawing,
  type PathEditor,
  type PathTool,
} from "./usePaths";
import { useSelection, type Draft, type Editor } from "./useSelection";
import { TransformPanel } from "./TransformPanel";
import { ShapePanel } from "./ShapePanel";
import { digitTools, fillAngle } from "./useDigitize";
import { PointEditor } from "./DigitizeTools";
import { LayersPanel } from "./LayersPanel";
import { LockStitches } from "./LockStitches";
import { ThreadsPanel } from "./ThreadsPanel";
import { actionName, matchesSource, record, type Timeline } from "./history";
import { HistoryControls } from "./HistoryControls";
import { KeyboardShortcuts } from "./KeyboardShortcuts";
import {
  ShortcutContext,
  hint,
  shortcuts,
  type Commands,
  useCommands,
  useDismiss,
  useKeyboard,
} from "./shortcuts";
import "./viewer.css";

function regenerationWarning(replay: Replay, recovered: boolean) {
  if (replay.savedStitches === undefined) return "";
  const before = replay.savedStitches.toLocaleString();
  const after = replay.penetrations.length.toLocaleString();
  return (
    "The saved stitches did not match this version of STITCH OS, so they were regenerated from the design. " +
    `Stitches: ${before} saved, ${after} now. Check them before exporting. ` +
    (recovered
      ? "The recovery copy stays unchanged until you edit or save."
      : "The file on disk stays unchanged until you save.")
  );
}

type ViewerProps = { initial?: NativeInput; back?: () => void };
export function Viewer(props: ViewerProps) {
  const keyboard = useKeyboard();
  return (
    <ShortcutContext value={keyboard}>
      <DocumentViewer {...props} />
    </ShortcutContext>
  );
}

function DocumentViewer({ initial, back }: ViewerProps) {
  const [request, setRequest] = useState<{
    input: Input;
    id: number;
    token: number;
    discard?: boolean;
    edit?: Edit;
    name?: string;
    restore?: { index: number; source: Edit["source"] };
    accepted?: (next: Replay) => void;
  } | null>({
    input: initial ?? "motif",
    id: 0,
    token: 0,
  });
  const [current, setCurrent] = useState<DocumentState | null>(null);
  const [error, setError] = useState("");
  const [warning, setWarning] = useState("");
  const [exporting, setExporting] = useState(false);
  const [draft, preview] = useState<Draft | null>(null);
  const [drawing, draw] = useState<Drawing | null>(null);
  const [inspectorDraft, setInspectorDraft] = useState(false);
  const [imageDraft, setImageDraft] = useState<ImageDraft>();
  const history = current?.history;
  const actions = useProjectActions({
    current,
    back,
    draft: !!drawing || inspectorDraft || !!draft || !!imageDraft,
    imageEditing: !!imageDraft,
    busy: !!request,
    exporting,
    open: openNative,
    error: setError,
    saved: (state, filename) => {
      setWarning("");
      const saved = state.history!.entries[state.history!.cursor]!.source;
      setCurrent((prev) =>
        prev?.files === state.files
          ? {
              ...prev,
              filename,
              saved,
              savedReference: referenceKey(state.embedded),
            }
          : prev,
      );
    },
  });
  const { dirty } = actions;
  useEffect(() => {
    if (!dirty || "__TAURI_INTERNALS__" in window) return;
    function guard(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = true;
    }
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [dirty]);
  const inspector = useInspector();
  const serial = useRef(0);
  const operation = useRef(0);
  const restoring = useRef(false);
  const cancelRequest = useCallback(() => {
    operation.current++;
    restoring.current = false;
    setRequest(null);
    if (request?.edit) draw(null);
  }, [request]);
  function open(input: Input) {
    if (dirty && (request?.restore || request?.edit)) cancelRequest();
    actions.guard((discard) => {
      setExporting(false);
      setError("");
      restoring.current = false;
      setRequest({
        input,
        discard,
        id: ++serial.current,
        token: ++operation.current,
      });
    });
  }
  function openNative() {
    open({ id: crypto.randomUUID(), recover: false });
  }
  function commit({ ids, matrix }: Draft) {
    preview(null);
    if (!current?.replay.source || !ids.length || request || unchanged(matrix))
      return;
    if (!valid(matrix)) {
      setError("Use finite values and nonzero dimensions.");
      return;
    }
    submit({ object_ids: ids, matrix });
  }
  function submit(
    change: Change,
    accepted?: (next: Replay) => void,
    name?: string,
  ) {
    if (
      request ||
      actions.leaving ||
      restoring.current ||
      !current?.replay.source
    )
      return;
    setError("");
    setExporting(false);
    setRequest({
      input: current.input,
      id: current.id,
      token: ++operation.current,
      name: name ?? actionName(change),
      accepted,
      edit: {
        source: current.replay.source,
        revision: current.replay.revision,
        ...change,
      },
    });
  }
  function restore(index: number, accepted: (next: Replay) => void) {
    const entry = history?.entries[index];
    if (
      !current ||
      !entry ||
      history?.cursor === index ||
      restoring.current ||
      actions.leaving ||
      request ||
      exporting ||
      draft ||
      drawing ||
      inspectorDraft ||
      imageDraft
    )
      return;
    if (history && entry.source === history.entries[history.cursor]?.source) {
      setError("");
      setCurrent((prev) =>
        prev?.history === history
          ? {
              ...prev,
              embedded: entry.embedded,
              history: { ...history, cursor: index },
            }
          : prev,
      );
      return;
    }
    restoring.current = true;
    setError("");
    setRequest({
      input: current.input,
      id: current.id,
      token: ++operation.current,
      restore: { index, source: entry.source },
      accepted,
    });
  }
  useEffect(() => {
    if (!request) return;
    const replacing = !request.edit && !request.restore;
    const native =
      typeof request.input === "object" && "recover" in request.input
        ? request.input
        : undefined;
    let adopted = false;
    let started = false;
    const abort = new AbortController();
    const { signal } = abort;
    const obsolete = () =>
      signal.aborted ||
      request.token !== operation.current ||
      ((request.edit || request.restore) && request.id !== current?.id);
    Promise.resolve()
      .then(() => {
        signal.throwIfAborted();
        started = true;
        return load(
          request.input,
          signal,
          request.edit,
          request.restore?.source,
        );
      })
      .then(async (data) => {
        if (obsolete()) {
          data?.embedded?.raster.bitmap.close();
          return;
        }
        if (
          request.restore &&
          (!data?.replay.source ||
            !data.replay.design ||
            data.replay.design_id !== request.restore.source.design.id ||
            data.replay.revision !== request.restore.source.design.revision ||
            !matchesSource(request.restore.source, data.replay.source))
        ) {
          throw Error(
            "The restored workspace does not match the selected state.",
          );
        }
        if (data) {
          const embedded = request.restore
            ? history!.entries[request.restore.index]?.embedded
            : request.edit
              ? history?.entries[history.cursor]?.embedded
              : data.embedded;
          if (request.edit && embedded) {
            const message = await spaceError(data, embedded);
            if (obsolete()) return;
            if (message) throw Error(message);
          }
          if (
            request.edit &&
            (!data.replay.source ||
              !data.replay.design ||
              data.replay.design_id !== request.edit.source.design.id ||
              data.replay.revision !== request.edit.revision + 1)
          )
            throw Error(
              "Regeneration returned a mismatched design or revision.",
            );
          if (
            request.edit &&
            data.replay.source!.profile !==
              ("profile" in request.edit
                ? request.edit.profile
                : request.edit.source.profile)
          )
            throw Error("Regeneration changed the lock stitch setting.");
          const nextHistory = request.restore
            ? { ...history!, cursor: request.restore.index }
            : data.replay.source
              ? record(
                  data.replay.source,
                  request.name ??
                    (request.input === "blank"
                      ? "New design"
                      : "Opened design"),
                  request.edit ? history : undefined,
                  embedded,
                )
              : undefined;
          request.accepted?.(data.replay);
          if (replacing) {
            const files = new ProjectFiles(
              native?.id,
              native?.recover ? nextHistory?.entries[0] : undefined,
            );
            adopted = true;
            const saved = native?.recover
              ? undefined
              : nextHistory?.entries[0]?.source;
            setCurrent({
              ...data,
              files,
              saved,
              savedReference: native?.recover
                ? undefined
                : referenceKey(embedded),
              id: request.id,
              history: nextHistory,
            });
            setWarning(regenerationWarning(data.replay, !!native?.recover));
            preview(null);
            setInspectorDraft(false);
            setImageDraft(undefined);
            if (history)
              void current?.files
                .close(!!request.discard)
                .catch((err) => setError(String(err)));
          } else {
            setCurrent((prev) =>
              prev && prev.id === request.id
                ? {
                    ...prev,
                    replay: data.replay,
                    snapshot: data.snapshot,
                    embedded,
                    history: nextHistory,
                  }
                : prev,
            );
          }
        }
        restoring.current = false;
        if (data || !replacing) draw(null);
        setRequest(null);
      })
      .catch((err) => {
        if (obsolete()) return;
        restoring.current = false;
        if (!replacing)
          draw((old) =>
            old?.digit && !old.digit.direction
              ? old
              : old && !old.id && !old.shape && !old.digit
                ? { ...old, closed: false }
                : null,
          );
        setError(
          (request.restore
            ? "Restore failed. "
            : request.edit
              ? "Edit rolled back. "
              : "") + (err instanceof Error ? err.message : String(err)),
        );
        setRequest(null);
      })
      .finally(() => {
        if (replacing && native && !adopted && started) {
          void new ProjectFiles(native.id)
            .close(false)
            .catch((err) => setError(String(err)));
        }
      });
    return () => {
      abort.abort();
    };
  }, [request, current?.id, current?.files, history]);
  const busy = !!request;
  const pending = request?.edit;
  const shown =
    pending && "matrix" in pending
      ? { ids: pending.object_ids, matrix: pending.matrix }
      : draft;
  const canExport =
    !!current?.replay.n &&
    !busy &&
    !actions.saving &&
    !actions.leaving &&
    !draft &&
    !drawing &&
    !imageDraft &&
    !inspectorDraft;
  const review = () => setExporting(true);
  useCommands({ export: canExport && review });
  useDismiss("request", busy, cancelRequest);
  useDismiss("notice", !!error, () => setError(""));
  const viewer = useRef<HTMLDivElement>(null);
  useDismiss("tip", true, () => {
    viewer.current!.dataset.hideTips = "true";
  });
  return (
    <div
      className="viewer"
      ref={viewer}
      onFocusCapture={(e) => delete e.currentTarget.dataset.hideTips}
      onPointerOver={(e) => delete e.currentTarget.dataset.hideTips}
    >
      <header>
        <a href="#" className="button tool icon" aria-label="Back to dashboard">
          <ArrowLeft />
          <span className="tip" role="tooltip">
            Back to dashboard
          </span>
        </a>
        <h1 dir="auto" title={current?.replay.name}>
          {current?.filename ?? current?.replay.name ?? "Stitch Viewer"}
        </h1>
        {actions.saving ? (
          <span role="status">Saving…</span>
        ) : (
          dirty && <span className="unsaved">Unsaved</span>
        )}
        <ToolButton
          label="New blank design"
          disabled={actions.saving || actions.leaving}
          className="icon"
          onClick={() => open("blank")}
        >
          <FilePlus2 />
        </ToolButton>
        <select
          aria-label="Design examples"
          disabled={actions.saving || actions.leaving}
          value=""
          onChange={(e) => open(e.target.value as "motif" | "hole" | "line")}
        >
          <option value="" disabled hidden>
            Examples
          </option>
          <option value="motif">Example · Zellige star</option>
          <option value="hole">Example · Protected central hole</option>
          <option value="line">Example · Running line (20 mm)</option>
        </select>
        <input
          type="file"
          accept=".json,application/json"
          hidden
          aria-label="Project file"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) open(f);
          }}
        />
        <ToolButton
          className="open"
          label={shortcuts.open.label}
          disabled={actions.saving || actions.leaving}
          {...hint("open")}
          onClick={openNative}
        >
          <FolderOpen />
          <span>{shortcuts.open.label}</span>
        </ToolButton>
        <ToolButton
          className="icon"
          label={shortcuts.save.label}
          {...hint("save")}
          disabled={!actions.canSave}
          onClick={() => void actions.save(false)}
        >
          <Save />
        </ToolButton>
        <ToolButton
          className="icon"
          label={shortcuts.saveAs.label}
          {...hint("saveAs")}
          disabled={!actions.canSave}
          onClick={() => void actions.save(true)}
        >
          <SaveAll />
        </ToolButton>
        <button
          className="export primary"
          aria-haspopup="dialog"
          {...hint("export")}
          disabled={!canExport}
          onClick={review}
        >
          <Download />
          {shortcuts.export.label}
        </button>
        <ToolButton
          className="icon"
          label="Inspector"
          aria-pressed={!!current && inspector.open}
          aria-expanded={!!current && inspector.open}
          disabled={!current || !!imageDraft}
          onClick={inspector.toggle}
        >
          <PanelRight />
        </ToolButton>
        <KeyboardShortcuts />
      </header>
      {(error || (busy && !pending)) && (
        <div className="notice" role={error ? "alert" : "status"}>
          <span>
            {error ||
              (request?.restore
                ? "Restoring history…"
                : "Loading preview…")}{" "}
            {current && "Still showing " + current.replay.name + "."}
          </span>
          {busy ? (
            <button onClick={cancelRequest}>Cancel</button>
          ) : (
            <ToolButton
              label="Dismiss error"
              className="icon"
              onClick={() => setError("")}
            >
              <X />
            </ToolButton>
          )}
        </div>
      )}
      {warning && (
        <div className="notice" role="status">
          <span>{warning}</span>
          <ToolButton
            label="Dismiss warning"
            className="icon"
            onClick={() => setWarning("")}
          >
            <X />
          </ToolButton>
        </div>
      )}
      {current && (
        <Player
          key={current.id}
          data={current}
          imageDraft={imageDraft}
          setImageDraft={setImageDraft}
          commitReference={(embedded, name) => {
            if (
              !history ||
              busy ||
              actions.leaving ||
              exporting ||
              actions.dialog
            )
              return;
            setCurrent((prev) =>
              prev?.history === history
                ? {
                    ...prev,
                    embedded,
                    history: record(
                      history.entries[history.cursor]!.source,
                      name,
                      history,
                      embedded,
                    ),
                  }
                : prev,
            );
          }}
          history={history}
          restore={restore}
          inspectorDraft={inspectorDraft}
          inspector={inspector}
          busy={busy || exporting || !!actions.dialog || actions.leaving}
          editor={{ draft: shown, preview, commit }}
          submit={submit}
          setInspectorDraft={setInspectorDraft}
          pathEditor={{
            draft: drawing,
            preview: draw,
            commit: submit,
            error: setError,
          }}
          pending={!!pending}
        />
      )}
      {current && exporting && !shown && !drawing && (
        <ExportDialog data={current} close={() => setExporting(false)} />
      )}
      {actions.dialog}
    </div>
  );
}

function Player({
  data,
  imageDraft,
  setImageDraft,
  commitReference,
  history,
  restore,
  inspectorDraft,
  inspector,
  busy,
  editor,
  submit,
  setInspectorDraft,
  pathEditor,
  pending,
}: {
  data: DocumentState;
  imageDraft?: ImageDraft;
  setImageDraft: (image: ImageDraft | undefined) => void;
  commitReference: CommitReference;
  history?: Timeline;
  restore: (index: number, accepted: (next: Replay) => void) => void;
  inspectorDraft: boolean;
  inspector: ReturnType<typeof useInspector>;
  busy: boolean;
  editor: Editor;
  submit: (
    change: LayerChange | PropertyChange | ThreadChange | ProfileChange,
    accepted?: (next: Replay) => void,
  ) => void;
  setInspectorDraft: (value: boolean) => void;
  pathEditor: PathEditor;
  pending: boolean;
}) {
  const r = data.replay;
  const [{ k, playing }, setPlayback] = useState({ k: r.n, playing: false });
  const [previous, remember] = useState(r);
  if (previous !== r) {
    remember(r);
    setPlayback({ k: r.n, playing: false });
  }
  const [speed, setSpeed] = useState(100);
  const [tab, setTab] = useState<InspectorTab>("Inspector");
  const [captured, setCaptured] = useState(false);
  const reference = useReference(
    data,
    commitReference,
    busy || captured || inspectorDraft || !!editor.draft || !!pathEditor.draft,
  );
  const enhancement = useEnhancement(
    reference.image,
    previewImage(imageDraft),
    imageDraft?.bypass,
    imageDraft?.solo,
  );
  const trace = useTrace(imageDraft?.image);
  const done = () => setImageDraft(undefined);
  function cancelImage() {
    reference.cancel();
    done();
  }
  const imageTool: ImageTool | undefined = imageDraft
    ? {
        draft: imageDraft,
        enhancement,
        trace,
        blocked: busy || captured || reference.loading,
        cancel: cancelImage,
        set: (next) => {
          reference.clearError();
          setImageDraft(next);
        },
      }
    : undefined;
  useDismiss("draft", !!imageTool && !busy, cancelImage);
  const [result, setResult] = useState<{ key: string; message: string }>();
  const [mode, setMode] = useState<ViewMode>(
    r.n && !data.embedded ? "Stitches" : "Both",
  );
  const designOnly = mode === "Design outlines";
  const pause = () =>
    setPlayback((prev) => (prev.playing ? { ...prev, playing: false } : prev));
  const selection = useSelection(r, editor, pause);
  const paths = usePaths(
    r,
    pathEditor,
    pause,
    (id) => selection.activate(true, [id]),
    selection.ids,
  );
  const selected = paths.active ? [paths.active.id] : selection.ids;
  const selectionKey = JSON.stringify([r.revision, selected]);
  function applyProperties(change: PropertyChange) {
    if (!r.source || mode === "Stitches" || busy || editor.draft || paths.draft)
      return;
    pause();
    submit(change, (next) => {
      let ids = selected;
      if (change.create_tatami) {
        const objects = next.source!.design.layers.flatMap((l) => l.objects);
        const fill =
          objects[objects.findIndex((o) => o.id === selected[0]) - 1]!;
        ids = [fill.id];
        paths.switchTool(null);
        selection.activate(true, ids);
      }
      const before = selectionCount(r, selected);
      const after = selectionCount(next, ids);
      const plan =
        "Plan " +
        r.penetrations.length +
        " → " +
        next.penetrations.length +
        " sewn";
      setResult({
        key: JSON.stringify([next.revision, ids]),
        message:
          !change.create_tatami && before != null && after != null
            ? "Selection " + before + " → " + after + " sewn · " + plan
            : plan,
      });
    });
  }
  function manage(change: LayerChange) {
    if (!r.source || mode === "Stitches" || busy || editor.draft || paths.draft)
      return;
    pause();
    submit(change, (next) => reconcile(next, change.action === "create"));
  }
  function reconcile(next: Replay, created = false) {
    const layers = next.source!.design.layers;
    const available = layers.filter((l) => l.visible && !l.locked);
    const active = created
      ? layers.at(-1)
      : (available.find((l) => l.id === paths.layer?.id) ?? available[0]);
    paths.setLayer(active?.id ?? "");
    const eligible = new Set(
      available.flatMap((l) =>
        l.objects.filter((o) => o.visible && !o.locked).map((o) => o.id),
      ),
    );
    if (selection.active || paths.digit.id)
      selection.activate(
        eligible.size > 0,
        selection.ids.filter((id) => eligible.has(id)),
      );
    if (
      paths.digit.id ||
      !active ||
      (paths.active && !eligible.has(paths.active.id))
    )
      paths.switchTool(null);
  }
  function navigate(index: number) {
    pause();
    restore(index, (next) => {
      setResult(undefined);
      paths.restored();
      reconcile(next);
    });
  }
  function activate(tool: PathTool | "Select" | "Pan") {
    if (digitTools.some((name) => name === tool)) {
      selection.activate(
        false,
        tool === "Manual Stitch" || tool === "Satin Column" ? [] : selected,
      );
      if (tool === "Tatami direction") setTab("Properties");
      else setTab("Inspector");
    } else if (selection.active !== (tool === "Select") || paths.digit.tool)
      selection.activate(
        tool === "Select",
        tool === "Select" && paths.digit.tool ? selected : [],
      );
    paths.switchTool(
      tool === "Select" || tool === "Pan" ? null : tool,
      selection.ids[0],
    );
  }
  const paused =
    designOnly || !!imageTool || !!editor.draft || !!paths.draft || !r.n;
  function changeMode(next: ViewMode) {
    if (next === "Stitches" && (selection.active || paths.tool))
      activate("Pan");
    if (next === "Design outlines")
      setPlayback((prev) => ({ ...prev, playing: false }));
    setMode(next);
  }
  const [highlightId, setHighlightId] = useState<string>();
  const marked = r.threads.findIndex((t) => t.id === highlightId);
  const highlight = marked < 0 ? null : marked;
  const mark = (index: number | null) =>
    setHighlightId(index === null ? undefined : r.threads[index]!.id);
  const seek = useCallback(
    (next: number) =>
      setPlayback({ k: Math.min(r.n, Math.max(0, next)), playing: false }),
    [r.n],
  );
  const toggle = () => setPlayback(togglePlay(r, k, playing));
  useEffect(() => {
    if (!playing || busy) return;
    let id: number,
      last = performance.now(),
      fraction = 0;
    function tick(now: number) {
      fraction += (Math.max(0, Math.min(100, now - last)) * speed) / 1000;
      last = now;
      const steps = Math.floor(fraction);
      fraction -= steps;
      if (steps)
        setPlayback((prev) =>
          prev.playing ? advance(r, prev.k, steps) : prev,
        );
      id = requestAnimationFrame(tick);
    }
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [playing, r, speed, busy]);
  const ready =
    !busy && !imageTool && !captured && !inspectorDraft && !editor.draft;
  const editable = ready && mode !== "Stitches" && !!r.source;
  const digit = paths.digit;
  const point = digit.rungs ? digit.rung >= 0 : !!digit.focusNode;
  const pen = paths.tool === "Pen" && !!paths.draft;
  const node =
    paths.tool === "Edit Nodes" &&
    !paths.draft &&
    !!paths.active?.nodes[paths.index];
  useDismiss(
    "draft",
    editable && (!!paths.draft || node || point || digit.insert),
    digit.tool ? digit.cancel : paths.cancel,
  );
  const selectedObjects = selection.active && !!selection.ids.length;
  const canMove =
    editable &&
    !playing &&
    !paths.tool &&
    selectedObjects &&
    !!selection.bounds;
  function nudge(e: KeyboardEvent) {
    const step = e.shiftKey ? 1 : 0.1;
    selection.apply(
      translate(
        e.key === "ArrowRight" ? step : e.key === "ArrowLeft" ? -step : 0,
        e.key === "ArrowUp" ? step : e.key === "ArrowDown" ? -step : 0,
      ),
    );
  }
  const buttons = [
    ["start", SkipBack, 0],
    ["previousStitch", ChevronsLeft, stepStitch(r, k, -1)],
    ["previous", ChevronLeft, k - 1],
    ["play", playing ? Pause : Play, null],
    ["next", ChevronRight, k + 1],
    ["nextStitch", ChevronsRight, stepStitch(r, k, 1)],
    ["end", SkipForward, r.n],
  ] as const;
  const transport = buttons.map(([action, Icon, target]) => ({
    label:
      action === "play"
        ? playing
          ? "Pause"
          : "Play"
        : shortcuts[action].label,
    Icon,
    action,
    run: target === null ? toggle : () => seek(target),
    disabled:
      busy ||
      paused ||
      (target !== null &&
        (target < 0 ||
          target > r.n ||
          target === k ||
          (action === "nextStitch" && k >= r.penetrations.at(-1)!) ||
          (action === "previousStitch" && k <= r.penetrations[0]!))),
  }));
  const playback: Commands = {};
  if (ready && !paths.tool) {
    for (const { action, disabled, run } of transport) {
      if (
        !disabled &&
        (!selectedObjects || shortcuts[action].scope !== "playback")
      )
        playback[action] = run;
    }
  }
  useCommands({
    ...playback,
    finish:
      editable &&
      (pen
        ? () => paths.finish(false)
        : !!paths.draft &&
          (digit.manual ||
            digit.tool === "Satin Column" ||
            digit.tool === "Edit Satin") &&
          digit.finish),
    back:
      editable &&
      (pen
        ? paths.back
        : (point || (digit.placing && !!paths.draft)) &&
          (() => digit.remove(true))),
    remove: editable && (node ? paths.remove : point && (() => digit.remove())),
    nudge: canMove && nudge,
    coarse: canMove && nudge,
  });
  return (
    <>
      <div
        className="workspace"
        onGotPointerCapture={(e) => {
          if (
            e.target instanceof Element &&
            e.target.matches("canvas,.drag-grip,.ruler,.guide-handle")
          )
            setCaptured(true);
        }}
        onLostPointerCapture={() => setCaptured(false)}
      >
        <Surface
          imageTool={imageTool}
          reference={imageDraft?.image ?? reference.image}
          processed={imageDraft?.original ? undefined : enhancement.bitmap}
          importControl={
            r.source &&
            !imageTool && (
              <ImportReference
                session={reference}
                disabled={
                  busy ||
                  captured ||
                  inspectorDraft ||
                  !!editor.draft ||
                  !!paths.draft
                }
                accepted={() => {
                  pause();
                  if (mode === "Stitches") changeMode("Both");
                  setTab("Inspector");
                  if (!inspector.open) inspector.toggle();
                }}
              />
            )
          }
          history={
            history && (
              <HistoryControls
                history={history}
                disabled={
                  busy ||
                  !!imageTool ||
                  (mode === "Stitches" &&
                    !data.embedded &&
                    !history.entries.some((e) => e.embedded)) ||
                  captured ||
                  !!editor.draft ||
                  !!paths.draft ||
                  inspectorDraft
                }
                restore={navigate}
              />
            )
          }
          r={r}
          k={k}
          highlight={highlight}
          mode={mode}
          changeMode={changeMode}
          selection={selection}
          paths={paths}
          activate={activate}
          busy={busy || inspectorDraft}
          pending={pending}
        />
        {(inspector.open || imageTool) && (
          <InspectorPanel
            layout={inspector}
            tab={tab}
            setTab={setTab}
            locked={!!imageTool}
          >
            {imageTool ? (
              <ImageEditor tool={imageTool} session={reference} done={done} />
            ) : tab === "Threads" ? (
              <ThreadsPanel
                key={String(mode === "Stitches")}
                r={r}
                ids={selected}
                readOnly={mode === "Stitches" || !r.source}
                busy={busy || !!editor.draft || !!paths.draft}
                active={paths.thread}
                setActive={paths.setThread}
                setDirty={setInspectorDraft}
                commit={(change, accepted) => {
                  pause();
                  submit(change, accepted);
                }}
              />
            ) : tab === "Properties" ? (
              <PropertiesPanel
                anglePreview={
                  paths.draft?.digit?.direction
                    ? fillAngle(paths.draft.digit.direction)
                    : undefined
                }
                key={selectionKey}
                r={r}
                ids={selected}
                stitchesOnly={mode === "Stitches"}
                busy={busy || !!editor.draft || !!paths.draft}
                setDirty={setInspectorDraft}
                result={
                  result?.key === selectionKey ? result.message : undefined
                }
                commit={applyProperties}
              />
            ) : tab === "Layers" ? (
              <LayersPanel
                r={r}
                readOnly={mode === "Stitches" || !r.source}
                busy={busy || !!editor.draft || !!paths.draft}
                active={paths.layer?.id}
                setActive={paths.setLayer}
                selected={selected}
                select={(ids) => {
                  paths.switchTool(null);
                  selection.activate(true, ids);
                }}
                commit={manage}
              />
            ) : (
              <>
                <ReferencePanel
                  session={reference}
                  enhancement={enhancement}
                  begin={() => {
                    if (!reference.image) return;
                    pause();
                    reference.clearError();
                    setImageDraft({
                      image: view(reference.image),
                      mode: "Crop",
                    });
                  }}
                  disabled={busy || captured || !!editor.draft || !!paths.draft}
                  stitchesOnly={mode === "Stitches"}
                />
                {paths.digit.tool && (
                  <PointEditor digit={paths.digit} busy={busy || captured} />
                )}
                {paths.shape && (
                  <ShapePanel
                    paths={paths}
                    shape={paths.shape}
                    disabled={busy || !!paths.draft}
                  />
                )}
                {selection.active && (
                  <TransformPanel
                    key={JSON.stringify([r.revision, selection.ids])}
                    selection={selection}
                    disabled={busy || !!editor.draft}
                  />
                )}
                {r.source && (
                  <LockStitches
                    r={r}
                    readOnly={mode === "Stitches"}
                    disabled={
                      busy || captured || !!editor.draft || !!paths.draft
                    }
                    commit={(profile) => {
                      pause();
                      submit({ profile });
                    }}
                  />
                )}
                {r.n ? (
                  <Inspector r={r} k={k} highlight={highlight} mark={mark} />
                ) : (
                  !paths.digit.tool && (
                    <div>
                      <h3>{paths.layer?.name ?? "No drawing layer"}</h3>
                      <div className="sub">
                        {paths.layer
                          ? "Visible · Unlocked"
                          : "Open Layers to show, unlock or create a layer."}
                      </div>
                      {!paths.shape && (
                        <p>
                          Use Pen to draw a Running path. Press Enter to finish
                          or click the first anchor to close. Choose Shapes for
                          geometric outlines.
                        </p>
                      )}
                    </div>
                  )
                )}
              </>
            )}
          </InspectorPanel>
        )}
      </div>
      {!r.n ? (
        <footer>
          {r.source?.design.layers.some((l) => l.objects.length)
            ? "All objects hidden · Restore visibility in Layers to enable playback and export."
            : "No stitch plan yet · Finish a path to enable playback and export."}
        </footer>
      ) : (
        <footer>
          <div className="timeline">
            <label>
              Command{" "}
              <input
                aria-label="Applied commands"
                disabled={paused}
                type="number"
                min={0}
                max={r.n}
                value={k}
                onChange={(e) => seek(Math.trunc(Number(e.target.value)))}
              />{" "}
              / {r.n}
            </label>
            <input
              aria-label="Command timeline"
              disabled={paused}
              type="range"
              min={0}
              max={r.n}
              value={k}
              onChange={(e) => seek(Number(e.target.value))}
            />
            <span>
              Stitches{" "}
              <b>
                {r.stitches[k]} / {r.penetrations.length}
              </b>
            </span>
          </div>
          <div className="transport">
            {paused ? (
              <span role="status">Playback paused</span>
            ) : (
              <span>
                Movements <b>{r.moves[k]}</b>
              </span>
            )}
            <div>
              {transport.map(({ label, Icon, action, disabled, run }) => (
                <ToolButton
                  {...hint(action)}
                  key={action}
                  label={label}
                  className={action === "play" ? "primary play" : "icon"}
                  disabled={disabled}
                  onClick={run}
                >
                  <Icon />
                </ToolButton>
              ))}
            </div>
            <select
              aria-label="Commands per second"
              disabled={paused}
              value={speed}
              onChange={(e) => setSpeed(Number(e.target.value))}
            >
              {[1, 5, 10, 25, 50, 100, 250, 500, 1000, 5000].map((v) => (
                <option key={v} value={v}>
                  {v} cmd/s
                </option>
              ))}
            </select>
          </div>
        </footer>
      )}
    </>
  );
}

const mm = (n: number) => Number(n.toFixed(3));
function Inspector({
  r,
  k,
  highlight,
  mark,
}: {
  r: Replay;
  k: number;
  highlight: number | null;
  mark: (id: number | null) => void;
}) {
  const b = r.bounds,
    active = r.threads[r.thread[k]!]!,
    block = sourceAt(r, k),
    s = block?.source;
  const rows = [
    ["Stitches", r.penetrations.length],
    ["Jumps", r.jumps],
    ["Trims", r.trims],
    ["Color changes", r.changes],
    ["Stops", r.stops.length],
    ...(r.ties === undefined ? [] : [["Tie stitches", r.ties]]),
    ...(r.underlay === undefined ? [] : [["Underlay stitches", r.underlay]]),
    ["Sewn", mm(r.sewn) + " mm"],
    ["Travel", mm(r.travel) + " mm"],
  ];
  return (
    <>
      <div>
        <h3>
          Current command <strong>{r.kind[k]}</strong>
        </h3>
        <div className="coords">
          <small>Needle</small>
          <span>X {mm(r.x[k]!)}</span> <span>Y {mm(r.y[k]!)} mm</span>
        </div>
        <div className="active">
          <i
            className="swatch"
            style={{ background: r.colors[r.thread[k]!] }}
          />
          <span>
            Active <bdi>{active.id}</bdi> ·{" "}
            {r.attached[k] ? "Attached" : "Detached"}
          </span>
          {r.kind[k] === "JUMP" && !!r.attached[k] && " · Possible float"}
        </div>
        {s && (
          <div className="sub">
            {block.role} · <bdi>{s.object_id}</bdi>
            {s.row_id != null && " · Row " + s.row_id}
            {s.interval_id != null && " · Interval " + s.interval_id}
          </div>
        )}
      </div>
      {!!r.diagnostics.length && (
        <div>
          <h3>
            Warnings <span>{r.diagnostics.length}</span>
          </h3>
          {r.diagnostics.map((d, i) => (
            <p key={i}>
              {d.code} · {d.message}
            </p>
          ))}
        </div>
      )}
      <div>
        <h3>
          Playback highlight <span>{r.threads.length}</span>
        </h3>
        <div className="palette">
          {r.threads.map((t, i) => (
            <button
              key={t.id}
              aria-current={i === r.thread[k] ? "true" : undefined}
              aria-label={"Highlight " + t.name + " (" + t.id + ")"}
              aria-pressed={highlight === i}
              onClick={() => mark(highlight === i ? null : i)}
            >
              <i className="swatch" style={{ background: r.colors[i] }} />
              <span dir="auto">{t.name}</span>
              <small>
                <bdi>{t.id}</bdi>
              </small>
              {i === r.thread[k] && <span className="current">Active</span>}
              {highlight === i && <Check aria-hidden="true" />}
            </button>
          ))}
        </div>
      </div>
      <div>
        <h3>
          Plan totals <span>Rev {r.revision}</span>
        </h3>
        <div className="sub">
          {mm(b.right - b.left)} × {mm(b.top - b.bottom)} mm
        </div>
        {rows.map(([name, value]) => (
          <div className="metric" key={name}>
            {name}
            <b>{value}</b>
          </div>
        ))}
      </div>
    </>
  );
}
