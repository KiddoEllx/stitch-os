# Development status | 2026-12-28

**Phase 02 — Professional UI/UX and Editor**  
**Step 2.1 — Desktop design system · complete**  
**Application version 0.1.0**

## Scope implemented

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
- Running stitch output has only been verified computationally. Closed seam projection uses the measured boundary. The minimum-length adjustment is local and may leave warnings. Hard binary64 limits can require an extra interval. Generation options remain outside project JSON. Physical machine behavior, thread use and fabric quality are unverified.
- Satin generation has computational verification only. Correspondence and containment use linearized rails. Ambiguous alignment, folds and unsafe turns require revised guides or separate columns. Retraction and adaptive density can leave quality warnings. Preserve transient options separately for regeneration. Machine sew-outs and fabric coverage have not been verified.
- Tatami fill is computationally verified on linearized geometry. Strict movement limits may override local grid positions. Independent fragments require external positioning. Sampling metrics do not establish thread coverage. Fabric and machine behavior remain unverified.
- Sequence replay requires the original generation results and policy. Explicit geometry bindings are caller assertions. Preserve options and provenance outside schema 1 for exact audits. An uncut jump may carry a thread float. Anchors and trim policies have not been verified on fabric.
- Physical hoop containment, branch-aware history and whole-project performance are unverified. No underlay generation, simulation, persistence service or migrations exist. Export checks a supplied usable polygon at original placement. Real machine clearances, jump-to-trim settings, palette assignment, anchoring and fabric sew-out remain operator checks.

## Next planned work

Step 2.1 is complete. Step 2.2 awaits separate authorization. No editor workspace, docking or drawing tools have been implemented. Schema 1 imports cannot recover absent source settings or ranges.
