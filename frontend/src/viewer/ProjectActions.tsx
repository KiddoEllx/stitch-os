import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { DocumentState } from "./projectFiles";
import { matchesSource } from "./history";
import { referenceKey } from "./reference";
import { useCommands } from "./shortcuts";

export function Question({
  title,
  message,
  choices,
  answer,
  disableSave,
}: {
  title: string;
  message: string;
  choices: string[];
  answer: (value: string) => void;
  disableSave?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    dialog.querySelector<HTMLButtonElement>("button:last-child")?.focus();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      className="dst project-question"
      ref={ref}
      aria-labelledby="question-title"
      onCancel={(event) => {
        event.preventDefault();
        answer(choices.at(-1)!);
      }}
    >
      <div className="dst-head">
        <h2 id="question-title">{title}</h2>
      </div>
      <p>{message}</p>
      <div className="dst-actions">
        {choices.map((name, index) => (
          <button
            key={name}
            disabled={name === "Save" && disableSave}
            className={index ? "" : "primary"}
            onClick={() => answer(name)}
          >
            {name}
          </button>
        ))}
      </div>
    </dialog>
  );
}

export function RecoveryOffer({ recover }: { recover: (id: string) => void }) {
  const [copies, setCopies] = useState<{ id: string; modified: number }[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    let alive = true;
    invoke<typeof copies>("recovery_files").then(
      (items) => {
        if (alive) setCopies(items);
      },
      (err) => {
        if (alive) setError(String(err));
      },
    );
    return () => {
      alive = false;
    };
  }, []);
  const copy = copies[0];
  if (error)
    return (
      <Question
        title="Recovery unavailable"
        message={error}
        choices={["OK"]}
        answer={() => setError("")}
      />
    );
  if (!copy) return null;
  return (
    <Question
      key={copy.id}
      title="Recover unsaved work?"
      message={`Recovery copy from ${new Date(copy.modified * 1000).toLocaleString()} · ${copy.id.slice(0, 8)}. Recover opens an unsaved copy. Later keeps it for the next launch. Discard permanently deletes this copy.`}
      choices={["Recover", "Discard", "Later"]}
      answer={(value) => {
        if (value === "Recover") return recover(copy.id);
        const next = () => setCopies(copies.slice(1));
        if (value === "Later") return next();
        invoke("release_project", {
          id: copy.id,
          retire: true,
          discard: true,
        }).then(next, (err) => setError(String(err)));
      }}
    />
  );
}

type Continue = (discard: boolean) => void;
type Prompt = { conflict: boolean; next?: Continue };

export function useProjectActions({
  current,
  draft,
  imageEditing,
  busy,
  exporting,
  open,
  saved,
  error,
  back,
}: {
  current: DocumentState | null;
  draft: boolean;
  imageEditing: boolean;
  busy: boolean;
  exporting: boolean;
  open: () => void;
  saved: (state: DocumentState, filename: string) => void;
  error: (message: string) => void;
  back?: () => void;
}) {
  const [prompt, ask] = useState<Prompt>();
  const [saving, setSaving] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const writing = useRef(false);
  const active = useRef(current);
  const source = current?.history?.entries[current.history.cursor]?.source;
  const baseline = current?.saved;
  const referenceChanged =
    referenceKey(current?.embedded) !== current?.savedReference;
  const committed = useMemo(
    () =>
      !!source &&
      (referenceChanged || !baseline || !matchesSource(baseline, source)),
    [baseline, source, referenceChanged],
  );
  const dirty = committed || (draft && !imageEditing);
  const canSave =
    !!source && !draft && !busy && !exporting && !saving && !leaving;
  const files = current?.files;
  useLayoutEffect(() => {
    active.current = current;
    if (current && source) current.files.observe(current, committed, error);
  }, [current, committed, source, error]);
  useEffect(() => () => files?.cancel(), [files]);

  async function save(as: boolean, next?: Continue) {
    if (!current || !canSave || writing.current) return;
    writing.current = true;
    setSaving(true);
    setLeaving(!!next);
    error("");
    let proceed = false;
    try {
      const filename = await current.files.save(current, as, error);
      if (!filename || active.current?.files !== current.files) return;
      saved(current, filename);
      proceed = active.current === current;
    } catch (reason) {
      if (active.current?.files !== current.files) return;
      if (String(reason) === "external_change") ask({ conflict: true, next });
      else error(`Project save failed. ${String(reason)}`);
    } finally {
      writing.current = false;
      setSaving(false);
      setLeaving(false);
    }
    if (proceed) next?.(false);
  }
  function guard(next: Continue) {
    if (writing.current || leaving || prompt) return;
    if (dirty || imageEditing) ask({ conflict: false, next });
    else next(false);
  }
  function leave(done: () => void) {
    if (
      exporting ||
      (busy && current) ||
      document.querySelector("dialog[open]")
    )
      return;
    guard((discard) => {
      if (!files) return done();
      writing.current = true;
      setLeaving(true);
      void files.close(discard).then(done, (reason) => {
        writing.current = false;
        setLeaving(false);
        if (current) files.observe(current, committed, error);
        error(String(reason));
      });
    });
  }
  const close = useRef<() => void>(() => {});
  useLayoutEffect(() => {
    close.current = () =>
      leave(() => {
        void import("@tauri-apps/api/window").then(({ getCurrentWindow }) =>
          getCurrentWindow().destroy(),
        );
      });
  });
  useEffect(() => {
    if (!("__TAURI_INTERNALS__" in window)) return;
    let alive = true;
    const unlisten = import("@tauri-apps/api/window").then(
      ({ getCurrentWindow }) =>
        getCurrentWindow().onCloseRequested((event) => {
          if (!alive) return;
          event.preventDefault();
          close.current();
        }),
    );
    return () => {
      alive = false;
      void unlisten.then((stop) => stop());
    };
  }, []);
  useCommands({
    open: !busy && !saving && !leaving && !exporting && !prompt && open,
    save: canSave && (() => void save(false)),
    saveAs: canSave && (() => void save(true)),
  });
  useEffect(() => {
    function navigate() {
      if (back && location.hash !== "#viewer") {
        history.replaceState(null, "", "#viewer");
        leave(back);
      }
    }
    window.addEventListener("hashchange", navigate);
    return () => {
      window.removeEventListener("hashchange", navigate);
    };
  });
  const dialog = prompt && (
    <Question
      title={prompt.conflict ? "Project changed on disk" : "Save changes?"}
      message={
        prompt.conflict
          ? "The original file has changed or is unavailable. Save your work to another file."
          : draft
            ? "Finish or cancel your current edit to save it. Discard abandons all unsaved changes."
            : `Save changes to ${current?.filename ?? current?.replay.name}? Discard also removes this document’s recovery copy.`
      }
      disableSave={!canSave}
      choices={
        prompt.conflict ? ["Save As", "Cancel"] : ["Save", "Discard", "Cancel"]
      }
      answer={(answer) => {
        ask(undefined);
        if (answer === "Discard") prompt.next?.(true);
        else if (answer !== "Cancel") void save(prompt.conflict, prompt.next);
      }}
    />
  );
  return { dirty, guard, save, canSave, saving, leaving, dialog };
}
