# Phase 02 · Complete editor audit

30 December 2026 · Step 2.15 · STITCH OS 0.1.0 · Windows 10 build 19045, Python 3.11, Tauri 2 / WebView2 development desktop

## Decision

**READY FOR PHASE 03** for software development. The desktop round trips, independent file checks, recovery and inclusive size boundary passed. The largest operational risk observed was latency: the 100,000-stitch case took 33.5 seconds to save in the final development run. Physical and release qualification remain open.

Final native evidence: `.tools/phase02-0636fd780f66406d8bcfc67069e155ca/`. The uninterrupted `-NativeOnly` run passed seven launches and verified eight clean backend shutdowns, including database Retry. The six `viewer.json` files contain 44 checkpoints: `create` 11, `restore` 11, `workload` 7, `limits` 7, `protect` 5 and `recover` 3. These are separate from the suite totals. `prepare.json` records generation and file measurements; `compare.json` records independent file comparisons. The suites and static commands were run separately.

## Scope and reproduction

The starting checkout contained the [Step 2.14 registry](../frontend/src/viewer/shortcuts.ts), [Step 2.13 workspace codec](../backend/app/workspace.py), [document queue](../frontend/src/viewer/projectFiles.ts) and [native project registry](../frontend/src-tauri/src/projects.rs). The checkout had substantial uncommitted changes. The audit preserved them and the [Phase 01 report](PHASE_01_E2E_REPORT.md).

From the repository root in an interactive, unlocked Windows PowerShell session with the [locked tools](../README.md) installed and no STITCH OS instance running:

```powershell
.\tests\phase02.ps1
```

The [runner](../tests/phase02.ps1) executes the suites with default Vitest workers and timeouts, then [prepares fixtures and independently verifies exports](../backend/benchmarks/phase02.py). `-NativeOnly` runs the fixture, desktop and comparison stages. Each run assigns a fresh Tauri identifier, WebView2 profile and recovery directory, plus a separate database per launch. The [driver](../tests/phase02.mjs) uses WebView2 debugging on loopback and process-scoped native dialog automation. Files stay local. No machine connection or image processing was used.

## Distinct suite cases

| Suite | First baseline | Final |
| --- | ---: | ---: |
| Python / Pytest | 490 | 494 |
| Frontend / Vitest, 10 files | 103 | 103 |
| Rust / Cargo | 4 | 5 |
| **Total** | **597** | **602** |

All suite runs passed, with no skips. The two complete frontend runs took 111.78 s and 83.70 s. Counts exclude reruns, native checkpoints and benchmark probes. [Four new Python cases](../backend/tests/test_editor_audit.py) cover the three encoded byte boundaries and the separated mixed design. A new Rust case injects interruption after flush and before rename. The dashboard showed Step 2.13 at baseline; the [dashboard test](../frontend/src/App.test.tsx) now asserts the corrected Step 2.15 label. No dependency, schema or engine limit changed.

Pip check, Ruff lint and format, ESLint, Prettier, TypeScript, Vite production build, Cargo fmt, locked check/test, Clippy with warnings denied and whitespace checks passed. Pytest retained the Starlette TestClient HTTPX deprecation warning. Cargo check initially passed, then a repeat during a live desktop run encountered Windows sharing error 32. The same locked command passed after shutdown.

## Editor coverage

| Step | Check and observed result |
| --- | --- |
| 2.1 Design system | [Dashboard](../frontend/src/App.test.tsx) and native `startup`: locked SQLite showed Disconnected, Retry returned both services to Connected and the current step was visible. |
| 2.2 Layout | [Layout measurements](../tests/phase02.mjs) in `create/viewer.json`: canvas, inspector and dialog inside both 640×600 and 1440×960 viewports; [inspector tests](../frontend/src/viewer/test/Viewer.test.tsx) passed keyboard resize, lost capture and preference restoration. |
| 2.3 Canvas | [Replay tests](../frontend/src/viewer/test/replay.test.ts) passed fit and off-center rectangle zoom. Native command 22 matched all 17 visible sewn segments with travel off. |
| 2.4 Selection and transforms | `create`: selected star resized to 24 mm. `restore`: nudge changed the selected object and Undo restored its exact source. [Selection tests](../frontend/src/viewer/test/selection.test.ts) passed locked-path exclusion and group enclosure. |
| 2.5 Pen and nodes | `create`: three Pen anchors on the new layer, middle node converted to Smooth, cubic segments persisted. |
| 2.6 Shapes | `create`: two concentric regular hexagons and a five-point star created numerically in a blank design. [Shape tests](../frontend/src/viewer/test/shapes.test.ts) passed. |
| 2.7 Layers | `restore`: moved the first layer down, hid it, locked it, verified Show was disabled, undid all three and resaved identical bytes. [Layer guards](../backend/tests/test_layers.py) passed. |
| 2.8 Stitch properties | `create`: applied 2 mm Running length. [Inspector tests](../frontend/src/viewer/test/Viewer.test.tsx) passed failed/stale Apply and mixed selection. |
| 2.9 Threads | `create`: reassigned the star from A to B. `restore`: mixed palette retained separate IDs at equal RGB, including a decoded change and separate sheet entries. |
| 2.10 History | `create`: Undo/Redo restored both node states. `restore`: edit after relaunch then Undo returned to clean. [History tests](../frontend/src/viewer/test/history.test.ts) passed. |
| 2.11 Precision | `create`: clicks offset two CSS pixels snapped to (−15, −10), (0, −15), (15, −10) mm. [Precision tests](../frontend/src/viewer/test/precision.test.ts) and guide, ruler and Alt-release viewer cases passed. |
| 2.12 Manual digitizing | [Mixed project](../backend/tests/test_editor_audit.py), [digitizing tests](../backend/tests/test_digitize.py) and `restore`: manual return, reversed cubic Satin with three rungs and 90° holed Tatami retained. |
| 2.13 Persistence | [Workspace tests](../backend/tests/test_workspace.py), [native registry](../frontend/src-tauri/src/projects.rs) and [queue tests](../frontend/src/viewer/test/projectFiles.test.ts) passed round trips, failed replacements, cancellation, stale completions and serialized autosaves. |
| 2.14 Shortcuts | `create` and `restore`: F1 search focus and return, field Delete, Arabic text, simulated AltGr, draft Escape, held Ctrl+S and one Open after remount passed. [Viewer tests](../frontend/src/viewer/test/Viewer.test.tsx) passed conflict, composition and displayed-letter checks. |

## Independent file checks

The badge has turquoise borders and a gold star above a curved chevron. After a native close and relaunch the original and restored project files were identical (21,099 bytes). Both exports used `Untitled` and three jumps per trim. The [independent record decoder](../backend/tests/test_phase01.py) and [pyembroidery checker](../backend/tests/test_dst.py) compared all records, including each sewn target against independently rounded source coordinates, control positions and the final END. Sheet IDs were parsed in order against the initial thread and every plan change.

| File | DST bytes | Sewn targets | Color change (1-based DST record) | Sheet |
| --- | ---: | ---: | --- | --- |
| Badge and restored copy | 1,166 each | 202 | 146 | A turquoise → B gold, identical 104-byte sheets |
| Mixed workspace | 1,088 | 142 | 95 | B → A, both #0011FF |
| Schema 1 protected hole | 728 | 46 | none | A |

Badge DST SHA-256 `8a3afe4d39fe01d1abc4392170363cf116578465b09fb73c3870c8f875916c0b`. The earlier 1,178-byte reference describes different artwork. The mixed fixture places the opening clear of the other objects. Every sewn segment in the plan and decoded file avoided its interior. The original Phase 01 solid, hole, star, mixed and multiple-hole chains passed again. Schema 1 opened read-only without a regeneration source; the native export matched the Phase 01 reference, including all 72 records. `command-22.png` shows the detached JUMP at X 8, Y 3.5 mm. The separate legacy STOP fixture remains viewable and intentionally fails DST preflight because the profile cannot encode STOP.

## Protection and size boundaries

The desktop saved revision 10, returned to dirty revision 9 via Undo, then reached clean revision 10 via Redo. Canceling Save As retained unsaved edits. Replacing the disposable destination with a different valid project produced the external-change dialog; canceling left the external bytes intact. The driver restored the last-good bytes for the restart experiment. Canceling a native window close preserved the dirty document. `scoped_save_conflict_and_rollback` also held a real Windows lock through a failed replacement and verified the bytes and previous binding. The viewer cases for a superseded example, late restore after replacement and a delayed save that finishes after a newer edit all passed.

`interrupted_autosave_keeps_last_draft` injected failure after the temporary file was flushed, before rename. The previous draft survived and the temporary file was removed. Separately, after a real autosave, the desktop test left a partial 127-byte temporary file beside the valid draft and destroyed the test window without document cleanup. The backend shut down. Restart offered the valid draft, which opened dirty. Save requested a destination; canceling retained the draft. Explicit Discard removed it. `working.stitchos` still equaled `last-good.stitchos`. This checks two interruption points in software. A crash during debounce or an unfinished write can still lose the latest changes.

The boundary fixtures vary a valid source metadata string beginning with Arabic text, leaving the line geometry and complete plan intact. Counts are UTF-8 file bytes including the envelope and all options. The UI opened disposable copies and Ctrl+S rewrote the bound files; timestamps advanced and every byte matched. The driver sent the actual worker snapshots through native `write_project` in auto mode and `open_project` in recovery mode. For the rejected write it extended the exact snapshot's metadata by one ASCII byte and exercised both write modes through IPC. It also supplied the over-limit file directly as a draft. The backend tests independently verified the serialized-size check.

| Encoded bytes | Open | Save | Autosave and recovery |
| ---: | --- | --- | --- |
| 16,777,215 | Accepted | Identical | Identical file and recovered preview |
| 16,777,216 | Accepted | Identical | Identical file and recovered preview |
| 16,777,217 | Rejected; exact file stayed open | Rejected; previous file unchanged | Write rejected, prior draft intact; over-limit draft rejected |

The workspace maximum is inclusive. The separate [transport limits](STITCH_VISUALIZATION.md#data-and-limits) still apply: a 12 MiB edit request or schema 1 import budget and a 16 MiB preview budget. The metadata cases establish the file boundary for projects whose preview fits; they do not establish arbitrary editability of a 16 MiB source.

## 100,000-stitch workload

Final run (`prepare.json`, `workload/viewer.json`, `compare.json`). The synthetic 400 × 1,000 mm Tatami rectangle has 1,000 rows, 100,000 sewn movements, 999 jumps and one END. Its editable file is 4,910,986 bytes and the preview is 5,228,477 bytes. Both fit, so the desktop used the same case throughout. Its dimensions are for load testing only.

| Operation | Measurement and scope |
| --- | --- |
| Generation | 11.226 s for Python generation, sequencing and preview construction |
| Save preparation | 18.539 s to serialize and revalidate; 0.005 s separate fixture write, without native atomic replacement |
| Load | Python open, regeneration and equality 15.312 s. Native Open through worker completion 21.735 s including dialog and IPC; worker indexing 188.3 ms |
| First full draw | 45.4 ms for the first measured draw at command 101,000, with Canvas interception disabled |
| First seeks | Back to 50,500: 21.2 ms draw, 161.7 ms through two animation frames. Forward to 101,000: 15.5 / 88.9 ms |
| Repeated seeks | Two further back/forward pairs: draws 10.8, 13.8, 10.0, 11.8 ms; through two frames 110.2, 75.6, 70.9, 82.0 ms |
| Edit and Undo | 1 mm X translation through regenerated worker result 13.728 s; Undo 16.502 s, clean again |
| Native save | Ctrl+S through enabled Save 33.541 s, timestamp changed, identical bytes |
| Export | 15.417 s for preflight and both native file dialogs; separate Python encoding 3.099 s. All 100,000 decoded targets matched the plan in the 303,512-byte DST |
| Memory | CDP `Runtime.getHeapUsage` after seeks: 12,993,720 bytes used of 21,913,600 allocated in the page's V8 heap. Single sample; excludes native, Python, worker, GPU and other process memory. No peak RSS claim. |

The first fractional X nudge triggered the existing generation budget. A two-row reproduction gave 100 stitches per row at X=0 and 1 mm, and 101 at X=0.1 mm. Binary64 subtraction at the exact 4 mm maximum requires an extra interval under the [strict ceiling rule](TATAMI_FILL_ENGINE.md). At 1,000 rows this exceeds the 100,000-stitch object budget. The rerun asserted an explicit error, unchanged replay and clean state before the successful 1 mm edit. No ceiling was relaxed. Regeneration and persistence latency near this limit remain substantial. These are individual development measurements, not throughput guarantees.

## First failures and reruns

- `.tools/phase02-2a340bbe33ff429fa903adbc442f0945/`: native Open initially needed edit control 1148. Another attempt asked a locked layer to hide and timed out. The revised test hides before locking and asserts that Show is disabled. The first size run encountered a Save As filename control that had not appeared yet.
- `.tools/phase02-dd225076c84344eb9556a94354ce1506/`: `restore/viewer.json` records the successful badge, mixed and legacy checks before the fractional nudge was rejected. `workload/viewer.json` records the separate successful rerun. `limits-first/` encountered a common-dialog timing failure. The driver now waits for a visible, enabled filename field and uses bound Save for the boundary cases. `limits/viewer.json` records all three size checks and the save conflict checks before the process-level Close request failed to show a prompt. The stalled attempts lacked clean shutdown evidence. No audit desktop or backend process remained from them. `protect/` repeated the save and close sequence using UI Automation on the verified titled window, and `recover/` completed the restart checks. Both logged clean shutdowns.
- The final run repeated all stages together in the fresh profile listed under Decision. Screenshots: `editor-640.png`, `editor-1440.png`, `keys-640.png`, `keys-1440.png`, `mixed.png`, `command-22.png`, `close-guard.png`, `recovery.png`. Each stage has a `desktop.err.log`; each viewer stage writes its observations to `viewer.json`. Evidence directories are local and ignored by Git.

## Qualification limits

The desktop and native file dialogs ran on Windows 10. Viewport sizes and scale factors (1× and 1.25×) were emulated. WebView2 keyboard events and DOM tests covered AZERTY/QWERTY key interpretation, AltGr, composition and text editing. No physical layout, display change or OS interception test was performed. The host defines no application menu accelerators to exercise; the system window menu is separate. Windows 11, packaging, actual power loss, hardware limits, fabric behavior and physical sew-out remain unverified.
