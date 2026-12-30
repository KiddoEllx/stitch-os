# Development status | 2026-12-30

**Phase 02 — Professional UI/UX and Editor**  
**Step 2.15 — Complete editor audit · complete**

**Application version 0.1.0**

## Scope implemented

- Step 2.15 completed the [Phase 02 editor audit](PHASE_02_E2E_REPORT.md). **READY FOR PHASE 03** for development. The dashboard step label is corrected. `tests/phase02.ps1` runs verification with disposable desktop profiles, projects, recovery and databases. The file formats, generator budgets and application dependencies are unchanged.

- Step 2.14 adds [Keyboard Shortcuts](STITCH_VISUALIZATION.md#keyboard-shortcuts) to the dashboard and viewer, with F1, grouped search, toolbar hints and restored focus. Decision 036 records the shared action registry, displayed-letter matching and conflict checks. Canvas focus enables V, N, P and F. Ctrl+Shift+E enters DST review. File dialogs, history and validation retain their existing owners. No schema changes, dependencies, OS hotkeys or native accelerators were added.

- Step 2.13 adds [editable projects and recovery](STITCH_VISUALIZATION.md#editable-projects-and-recovery). Decision 035 records the separate `.stitchos` v1 envelope, exact plan comparison, explicit save point and native path ownership. Schema 1 remains available for read-only review and DST export. Autosave covers dirty committed sources including untitled, blank and all-hidden work. The desktop uses the existing Windows bindings with the storage feature enabled. No new packages, lockfile changes or schema 1 migrations.

- Step 2.12 added [manual digitizing tools](STITCH_VISUALIZATION.md#manual-digitizing-tools) in Design outlines and Both. Digitize supports explicit MANUAL targets, dual-rail Satin and direction rungs, Tatami direction and entry/exit controls. Decision 034 covers the direct fragment adapter, starting settings and traversal. Existing document transactions, history, snapping and DST preflight remain in use. No schema, persistence, underlay generation or dependency changes.

- Step 2.11 added [precision tools](STITCH_VISUALIZATION.md#grid-rulers-guides-and-snapping) to the shared viewer. Optional millimeter rulers and configurable grid spacing follow the measured canvas. Guide positions, locks and visibility stay in document view state. Snapping is off initially. Pen, Shapes, node anchors, translation and resizing share the same target selection and temporary Alt bypass. Decision 033 covers target priority and constraints. No persistence, schema, engine or dependency changes.

- Step 2.10 added [session history](STITCH_VISUALIZATION.md#undo-redo-and-history) for successful workspace transactions. Undo, Redo and the History panel restore the complete generation source through the existing validated pipeline. The cursor moves only on success. Unchanged edits, failed operations and navigation preserve the future. A new accepted edit branches from the selected state. Decision 032 records the retention limits, baseline and session guards. No disk history, autosave, new dependencies or schema changes were added.

- Step 2.9 added the [Thread Color Manager](STITCH_VISUALIZATION.md#thread-color-manager). Threads supports a searchable palette, optional supplier details, synchronized picker, HEX and RGB, independent duplication, assignment, shared edits and unused-entry deletion. Drawing and highlight choices follow IDs separately. Decision 031 covers inherited locks, hidden references and repeated sewing blocks. The blank project keeps both Turquoise A and Gold B. No supplier library, automatic sorting, undo history, schema, dependency or persistence changes were introduced.

- Step 2.8 added [Stitch Properties](STITCH_VISUALIZATION.md#stitch-properties) beside Layers. It follows selected IDs, edits Running and Triple Running paths, existing Satin columns and Tatami fills, and offers an explicit fill copy for a single simple closed outline. Mixed selections send only changed compatible settings. Drafts remain local, block stale export and clear on cancel or leaving the panel. Decision 030 records the spacing, compensation, repeat and copy conventions. The project schema, dependencies, storage and stitch algorithms are unchanged.

- Step 2.7 added [Layers and Object Manager](STITCH_VISUALIZATION.md#layers-and-object-manager) to the resizable inspector. It supports creation, renaming, independent copies, confirmed deletion, drag and keyboard moves, synchronized selection and a separate active drawing layer. Visible locks protect editing and preserve sewing. Hidden content is excluded from regenerated plans and listed before DST export. Empty designs keep their source without a plan. Decision 029 covers these semantics and the additional gold B thread on blank designs. Project schema 1, dependencies, storage, generators, sequencing policy and DST encoding are unchanged.

- Step 2.6 added [Geometric shape tools](STITCH_VISUALIZATION.md#geometric-shape-tools) in Design outlines and Both. Line, Rectangle, Rounded rectangle, Ellipse, Circle, Polygon and Star share the Pen layer, thread, Running settings and regeneration flow. Drag or use the inspector for numeric creation. The eight-tip Moroccan preset and cubic arc construction are documented in decision 028. Each accepted shape becomes one selected editable path. No changes to schema, dependencies or persistence.

- Step 2.5 added [Pen and Edit Nodes](STITCH_VISUALIZATION.md#pen-and-edit-nodes) to Design outlines and Both. Blank designs begin with a visible unlocked layer, a turquoise thread and no plan. New Running paths use the chosen pitch and thread. Node editing supports Running and Triple Running sources. Decision 027 covers explicit Bézier geometry and the in-memory profile. The existing regeneration, sequencing, validation and export flow handles completed edits. No schema, dependency or persistence changes.

- Step 2.4 added [selection and transforms](STITCH_VISUALIZATION.md#selection-and-transforms) in Design outlines and Both. Built-in designs carry a known generation profile. Drag previews stay local. Confirmed edits rebuild all visible objects and validate the entire sequence before replacing the in-memory design and export buffer together. Decision 026 explains the import boundary. Schema 1, the generators, the sequencer, DST encoding and dependencies are unchanged.

- Step 2.3 added [Stitches, Design outlines and Both](STITCH_VISUALIZATION.md#interactive-design-canvas), a millimeter cursor and rectangle zoom. The authenticated preview carries visible source paths and thread IDs in design order. Decision 025 covers the shared camera and SVG overlay. Project schema 1, generators, sequencing, DST encoding, permissions and dependency locks are unchanged.

- Step 2.2 reorganized the [read-only viewer](STITCH_VISUALIZATION.md#workspace-layout) around the existing canvas. The design name and file actions sit above it, view tools on the left, inspector on the right and transport below. Decision 024 covers local width and collapse preferences. No rendering, backend, project format, dependency or permission changes.

- Step 2.1 applied the [desktop design system](DESIGN_SYSTEM.md) to the existing dashboard, viewer, playback controls and native DST review. Decision 023 covers the shared tokens, independent highlight and active thread semantics. The engine, file contracts, permissions and lockfiles are unchanged.

- Created the React dashboard, design tokens, Zustand snapshot store and Tauri status adapter.
- Created the Rust supervisor, child-owned loopback binding, authenticated private session, bounded readiness and retry handling.
- Created FastAPI configuration, JSON diagnostics, exception handling, versioned API, SQLite initialization and live probes.
- Added automated tests, dependency locks, developer instructions and all project memory documents. See [architecture](ARCHITECTURE.md) and [decisions](DECISIONS.md) for boundaries and license review.
- Added the [schema 1 embroidery model](EMBROIDERY_DATA_MODEL.md) under backend/app/domain. It covers structural geometry, RGB threads, palette, hoop, six typed stitch configurations, ordered underlay, editable objects and layers, design revisions, command unions, optional plans, derived counts and the project JSON codec.
- Step 1.2 added six deterministic test fixtures under backend/tests/domain and updated the dashboard step label.
- Decisions 005–007 document millimeters and counterclockwise degrees, immutable snapshots, plan reference resolution and strict versioned serialization.
- Added the [computational geometry engine](GEOMETRY_ENGINE.md) under backend/app/geometry. It operates on immutable schema 1 geometry independently of the desktop, API, storage and stitch plans. The domain, codec and application version are unchanged. The dashboard shows the current step.
- Decisions 008–009 document the private GEOS adapter, dependency licenses, binary64 precision and separate physical budgets for deviation and length. Invalid regions require explicit correction by callers.
- Added [single and repeated running stitches](RUNNING_STITCH_ENGINE.md) in backend/app/engines/running_stitch. The Python entry points generate real absolute STITCH fragments with a required initial position, statistics and diagnostics. Decisions 010–011 cover transient settings, hard constraints, quality preferences and fragment ownership. There are no new dependencies, schema changes, UI controls, routes or storage changes.
- Added the [Satin Stitch Engine](SATIN_STITCH_ENGINE.md) under backend/app/engines/satin_stitch for single open and closed dual-rail columns. Decisions 012–013 preserve schema 1 per-pass spacing and define optional same-side pitch, guided correspondence, compensation, split handling and containment checks. Only the dashboard step label changed in the desktop. No dependency, schema, application version, route or storage changes.
- Added the [Tatami Fill Engine](TATAMI_FILL_ENGINE.md) under backend/app/engines/tatami_fill. Decisions 014–015 document the shared grid, independent fragment positioning, source topology and offset rules. Existing Stagger and TatamiFillParameters remain the editable intent. Generation options are transient. The only desktop change was the current step label.
- Added the [Stitch Sequence Engine](STITCH_SEQUENCE_ENGINE.md) under backend/app/engines/stitch_sequence. Decisions 016–017 cover source binding, design order, independent replay, protected travel, controls and optional anchoring. No generator, domain schema, dependency, API or desktop changes were needed in Step 1.7.
- Added the [Stitch Viewer](STITCH_VISUALIZATION.md) from the dashboard. Decisions 018–019 cover the bounded authenticated preview, read-only project loading, generated examples and local indexed Canvas playback. Schema 1, dependency locks, storage and the application version are unchanged.

- Added [classic DST export](DST_EXPORT.md) with full-plan preflight, a separate UTF-8 thread sheet and a native Windows save dialog. Decisions 020–021 explain the explicit writer and native destination ownership. The project schema, app version and database remain unchanged.

## Environment and installed components

The checkout initially contained only a PowerShell cache directory and had no Git metadata or project instructions. The host is Windows 10 x64 build 19045 with PowerShell 5.1, Git, WebView2 159.0.4402.78, Node 22.23.3, npm 10.9.9, Python 3.11.0 and SQLite 3.38.4. The Python launcher, system Rust, MSVC C++ workload and Windows SDK were absent in the audited paths. Rustup installed Rust and Cargo 1.101.0 locally. The GNU toolchain uses w64devkit 2.12.1 with Rust's self-contained libraries. No system PATH changes were made.

| Area | Direct versions or lock |
| --- | --- |
| backend/.venv | FastAPI 0.168.5, Pydantic 2.14.4, Uvicorn 0.58.0, HTTPX 0.28.1, Pytest 9.2.0, Ruff 0.17.8. See requirements.lock. |
| Geometry | Shapely 2.1.2 with bundled GEOS 3.13.1 and NumPy 2.3.5. CPython 3.11 x64 wheels installed. |
| frontend | React and React DOM 19.3.1, TypeScript 5.9.3, Vite 7.3.8, Tailwind 4.3.5, Zustand 5.1.1, Lucide React 0.577.0, Tauri API 2.13.0, CLI 2.13.1. See package-lock.json. |
| frontend tooling | Vitest 4.1.12, Testing Library React 16.3.3, jest-dom 6.9.1, jsdom 27.4.0, ESLint 9.39.5, Prettier 3.10.3. |
| frontend/src-tauri | Tauri 2.13.1, tauri-build 2.8.1, Serde 1.0.230, serde_json 1.0.157, ureq 3.6.1. See Cargo.lock. |

## Step 2.15 verification

- Baseline 597 distinct cases. Final: 494 Pytest, 103 frontend (normal Vitest concurrency), 5 Rust, **602 total**. Added regression checks for UTF-8 size boundaries, a mixed reordered design and interrupted replacement. Static checks and production build passed. The [report](PHASE_02_E2E_REPORT.md) records initial automation failures, a Cargo file lock, reruns and the existing TestClient warning.
- Final Windows 10 native run `.tools/phase02-0636fd780f66406d8bcfc67069e155ca/`: seven launches, eight clean backend shutdowns and 44 viewer checkpoints. Badge project, DST and thread sheet were byte-identical after relaunch, edit and undo. Independent decoding matched 202 targets and the record 146 color change. Mixed and schema 1 hole checks passed. The last-good file survived recovery and discard. Open, Save and recovery passed at 16,777,215 and 16,777,216 bytes and rejected 16,777,217.
- The 100,000-stitch editable design fit in 4,910,986 bytes. The strict 4 mm ceiling caused an over-budget fractional nudge to roll back; 1 mm edit and Undo succeeded. Native save took 33.541 s. All 100,000 exported targets matched. DPI and layout input were simulated. Physical sew-out, power loss, packaging and Windows 11 remain unverified.

## Step 2.14 verification

- The starting inventory found separate dashboard and viewer file listeners, history, player, drag, precision and panel handlers, plus local form, divider, tab and dialog behavior. Escape could previously reach multiple listeners. The dispatcher now chooses one interaction. Arrows have separate selection, playback, tab and divider contexts. No overlapping binding conflicts remain. The Windows host defines no application menu accelerators; consumed events are ignored.
- The final Windows 10 Tauri/WebView2 run in `.tools/phase01-step214-c/` passed 24 checks and shut down the backend cleanly. `badge.png` shows an original sports badge using two turquoise hexagons, a line and a gold star. `shortcuts.png` and `search.png` show the reference and search. `viewer.json` records V, N, Pen draft cancellation, focus restoration from F1 and DST review, nudge, undo, redo, native save, reopen and cleanup. The expanded run also verified dashboard F1, repeated Ctrl+S without extra disk writes, Arabic and simulated AltGr text, field Delete and one Open across viewer remount.
- The 20,741-byte `.stitchos` files matched byte for byte before navigation, after navigation and after undo. All four 1,178-byte DST exports, including reopen, matched with three jumps per trim. SHA-256: `0B997CBF931ABDB7EE2F0CEA004C075A1445251F85D04763CC30457440092F39`. The fixture had 203 sewn movements and one thread change. Layout events were simulated. Physical AZERTY, QWERTY and AltGr keyboards, OS key interception and a real menu accelerator were not tested.
- All 103 frontend tests passed in two runs with default workers and timeouts: `npm.cmd --prefix frontend test -- src/viewer/test/Viewer.test.tsx` (53 in 92.43 s) and `npm.cmd --prefix frontend test -- --exclude src/viewer/test/Viewer.test.tsx` (50 in 37.18 s). An earlier run concurrent with the desktop and build had 12 five-second timeouts. Tests exposed an overly broad chord search and an ambiguous dashboard button query; both were corrected. TypeScript, ESLint, Prettier, Vite production build and `git diff --check` passed. No backend or Rust sources changed in this step.

## Step 2.13 verification

- Windows 10 Tauri/WebView2 passed 37 checks across five launches with five clean backend shutdowns. Evidence under `.tools/phase01-step213-d/`: `first.json`, `second.json`, `before.png`, `curved.png`, `close.png`, `conflict.png`, `source.json`, `decoded.json`, DST and thread sheet pairs. A disposable mixed fixture from `backend/tests/test_workspace.py` was opened, saved as `غرز-刺繍.stitchos`, saved again, closed, relaunched and reopened. All source settings, IDs, profile options and plan bytes matched. With three jumps per trim, the two 1,094-byte DSTs and 111-byte B/A/B UTF-8 sheets were identical. Independent pyembroidery decoding matched all 142 sewn targets, starting (30, 0), (30, 40), (30, 0) in tenths of a millimeter.
- Reopened reversed cubic Satin with three rungs, removed one, undid to the clean state and redid the edit. The Tatami direction remained 90° with one hole. A canceled Open and Close, malformed and future project files, an external file change and Save As to another file preserved the expected work. The external-change probe deliberately replaced the disposable Unicode file after comparison. `seed.stitchos` retains the original bytes.
- `crash.json`, `later.json`, `recover.json` and associated logs show forced termination of the test desktop after autosaving an untitled two-layer project. The child detected EOF and shut down. Later retained the draft through a second restart. Recover opened a dirty copy, canceling Save retained the file and explicit Save cleared it. No machine power loss or physical sew-out was tested. Recent edits can be lost during the debounce or before a write completes. Files are limited to the documented size and supported profile.
- The final native run also checked undo and redo across an explicit save, a locked destination (`locked.png`), canceled and successful saves before New, discard cleanup and saving and reopening a blank design. A failed replacement kept prior bytes and blocked New. The initial automation needed the Windows Open dialog's edit control ID 1148 and a page-ready check.
- All 490 Pytest cases passed with the existing Starlette warning. Ruff lint and format passed. Cargo fmt, locked check, all four Rust tests including actual authenticated IPC and backend restart, and Clippy with warnings denied passed. The project test includes file locks, Unicode destinations, conflicts, failed Save As and cleanup.
- Two frontend runs under load had 16 and 12 five-second timeouts. An isolated single-worker run passed all 96 tests, then the standard `npm test` passed all 96 in 66.96 s without changing timeouts. New coverage includes immutable competing writes, continuous editing, delayed completion, retired drafts, recovery choices and failed guards. TypeScript, ESLint, Prettier and the Vite production build passed.

## Step 2.12 verification

- Three focused frontend cases passed for snapped and canceled Manual Stitch drafts, editing repeated positions by index and editing Satin rails and rungs. Two normal suite runs each passed 87 of 88 tests. The layer-selection test timed out on the first and the keyboard-resize test on the second. Scoping their accessible button queries to their panels preserved all interactions, assertions and the five-second timeout. The final normal run passed all 88 cases in nine files in 69.82 s. No serial rerun was used.
- TypeScript, ESLint, Prettier, the production Vite build, Cargo fmt, check, three Rust tests including authenticated IPC and restart, and Clippy with warnings denied passed.
- The edited Windows workspace passed eight Tauri/WebView2 checks with a clean backend shutdown. A snapped manual sequence (0, 0), (3, 0), (3, 4), (3, 0) mm gave three STITCH movements, 11 mm sewn and zero ties. Moving the third point made 13 mm. Undo returned to 11 mm. Independent pyembroidery decoding found the ordered targets (30, 0), (30, 40), (30, 0) in tenths of a millimeter. The two exported 524-byte files matched byte for byte.
- The first curved column exposed almost coincident subdivision breaks from neighboring Bézier rail samples. Comparing distances along the rails alone missed a second case. The fix checks centerline coordinates against the existing join tolerance, retains authored rungs and rejects folded or indistinguishable constraints. The repeat run sewed 82 stitches on two cubic rails with three rungs and reversed the traversal. Dragging the reference Tatami direction from 0° to 90° preserved the central hole and updated Properties.
- Native evidence in `.tools/phase01-step212-c/` includes `manual.png`, `draft.png`, `curved.png`, `direction.png`, `manual.dst`, `undo.dst`, `decoded.json` and `viewer.json`. Traversal editing covers open Running and Triple Running, seams at closed Running anchors and open dual-rail Satin. Physical sewing remains unverified.
- All 487 Pytest cases passed including direct sequencing, locked paths, invalid movements, crossing rungs, straight and curved columns, seams, reversal and Tatami hole and stagger preservation. Ruff lint and formatting passed. The existing Starlette TestClient deprecation warning remains.

## Step 2.11 verification

- All 85 frontend tests across nine files passed under normal execution in 78.22 s. Coverage includes tick placement, negative coordinates, grid thinning, target priority, hidden guides, locked curves, exclusion of moving objects, group offsets, proportional resizing, Pen and node anchors, Escape, Alt and fractional DPI. TypeScript, ESLint, Prettier and the Vite production build passed.
- At 10 CSS px/mm with a 6 px tolerance, X = 9.5 snapped to the vertical guide at 10 and X = 9.3 stayed unchanged. The 20 px/mm unit test kept 9.5 unchanged. The desktop retest used two zoom steps to 19.6 px/mm. Alt bypassed snapping.
- The initial native line probe exposed a fractional pointer residual of about 0.000003 mm on Y, giving nine movements. A winning guide now takes a coincident grid intersection if it is also within tolerance and the drag is unconstrained. A regression fixture preserves the original pointer values. The retest reached exactly (20, 0) mm. With 2.5 mm pitch and ties off, the plan and independent pyembroidery decoding both gave eight Running movements. The two 539-byte DSTs were identical after hiding, locking, deleting and adding guides.
- Windows Tauri/WebView2 passed 14 checks with a clean backend shutdown. These covered replacement, ruler creation and repositioning, snapping, guide isolation, undo to a clean blank, redo and 850 × 640 layout. Evidence is in `.tools/phase01-step211-b/` with `viewer.json`, `decoded.json`, `before.dst`, `after.dst`, `rulers.png`, `active.png`, `precision.png` and `small.png`. DPR 1.25 was emulated. Physical multi-monitor changes were not exercised.
- Ruff lint and formatting passed. All 480 backend tests passed with the existing Starlette TestClient deprecation warning. Cargo fmt, check, all three Rust tests including real IPC and restart, and Clippy with warnings denied passed.

## Step 2.10 verification

- All 77 frontend tests passed under normal execution, including the focused history cases for structural sharing, branch replacement, eviction, one-entry drags, keyboard focus, restore and replacement failures, pending cancellation and stale responses. TypeScript, ESLint, Prettier and the Vite production build passed.
- All 480 backend tests passed, including restore transport, blank and all-hidden sources, regenerated motif, resize, thread assignment and RGB restoration. Ruff lint and formatting passed. The existing Starlette TestClient deprecation warning remains. Cargo fmt, check, all three Rust tests including authenticated restore IPC and restart, and Clippy with warnings denied passed.
- The Windows Tauri/WebView2 run passed 21 checks and closed the backend cleanly. Both history directions, direct state selection, baseline dirty state, replacement with a blank design, visibility restoration, a branch at the same revision, draft protection and an 850 × 640 viewport at emulated DPR 1.25 were exercised. Evidence in `.tools/phase01-step210-a/` includes `viewer.json`, `decoded.json`, `resize.png`, `history.png`, `hidden.png`, `small.png`, ten DSTs and three UTF-8 sheets.
- With ties off, the 20 mm Running line at 2.5 mm pitch resized to 40 mm gave 8 → 16 → 8 → 16 sewn movements. Reassigning the B line in A/B/A produced 2 → 0 → 2 → 0 changes. Independent pyembroidery decoding matched all native targets and change positions. Six file comparisons were byte-identical. The RGB-only edit kept the DST unchanged. Undo restored the swatch and original thread sheet.
- The Phase 01 100k Tatami fixture produced 100,000 stitches, 101,000 commands and a 5,228,477-byte JSON preview. The real timeline function retained 51 source states for a simulated series of 50 layer renames. The UTF-8 source budget charged 36,652 bytes before sharing. Node V8 serialization of the retained timeline used 11,270 bytes with one shared object list. This measures serialized history data for a geometry-preserving workload. It excludes live heap overhead, current replay and temporary regeneration buffers. Geometry-heavy changes can reach the 32 MiB source budget earlier. Local results are in `.tools/history-cost-210/cost.json`.

## Step 2.9 verification

- The Phase 01 acceptance report recorded 448 backend passes. Before editing, full Pytest collection found 472 cases. The 24 additional cases match 22 in the new layer, path, property and transform suites and two added preview tests. Repeating Step 2.8’s focused collection found 292. Its scope omitted 92 domain, 84 geometry and four status cases, accounting for all 180. The current full suite passed 477 tests including five new palette tests. Ruff lint and formatting passed. The existing Starlette TestClient warning remains.
- The first normal frontend run passed 70 of 71 tests. The existing playback/export test exceeded five seconds. Scoping its accessible button queries to the relevant control groups, header, footer and dialog kept all interactions, assertions and timeouts intact. The subsequent normal `npm test` run passed all 71 across seven files in 43.13 s. No serial rerun was used for Step 2.9. TypeScript, ESLint, Prettier and the production build passed.
- The native blank-design fixture used three 5 mm Running lines with pitch 2.5 mm, ties off and IDs A/B/A sharing #50E2CB. The plan and independent pyembroidery decoding agreed on all six targets and changes after stitches 2 and 4. The UTF-8 sheet listed A/B/A with the Arabic name فيروز on B. Editing only A to #D44284 updated both A blocks in the sheet and the viewer. The classic DST bytes were identical with the same movements, IDs and label. Assigning the middle object to A reduced the plan and DST to zero changes and the sheet to one A block. DST carries the change records. The sheet identifies threads.
- Cargo fmt, check, three tests including authenticated palette IPC, restart and shutdown, and Clippy with warnings denied passed. Windows desktop evidence in `.tools/phase01-step29-a/` includes 14 checks in `viewer.json`, `decoded.json`, the three DST and UTF-8 sheet pairs and `aba.png`, `shared.png`, `recolored.png`, `duplicate.png` and `small.png`. The desktop checked editing, cancellation, Pen and Shapes targeting and a narrow workspace with emulated scaling. A second run passed six checks including thread creation, keeping the active ID after deleting an earlier entry, protecting the locked original during a new-thread assignment, and blocking deletion of a hidden reference. See `.tools/phase01-step29-b/` for `motif.png`, `locked.png`, `hidden.png` and `viewer.json`. Both runs shut down cleanly.
- Palette edits are session-only. Legacy imports and Stitches remain read-only with their original export path. Review hierarchies missing from oversized previews cannot supply usage counts. No physical sew-out or supplier matching was performed.

## Step 2.8 verification

- All 66 frontend tests passed with `npm test -- --no-file-parallelism`. Six tests exceeded the five-second limit in the initial parallel run. Serial execution kept the same timeouts and assertions. Coverage includes draft cancellation, invalid settings, mixed selection, stale and rejected responses, Satin split limits and fill selection. TypeScript, ESLint, Prettier and the Vite production build passed.
- 292 focused Python tests passed across stitch properties, the three generators, sequencing, layers, path edits, transforms, preview, DST and Phase 01 references. Ruff lint and formatting passed. The existing Starlette TestClient deprecation warning remains. Cargo fmt, check, three tests including authenticated properties IPC and restart, and Clippy with warnings denied passed.
- With ties off, the 20 mm Running line at 2.5 mm and 2 mm produced 8 and 10 sewn movements. Triple Running at 2 mm produced 30. A 20 × 10 mm Tatami rectangle with centered 1 mm spacing, 4 mm balanced stitch length and no stagger produced 50 at 0° and 60 at 90°. Independent pyembroidery decoding matched plan targets in the Python fixtures and confirmed the counts in native exports. Canceling a draft preserved the revision and identical DST bytes. A straight 20 × 4 mm Satin fixture changed from 50 to 25 sewn movements as same-side spacing increased from 0.8 to 1.6 mm.
- Windows Tauri/WebView2 passed 11 checks and one clean backend shutdown. The explicit fill came before the original outline, giving 74 sewn movements together before hiding the outline for isolation. The run also applied half stagger and checked 850 × 640 at emulated DPR 1.25. Evidence in `.tools/phase01-step28-a/` includes `viewer.json`, `decoded.json`, six DST exports and Both captures `inspector.png`, `copy.png`, `fill.png`, `stagger.png` and `small.png`.
- Changes remain session-only. Legacy projects without regeneration settings stay read-only. Each changed transaction regenerates all visible objects at a common revision before sequencing once. The inspector offers named stagger presets and preserves existing custom values until replaced. No physical machine sew-out was performed.

## Step 2.7 verification

- 62 frontend tests passed, including canvas and panel selection, Pen and Shapes targeting, inherited flags, grouped moves, deletion confirmation, Escape, stale responses, rollback, all-hidden recovery and read-only imports. TypeScript, ESLint, Prettier and the Vite production build passed.
- 51 focused Python tests passed for layer changes, paths, transforms, preview, DST and Phase 01 references. Tests checked source-order moves, independent geometry after duplication, stable original IDs, thread and parameter retention, locked bulk actions, empty designs and restoration. Ruff lint and formatting passed. The existing Starlette TestClient deprecation warning remains. Cargo fmt, check, three tests including authenticated layer IPC and shutdown, and Clippy with warnings denied passed.
- Three 5 mm horizontal lines began at X = 0, 10 and 20 mm on separate layers with 2.5 mm pitch and ties off. The desktop plan and pyembroidery decoding of native DST files agreed on every sewn target and change position. A/B/A sewed the lines in order 1, 2, 3 with two changes. A/A/B sewed 1, 3, 2 with one change. Hiding B sewed 1, 3 with zero changes. Locking the first visible A preserved identical DST bytes. DST records the change positions. Thread identities come from the source and replay.
- Windows Tauri/WebView2 passed 20 viewer checks and the backend shutdown check. The run tested Escape and insertion markers, exclusion review, all-hidden recovery, a Moroccan star with a second-layer ring, selection independent of drawing destination, copying, a cross-layer object drag, Move up, deleting the last layer, Pen on a new layer and the 850 × 640 viewport at DPR 1.25. The first script clicked the inspector collapse button instead of the tab. The final script targeted the tab directly. Evidence in `.tools/phase01-step27-c/` includes `viewer.json`, `decoded.json`, `aba.dst`, `aab.dst`, `aa.dst`, `locked.dst`, `star-layers.png`, `selected.png`, `marker.png`, `exclusions.png`, `hidden.png` and `small.png`.
- Editing remains session-only. Imports show the stored hierarchy read-only because generator settings are absent. Display scaling was emulated. No physical machine sew-out or large hierarchy benchmark was performed.

## Step 2.6 verification

- 57 frontend tests passed, covering drag directions, Shift constraints, horizontal and vertical lines, negative coordinates, zoom, fractional pixel ratios, arc tangencies, maximum radius, 3–64 sides and tips, invalid input, capture loss, Escape, export rollback, locks, imports and Pen behavior. One playback test timed out during a concurrent desktop run. The isolated suite passed with unchanged timeouts. TypeScript, ESLint, Prettier and the Vite production build passed.
- 48 focused Python tests passed for paths, transforms, preview, DST and Phase 01 references. Ruff lint and format passed. The existing Starlette TestClient deprecation warning remains. Cargo fmt, check, three Rust tests including real IPC and shutdown, and Clippy with warnings denied passed.
- On a blank design, the reverse-dragged 40 × 30 mm rectangle at 2.5 mm pitch preserved all corners with zero ties. The plan and independently decoded Windows DST each measured 140 mm sewn in 56 STITCH movements. Pyembroidery confirmed all 56 targets. Escape during a new shape left identical DST bytes. The 20 mm circle used four cubic segments. Maximum rounding on a 40 × 30 mm outline produced four cubics and two straight edges. Existing object IDs survived both appends.
- The final native Tauri/WebView2 run passed 15 checks and confirmed backend shutdown. At 140% zoom and emulated DPR 1.5, the Moroccan star had 16 distinct vertices. Moving the first node regenerated revision 2 with 63 stitches, down from 64. A vertical line at X = −5.75 mm, a heptagon sharing its endpoint, an ellipse and an open Pen path then succeeded. Evidence in `.tools/phase01-step26-e/` includes `viewer.json`, `rectangle.dst`, `cancel.dst`, `decoded.json`, `star-both.png`, `star-nodes.png` and `star-edited.png`.
- An earlier run caught a tiny trigonometric residual at the heptagon's 90° tip. Sequencing rejected the distinct near-coincident start and retained the prior plan. Shape construction now reuses the transform direction calculation for cardinal angles and retains exact dragged tips and unconstrained line endpoints. The sequencer's precision checks are unchanged. The desktop script also corrected its expected revision after starting a second blank design and repeated the pointer move if the preview had not reached the requested dimensions.
- Edits remain in memory. Shape settings apply only during creation. Schema 1 imports without regeneration settings remain read-only. Display scaling was emulated. No physical display change or machine sew-out was tested.

## Step 2.5 verification

- 47 focused frontend tests passed. The reference cubic from (0, 0) to (10, 0) with controls (0, 10) and (10, 10) split at (5, 7.5) for t = 0.5. Both halves agreed with the original at 101 samples. Tests also covered exact quadratic conversion, seam continuity, short handles, keyboard focus, corrected drafts, failed regeneration and lost capture.
- 47 focused Python tests passed across path edits, transforms, preview, DST and the Phase 01 references. They covered both Running variants, locked and hidden sources, invalid pitches and threads, and authenticated path requests. The existing Starlette TestClient warning remains. TypeScript, ESLint, Prettier, Vite production build, Ruff lint and format, Cargo fmt and check, three Rust tests and Clippy with warnings denied passed.
- The final native Windows Tauri/WebView2 run passed 35 checks and confirmed backend shutdown. Pen appended a Running path to the motif with thread T2. A blank design produced 8 sewn movements for 20 mm at 2.5 mm pitch with ties off. Independent pyembroidery decoding verified all eight targets at 25-unit intervals. Windows Save As produced identical bytes after Escape and capture loss. Invalid deletion preserved the two-anchor line.
- A closed three-cubic petal produced 62 stitches. Double-click insertion, zoom alignment at 140% with emulated DPR 1.5, moving the inserted anchor, independent corner handles, smooth alignment and valid deletion passed. The edited petal showed 63 stitches at revision 3. The first script targeted a node outside the zoomed viewport. The final run checked a visible node. Evidence under `.tools/phase01-step25-c/` includes `viewer.json`, `blank.png`, `line20.png`, `petal-draft.png`, `petal-handles.png`, `petal-regenerated.png`, `line20.dst` and `cancel.dst`.
- Edits and handle linkage are session-only. Schema 1 imports remain viewable and exportable with editing disabled because generation settings are absent. WebView2 emulated viewport and pixel ratio changes. Physical display changes and machine sew-outs were not tested.

## Step 2.4 verification

- 38 frontend tests and 43 focused backend tests passed (transforms, preview, DST and Phase 01 references). Checks covered locks, group transforms, curve extrema, Satin rails and guides, directional fill, containment after rotation, reflection and scaling, pointer cancellation, stale responses, rollback and export. Prettier, ESLint, TypeScript, Vite production build, Ruff check and format passed. The existing Starlette TestClient adapter warning remains. Cargo fmt, check, three tests including authenticated IPC and shutdown, and Clippy with warnings denied passed.
- Native Windows Tauri/WebView2 passed 38 checks with a clean backend shutdown. Evidence under `.tools/phase01-step24-b/` includes `viewer.json`, `motif-selection.png`, `motif-transformed-both.png`, `hole-22.png`, `preview.png`, `hole-moved.png`, `line40.png` and `small.png`. The run selected all 35 motif objects by box, toggled membership, rotated the star by 11.25°, tested overlapping contours and holes at multiple zoom levels and two emulated pixel ratios, and exercised opposite-anchor resizing and rotation. An invalid 0.1 mm Tatami height restored the valid plan and command 22. Tests supplied both confirmation answers for replacement.
- With Travel hidden, all 17 sewn segments at command 22 matched the reference. Selection and Escape cancellation produced identical DST bytes to the original hole fixture through Windows Save As. A centered width change from 20 to 40 mm at a fixed 2.5 mm Running pitch with ties off yielded 8 then 16 sewn movements. Independent pyembroidery decoding of both native files confirmed every relative target in 25-unit increments.
- Editing is limited to built-in designs. Imported schema 1 files omit generator and sequence settings and remain viewable and exportable. Edits are unsaved and held in memory. No physical display scaling changes, machine sew-out, forced-close recovery or large editable project benchmark tested.

## Step 2.3 verification

- 31 frontend tests and 37 focused Python tests passed (`test_preview.py`, `test_dst.py`, `test_phase01.py`). Checked visible layer and object order, holes, rails, explicit manual positions, Bézier paths, missing geometry, mode changes, coordinate inversion, zoom thresholds, Escape and lost capture. ESLint, Prettier, strict TypeScript, Vite build and Ruff lint and format checks passed. The existing Starlette TestClient warning remains.
- The focused native Tauri/WebView2 run passed 47 checks and confirmed backend shutdown. See `.tools/phase01-step23-c/viewer.json`, `motif-both.png`, `motif-both-1366.png`, `motif-design.png`, `hole-both.png`, `zoom-box.png` and `no-outlines.png` in that directory. The motif kept all 44 paths at command 193. Panning, switching modes and resizing preserved manual alignment and the loaded index.
- At hole command 22 with Travel hidden, all 17 sewn segments matched the reference and the gap stayed open in Both. Windows Save As produced three identical 728-byte DSTs matching the previous full-plan fixture. The initial center check exposed 0.2 CSS pixels of vertical rounding. Keeping fractional dimensions until backing bitmap allocation restored the expected X 10.000 and Y 5.000 mm. The native check also compared the cursor with the inverse SVG transform.
- Viewports used WebView2 emulation on Windows 10. No full desktop suite, physical display scaling change or machine test. Fit conservatively includes curve control points. Outlines beyond the existing coordinate or response limits are unavailable. Performance for very large source path collections remains unmeasured.

## Step 2.2 verification

- Frontend checks passed. Vitest ran 26 tests using jsdom and controlled IPC. Coverage includes keyboard and pointer resizing, interrupted drags, reset, collapse, saved width bounds, narrow overrides, malformed storage and failed writes. TypeScript, ESLint, Prettier and the production Vite build passed.
- The final focused Windows Tauri/WebView2 run passed 43 observations in `.tools/phase01-step22-c/viewer.json`. Inspected `motif-1280.png` at 1280 × 720 and `motif-1366.png` at 1366 × 768 using emulated WebView2 viewports. Also checked 640 × 600 with the inspector closed and reopened and a long bilingual project name.
- At command 193 on the panned, zoomed Zellige star, center-relative line and needle positions, grid spacing, highlight, canvas identity and worker load count survived drag, keyboard resize and collapse/reopen. On the hole example at command 22, the hidden jump remained open after refitting on drag and at 140% zoom. Windows Save As cancellation kept the review open. The saved 728-byte DST matched the full-plan reference. Dashboard return, saved width recovery and clean backend shutdown passed.
- Added narrow-window alignment checks to `tests/phase01.mjs` and exercised the hole case in a focused run (`.tools/phase01-step22-b/`). The 100,000-stitch case exposed a moving Stitches label. Reserved six-digit counter space and confirmed identical label and control positions at commands 1 and 101,000. Keyboard tooltips stayed visible and playback continued during collapse.
- Scope was frontend and targeted native checks. No separate browser run, complete Phase 01 rerun, physical display scaling change, Windows 11 or machine test. Earlier large-plan first-seek variability remains open.

## Step 2.1 verification

**Ready for Step 2.2.** Ran `.\tests\phase01.ps1` in Windows PowerShell before and after the changes. Baseline evidence is in `.tools/phase01-el9z7t7d/` and the final run is in `.tools/phase01-kyac87dn/`. The original Phase 01 report and artifacts remain intact.

- The baseline passed 448 Pytest, 19 Vitest and 3 Rust tests. The final run passed 448, 22 and 3 respectively. Neither run had failures or skips. Static checks, formatting, dependency checks and the production build passed. The existing Starlette warning remains.
- The final 62 native observations include the original 47 checks. Retry, playback, keyboard trim stepping, dialog focus return, Windows save and cancellation, stale preflight, shutdown and relaunch passed. The eight independently decoded files match the baseline byte for byte. See `comparison.json` and the [measurements](DESIGN_SYSTEM.md#verification).
- Compared 1280 × 720 captures and checked the minimum 640 × 600, 1366 × 768 and 1920 × 1080 with WebView2 emulation. Actual Windows scaling was 125%. On the 100,000-stitch case first seek through the second callback measured 129.7 ms before and 131.2 ms after. This remains variable. Hover and light-surface changes reused the replay index and drawing.
- Native scaling at 100% and 150%, assistive technology testing, Windows 11, packaging, physical trimming, anchoring and fabric sew-out remain unverified.

## Step 1.10 verification

**READY FOR PHASE 02** for development. The [review and measurements](PHASE_01_E2E_REPORT.md) cover the actual generation, schema 1 reload, native viewer, Windows save and independently decoded file path. The editor has not started.

- Measured the checkout at 440 Pytest, 19 Vitest and 3 Rust passes. The fresh full run passed 448, 19 and 3 respectively, with zero failures or skips. Dependency, static, formatting and build checks passed. The existing Starlette warning remains.
- Fixed premature rounding in the classic encoder after two failing exact-target tests. The encoder now isolates decimal arithmetic. The profile, project contract and locks are unchanged.
- The new root command `.\tests\phase01.ps1` ran the real desktop twice, verified Retry recovery, playback, a late same-revision response, native cancellation, Unicode saves and three backend exits. Eight files passed raw and pyembroidery 1.5.1 comparisons. Solid and hole files measured 692 and 728 bytes. No sewn segment entered the opening.
- Evidence is in `.tools/phase01-r1taydr8/`. The 100,000-stitch case produced 101,000 commands and 303,512 bytes. Its first seek took 131.9 ms to the second frame callback. Treat this as a measured responsiveness concern. Windows 11, packaging and actual sewing remain unverified.

## Step 1.9 verification

The measured baseline passed 426 Pytest, 17 Vitest and 2 Rust tests (445 total). Final suites passed **462 tests with no failures or skips**. Added pyembroidery 1.5.1 for independent development verification and used the already locked windows-sys 0.61.2 for Save As.

| Check | Observed result on Windows 10 |
| --- | --- |
| Python | 440 passed in 23.15 s. pip check and Ruff lint and formatting passed. One existing Starlette TestClient warning. |
| Frontend | 19 passed. Strict TypeScript, ESLint, Prettier and Vite production build passed. |
| Rust | 3 passed. Locked check, fmt, Clippy with warnings denied and the native database failure, retry and shutdown smoke test passed. Locked destination retained original bytes after a failed replacement. |
| Binary checks | All 118,098 movement and jump bit combinations decoded. Independently reopened the solid rectangle (692 bytes), protected hole (728), three-color star (7,547), mixed techniques with ties and a large plan. All four hole crossings retained their gaps. |
| Native viewer | Verified Save As, cancellation, confirmed replacement in the isolated test directory, separate sheet, strict trim rejection, STOP rejection and ignoring canceled large preparation. Reopening the export had exposed duplicate React sibling keys. Removed the duplicate key and verified a single canvas, cursor 22 and Travel preserved after cancellation. A zoomed, highlighted and filtered k=22 export matched the full hole bytes. |
| Performance | 100,000 source stitches, 101,000 records, 303,512 bytes. Snapshot serialization 142.439 ms, encode and validate 2.329088 s, synchronized local file creation and write 3.316 ms. See [method and limits](DST_EXPORT.md#verification-and-reproducible-files). |

Ignored evidence on this checkout includes .tools/dst-reference-civuip9j/solid.dst, .tools/dst-native-19/hole-k22.dst, .tools/dst-native-19/star.dst, .tools/dst-native-19/star-threads.txt, .tools/export-star.png and .tools/dst-hole.png.

## Step 1.8 verification

The pre-change run passed 413 Pytest, 4 Vitest and 2 Rust tests (419 total). Both Step 1.7 reference traces matched before integration. The final run passed **445 tests with no failures or skips**.

| Check | Observed result on Windows 10 |
| --- | --- |
| Python | 426 passed in 22.61 s. pip check and Ruff lint and format passed. One existing Starlette TestClient deprecation warning. |
| Frontend | 17 passed. ESLint, Prettier, strict TypeScript and the Vite production build passed, including the worker bundle. |
| Rust | Both tests passed including authenticated preview and restart. Cargo fmt, locked check, locked tests and Clippy with warnings denied passed. |
| Reference plans | 60 commands, 200 mm sewn and 9 mm travel for the rectangle. 64 commands, 184 mm sewn and 25 mm travel for the hole. Canvas tests verified all four trim and jump gaps and the start of the next sewn segment. Python and TypeScript agreed at every cursor in three fixtures. |
| Native window | Tauri/WebView2 showed the 2,182-command star and all six hole checkpoints. Inspected 282% zoom, backward seek, events, travel on and off, 640 × 600 and 1280 × 720 viewports and 1.5 DPR emulation. The mixed project paused at STOP 6 and resumed to END 57 at 5,000 commands/s. Invalid JSON and cancellation retained the last valid project. Dashboard return, locked SQLite retry and child shutdown passed. |
| Performance | [Measurements](STITCH_VISUALIZATION.md#measurements) include 101,000 commands, 3.557 s from invoke to indexed result, 22.5 ms first canvas submission and four seeks. |

The first Windows preview stalled loading NumPy after the parent watcher started. Importing native dependencies before the blocking stdin read resolved the stall. Corrected early END error classification, narrow inspector overlap and the cut marker hidden by the needle. Local evidence in the ignored .tools directory includes viewer-star.png, viewer-min.png, viewer-k21.png, viewer-k22-travel.png, viewer-k22-gap.png and viewer-k23-wide.png.

## Step 1.7 verification

The baseline matched Step 1.6 with 377 backend, 4 frontend and 2 Rust tests. Final suites passed **419 tests with no failures or skips**.

| Check | Result |
| --- | --- |
| Python | 413 Pytest tests passed in 20.20 s including 36 sequencing tests. All Running, Satin and Tatami regressions passed. pip check, Ruff lint and format checks passed. One existing Starlette TestClient warning. |
| Coverage | Coverage.py with branch tracking reported 92% for app.engines.stitch_sequence. 535 statements with 30 missed and 228 branches with 29 partial. Coverage reruns count once. |
| References A–C | Rectangle 60 commands and 9 mm travel. Hole 64 commands and 25 mm travel with four protected cuts. A 10 mm gap split into four 2.5 mm jumps and trimmed once at both 8 mm and 10 mm thresholds. |
| References D–F | Verified two same-RGB thread changes in B then A order, explicit STOP, triple backtracking, split satin, ties, empty fills, failure atomicity, project JSON replay and stale detection. Fault injection detected missing cuts, sewn gaps, wrong arrival and double cuts. |
| Integration | Documentation examples reproduced both complete traces. Local links and isolated imports passed. No UI or runtime integration changes. |
| Frontend and Rust | 4 Vitest tests, ESLint, Prettier, TypeScript, Vite production build, Cargo fmt, check, 2 Rust tests and Clippy with warnings denied passed. Native window smoke was not repeated for this backend-only change. |

The [four benchmarks](STITCH_SEQUENCE_ENGINE.md#reproducible-measurements) measured sequencing and verification separately from source generation. The 100,000-stitch fill produced 101,000 commands in 3.434 s median, with 58.24 MiB peak traced Python allocations.

## Step 1.6 verification

The baseline passed 321 backend, 4 frontend and 2 Rust tests. Final suites passed **383 tests with zero failures or skips**. The Windows smoke test ran separately.

| Check | Result |
| --- | --- |
| Python | 377 Pytest tests passed in 24.95 s, including 56 new Tatami tests, 77 running stitch and 64 satin cases. pip check and Ruff lint and format checks passed. One existing Starlette TestClient warning. |
| Coverage | Branch-aware Coverage.py reported 96% for app.engines.tatami_fill. 464 statements with 11 missed, 170 branches with 12 partial. The 56 coverage reruns are counted once. |
| References | All A–M passed. The rectangle gave 10 rows and 50 commands. A central hole produced 14 fragments and 46 commands totaling 184 mm. Vertical fill gave 60 commands. Half stagger gave 55. The +0.2 mm offset gave 212.16 mm². |
| Regression fixes | Corrected spurious extra movements at a strict 4 mm maximum over 400 mm. Tightened oblique candidate bounds and allowed for tangent probes. Added early interval limits to geometry.scanlines.clip. |
| Integration | Verified full line containment, independently calculated lengths and intervals, rigid grid transforms, immutable inputs, schema 1 project and single-fragment plan compatibility, all five documented outputs, local links and import isolation. No new locks, dependencies, schema, version, route or storage changes. |
| Frontend and Rust | 4 Vitest tests, ESLint, Prettier, TypeScript, Vite production build, Cargo fmt, check, 2 Rust tests and Clippy with warnings denied passed. |
| Windows | Native Tauri showed the 1.6 label, backend connected and database disconnected under lock. Retry restored both connections. Native shutdown checks passed. |

All eight [benchmarks](TATAMI_FILL_ENGINE.md#reproducible-measurements) ran. The 100,000-command case took 5.246 s median and 101.78 MiB peak traced Python allocations. This excludes native GEOS memory.

## Step 1.5 verification

The baseline passed 257 backend, 4 frontend and 2 Rust tests. The final suites passed **327 tests with zero failures or skips**. The Windows smoke test ran separately.

| Check | Result |
| --- | --- |
| Python | 321 Pytest tests passed in 37.56 s including 77 running stitch and 64 satin tests. pip check, Ruff lint and format checks passed. One existing Starlette TestClient warning. |
| Coverage | Branch-aware Coverage.py reported 96% for app.engines.satin_stitch alone. 647 statements with 18 missed, 242 branches with 18 partial. The 64 tests rerun for coverage are counted only once. |
| Reference cases | A–O passed. The straight 20 by 4 mm column produced 100 movements totaling 400.499688 mm at 0.4 mm same-side pitch. The ring closed after 708 passes. Splitting the 8 mm column at 3 mm produced 300 commands from 100 passes. Invalid inputs and impractical limits returned no partial fragment. |
| Regression fixes | Covered roundoff at a cyclic rail breakpoint, alternating physical split locations and protection of a guide at a retraction candidate. Quality comparisons allow numerical roundoff while actual movement limits remain strict. |
| Integration | Verified deterministic output, immutable inputs, plan and project serialization, five executable examples and isolation from server and database imports. |
| Frontend and Rust | All 4 Vitest tests, ESLint, Prettier, TypeScript and Vite build passed. Cargo fmt, check, 2 tests and Clippy with warnings denied passed. |
| Windows | Tauri showed Step 1.5 and the disconnected database while locked. Retry restored both connections. Native shutdown checks passed. |

All eight [benchmark cases](SATIN_STITCH_ENGINE.md#reproducible-benchmarks) ran. At 100,000 straight crossings the median was 14.306 s and peak traced Python allocation was 141.15 MiB. Native GEOS allocations are excluded. Concurrent checks affected timing.

## Step 1.4 verification

The pre-change baseline passed 180 backend, 4 frontend and 2 Rust tests. The final three suites passed **263 tests with no failures or skips**. The real Windows smoke test ran separately.

| Check | Result |
| --- | --- |
| Python | 257 Pytest tests passed including 77 running stitch cases. pip check and Ruff lint and format checks passed. One existing Starlette TestClient warning. |
| Coverage | Coverage.py 7.13.4 with branch tracking reported 96% combined coverage of app.engines.running_stitch. 440 statements with 12 missed, 150 branches with 12 partial. This excludes geometry, domain, tests and benchmarks. |
| Reference cases | A–L passed. The 100 mm line produced 40 movements. The 40 by 30 mm rectangle produced 56 movements totaling 140 mm and 168 totaling 420 mm with three traversals. Short, zero-length and excessive requests gave the expected warnings or errors. |
| Quality | Tested entry, exit, reversal, projected seams, stationary and repeated points, exact command order, mandatory corners, minimum preferences, strict limits, deterministic generation and 300 seeded polylines. Independent sampling of an inflected cubic verified the reported bounds at 0.10, 0.05 and 0.01 mm. |
| Integration | Verified immutable sources, draft and finalized plan compatibility, project serialization, exact output of all four documented examples and import isolation. The application version, schema 1 and locked dependencies remain unchanged. |
| Frontend and Rust | 4 Vitest tests, ESLint, Prettier, TypeScript and the Vite build passed. Cargo fmt, check, 2 tests and Clippy with warnings denied passed. |
| Windows | UI Automation observed the Step 1.4 label in Tauri/WebView2, backend online with a locked database, both connections online after Retry, both backend shutdown messages and launcher exit. The dashboard label was the only frontend change. |

Geometry corrections preserve exact axis-aligned distance and projection coordinates, record segment joins by traversal occurrence and optionally reject ambiguous nearest locations. A distance-only scalar calculation avoids creating temporary domain objects during chord verification. Tests cover the reversed edge rounding defect and a curve that revisits a junction.

The [benchmark record](RUNNING_STITCH_ENGINE.md#benchmarks) includes timings and traced peak Python allocations. The 100,000-command case measured 3273.742 ms median and 137.23 MiB peak. The 32-cubic workload generated 557 commands in 2438.315 ms median. System load varied. Keep large requests off the UI thread.

## Step 1.3 verification

The pre-change baseline passed 96 backend, 4 frontend and 2 Rust tests. The final three suites passed 186 tests with zero failures or skips. The native smoke test ran separately.

| Check | Result |
| --- | --- |
| Backend | 180 Pytest tests passed including 84 new geometry cases. Ruff lint and format checks passed across app, tests and benchmarks. pip check passed and installed versions matched requirements.lock. The existing TestClient warning remains. |
| Geometry coverage | Coverage.py 7.13.4 with branch tracking reported 97% combined coverage of app.geometry. Of 907 statements, 15 were missed. Of 296 branches, 21 were partial. This excludes the domain, tests and benchmarks. |
| Reference geometry | All nine fixtures passed, including two independent satin rails. Checked deviation at 0.10, 0.05 and 0.01 mm, analytic areas and lengths, transforms, arc-length queries, overlaps, invalid topology, disconnected regions, offset splits and collapse. |
| Scanlines | Independent interval checks at 14 angles passed. The centered hole produced intervals [0, 30] and [70, 100] mm at y = 50 mm. Added regressions for tangent roundoff and a nearly parallel slanted boundary. |
| Integration | Domain round trips, immutability, isolated import, documented example and local document links passed. Vitest passed 4 tests. ESLint, Prettier, TypeScript and Vite production build passed. |
| Desktop | Cargo fmt, check, 2 tests and Clippy with warnings denied passed. Windows 10 Tauri/WebView2 showed the 1.3 label. A locked database reported disconnected with backend connected. Retry recovered both, then both backend shutdown messages and launcher exit were observed. |

The first desktop smoke run timed out closing a window. The test had cached a transient startup handle. After closing the visible window, the old test process required forced cleanup. The test now targets the titled window by process ID through UI Automation. The fresh run passed without intervention.

The [benchmark table](GEOMETRY_ENGINE.md#reproducible-measurements) records five measured runs per workload after warm-up. Median index construction took 60.403 ms for 10,000 vertices and 539.041 ms for 100,000. Indexing 32 inflected cubics took 745.489 ms. Measuring a region with 100 holes took 46.992 ms and clipping it at 31° took 2118.678 ms. Reuse indexes and keep expensive clipping off the UI thread in future integrations.

## Step 1.2 verification

The pre-change baseline passed 4 Python, 4 frontend and 2 Rust tests. Sandboxed runs initially blocked Vite directory access and child startup. A concurrent retry also encountered a Windows executable lock. The unchanged baseline passed outside that sandbox after the lock cleared. No foundation code fix was needed.

| Check | Result |
| --- | --- |
| Backend | 96 passed, 0 failed. Includes the 4 foundation tests and 92 independent domain tests. pip check and Ruff lint and format checks passed. One existing Starlette TestClient deprecation warning. |
| Domain coverage | Coverage.py 7.13.4 from the existing user tools ran under the project interpreter. 445 of 445 statements and 98 of 98 branches covered in the eight domain modules. Excludes framework internals, application infrastructure and tests. |
| JSON and isolation | Empty and populated round trips passed, including Unicode, mixed Bézier segments, holes, all six parameter variants, all commands and binary64 precision. The documented example passed the codec check in an interpreter without FastAPI, Uvicorn or SQLite loaded. Local document links verified. |
| Frontend | 4 Vitest tests passed, 0 failed. ESLint, Prettier, TypeScript and Vite production build passed. |
| Desktop | 2 Rust tests passed, 0 failed. Cargo fmt, check and Clippy passed. Windows 10 desktop smoke test verified the 1.2 label, a locked database with backend online, recovery via Retry and shutdown of both Python processes. |

Regression tests guard three findings during development. Ordered collections reject sets, nested unchecked copies are revalidated before serialization, and input timestamps with more than six fractional digits fail instead of losing precision.

## Step 1.1 verification history

| Check | Result |
| --- | --- |
| Backend | Ruff format and lint, pip check and 4 Pytest tests passed. Includes actual loopback health, version alignment, SQLite loss and initialization failure, denied access, two simultaneous servers and clean EOF shutdown. |
| Frontend | ESLint, strict TypeScript and Vite production build passed. All 4 Vitest/Testing Library tests passed with controlled IPC responses. |
| Launcher | An occupied 127.0.0.1:1420 returned an explicit error while the existing listener remained active. |
| Rust | cargo fmt --check, cargo check --locked, 2 Rust tests and Clippy with warnings denied passed. Real Python restart and missing-interpreter handling exercised. |
| Windows | The Windows 10 Tauri/WebView2 app ran. UI Automation verified both Connected badges and Retry updated the timestamp. A second run with a locked test database showed backend online and database disconnected, then recovered after unlocking and retrying. Both child shutdown messages and launcher exit were observed. |

## Known issues and unverified work

- npm 10 failed during initial peer resolution. npm 11 via npm exec succeeded. npm reported zero vulnerabilities at install time and warned about ESLint 9 end of support.
- Starlette warned about its HTTPX TestClient adapter. The locked combination passed. Review the adapter and lint stack before updating dependencies.
- The first live-process Pytest run timed out under load. The unchanged test passed on rerun. Initial Windows dependency extraction and Rust compilation can be slow.
- Standard MSVC, Windows 11, a fresh-machine installation and a disconnected cold-cache install have not been verified. Building dependencies for the first time requires downloads. Native packaging is deferred.
- No outstanding Step 1.1 defects observed in the tested environment. The dashboard is a point-in-time probe. Press Retry to refresh.
- Schema 1 validates structure. The separate geometry engine checks polygon topology on linearized boundaries. Features near the approximation tolerance require care. Details below schema resolution can raise AccuracyError. GEOS internal allocation and cross-version bit identity are not guaranteed. Review bundled licenses before packaging.
- Running stitch output has only been verified computationally. Closed seam projection uses the measured boundary. The minimum-length adjustment is local and may leave warnings. Hard binary64 limits can require an extra interval. Generation options remain outside legacy schema 1 JSON. Physical machine behavior, thread use and fabric quality are unverified.
- Satin generation has computational verification only. Correspondence and containment use linearized rails. Ambiguous alignment, folds and unsafe turns require revised guides or separate columns. Retraction and adaptive density can leave quality warnings. Machine sew-outs and fabric coverage have not been verified.
- Tatami fill is computationally verified on linearized geometry. Strict movement limits may override local grid positions. Independent fragments require external positioning. Sampling metrics do not establish thread coverage. Fabric and machine behavior remain unverified.
- Sequence replay requires the original generation results and policy. Explicit geometry bindings are caller assertions. Preserve options and provenance outside schema 1 for exact audits. An uncut jump may carry a thread float. Anchors and trim policies have not been verified on fabric.
- Physical hoop containment and whole-project performance are unverified. No underlay generation, simulation or project migrations exist. Export checks a supplied usable polygon at original placement. Real machine clearances, jump-to-trim settings, palette assignment, anchoring and fabric sew-out remain operator checks.

## Next planned work

Stop after Step 2.15. Phase 03 image processing awaits separate authorization.
