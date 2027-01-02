import { useEffect, useState } from "react";
import { Viewer } from "./viewer/Viewer";
import { KeyboardShortcuts } from "./viewer/KeyboardShortcuts";
import { ShortcutContext, useKeyboard, useCommands } from "./viewer/shortcuts";
import { RecoveryOffer } from "./viewer/ProjectActions";
import type { NativeInput } from "./viewer/load";
import {
  AlertTriangle,
  CodeXml,
  Database,
  ArrowRight,
  RefreshCw,
  Server,
} from "lucide-react";
import { version } from "../package.json";
import { Connection } from "./components/Connection";
import { ThreadMotif } from "./components/ThreadMotif";
import "./styles/dashboard.css";
import { useRuntime } from "./stores/runtime";

function DashboardKeys({ open }: { open: () => void }) {
  useCommands({ open });
  return <KeyboardShortcuts />;
}

export default function App() {
  const { snapshot, check } = useRuntime();
  const [viewer, setViewer] = useState(location.hash === "#viewer");
  const keyboard = useKeyboard(!viewer);
  const [initial, setInitial] = useState<NativeInput>();
  function launch(input: NativeInput) {
    setInitial(input);
    location.hash = "#viewer";
    setViewer(true);
  }
  useEffect(() => {
    void check();
  }, [check]);
  useEffect(() => {
    if (viewer) return;
    const navigate = () => {
      if (location.hash === "#viewer") setViewer(true);
    };
    window.addEventListener("hashchange", navigate);
    return () => {
      window.removeEventListener("hashchange", navigate);
    };
  }, [viewer]);
  if (viewer)
    return (
      <Viewer
        initial={initial}
        back={() => {
          history.replaceState(null, "", location.pathname + location.search);
          setInitial(undefined);
          setViewer(false);
        }}
      />
    );
  const status = snapshot.state === "available" ? snapshot.status : undefined;
  const pending = snapshot.state === "checking" || snapshot.state === "idle";
  const error =
    snapshot.state === "error"
      ? snapshot.message
      : status?.database_connected === false
        ? "SQLite is unavailable. Check the database path and folder permissions, then retry."
        : null;

  return (
    <div className="dashboard">
      {"__TAURI_INTERNALS__" in window && (
        <RecoveryOffer recover={(id) => launch({ id, recover: true })} />
      )}
      <header>
        <div className="shell flex items-center gap-3">
          <svg width="26" height="26" viewBox="0 0 32 32" aria-hidden="true">
            {[0, 1, 2].map((i) => (
              <path
                key={i}
                d="M2 11 30 1v6L2 17z"
                transform={`translate(0 ${i * 7})`}
                fill="currentColor"
              />
            ))}
          </svg>
          <span className="brand">STITCH OS</span>
          <span className="secondary">v{version}</span>
          <ShortcutContext value={keyboard}>
            <DashboardKeys
              open={() => launch({ id: crypto.randomUUID(), recover: false })}
            />
          </ShortcutContext>
          <span className="ml-auto flex items-center gap-2 secondary capitalize">
            <CodeXml />
            {status?.environment ??
              (pending ? "Checking environment" : "Environment unavailable")}
          </span>
        </div>
      </header>
      <main className="shell">
        <section className="launch">
          <ThreadMotif />
          <h1>Stitch Viewer</h1>
          <p>
            Create or open an editable project, review playback and export DST.
          </p>
          <a className="primary button" href="#viewer">
            Open Stitch Viewer <ArrowRight />
          </a>
        </section>
        <section aria-labelledby="connections" aria-busy={pending}>
          <div className="section-head">
            <h2 id="connections">Connections</h2>
            <p className="secondary" role="status">
              {"checked" in snapshot ? (
                <>
                  Last checked at{" "}
                  <time>{snapshot.checked.toLocaleTimeString()}</time>
                </>
              ) : (
                "Checking local services…"
              )}
            </p>
            <button onClick={check} disabled={pending}>
              <RefreshCw
                className={pending ? "motion-safe:animate-spin" : ""}
              />
              {pending ? "Checking…" : "Retry connection"}
            </button>
          </div>
          <div className="services">
            <Connection
              icon={Server}
              label="Backend"
              detail={status ? "FastAPI · Python " + status.python : "FastAPI"}
              state={
                pending ? "Checking" : status ? "Connected" : "Disconnected"
              }
            />
            <Connection
              icon={Database}
              label="Database"
              detail={status ? "SQLite " + status.sqlite : "SQLite"}
              state={
                pending
                  ? "Checking"
                  : !status
                    ? "Unknown"
                    : status.database_connected
                      ? "Connected"
                      : "Disconnected"
              }
            />
          </div>
          {error && (
            <p role="alert" className="alert flex gap-3 items-center">
              <AlertTriangle size={18} />
              {error}
            </p>
          )}
        </section>
        <section aria-labelledby="context">
          <h2 id="context">Development context</h2>
          <dl>
            <div>
              <dt>Current phase</dt>
              <dd>04 · Smart Vectorization</dd>
            </div>
            <div>
              <dt>Current step</dt>
              <dd>4.1 · Trace one color into an outline preview</dd>
            </div>
            <div>
              <dt>Runtime</dt>
              <dd>
                {status
                  ? status.system + " · Python " + status.python
                  : pending
                    ? "Checking…"
                    : "Unavailable"}
              </dd>
            </div>
          </dl>
        </section>
      </main>
    </div>
  );
}
