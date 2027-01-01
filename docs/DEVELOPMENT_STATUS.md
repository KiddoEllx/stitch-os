# Development status | 2027-01-01

**Phase 03 — Image Processing**

**Step 3.9 — Non-destructive thin color cleanup**, followed by **Satin underlay** and **Tatami underlay**, brought forward from Phase 06

**Application version 0.1.0**

Checks for Satin underlay and every earlier step are in the [verification log](history/VERIFICATION_LOG.md).

## Scope implemented

- The underlay sew-out script now reports what to check at the machine for each DST, such as hoop fit and trim settings. Before, it wrote an empty warning list and dropped these. See [verification](#sew-out-operator-checks).

- A correction after Tatami underlay warns when Fill rows miss a part of the area, such as a narrow arm between two rows. No stitches, files, formats or frontend code change. See [verification](#fill-underlay-coverage-warning) and decision 053.

- After Satin underlay, [Tatami underlay](TATAMI_FILL_ENGINE.md#underlay) was brought forward from Phase 06. Edge run and a sparse Fill at 90° sew before the top rows, and [Properties](STITCH_VISUALIZATION.md#tatami-underlay) offers None, Edge run, Fill and Edge run + Fill with editable length, row spacing and inset per layer. None stays the default and existing objects are unchanged. Decision 052 covers the separate runs. No schema field, dependency, profile, encoder or database changes. See [verification](#tatami-underlay-verification). **Nothing has been tested on fabric.**

- A recovered copy is no longer overwritten by autosave before the first edit, so its original stitches and the warning about them survive another restart. See [verification](#recovery-copies-kept-until-an-edit) and decision 050.

- Files whose saved stitches differ from the current engine now open with regenerated stitches and a warning instead of being refused. Damaged files are still refused. See [verification](#opening-files-with-changed-stitches) and decision 050.

- A correction after Satin underlay stops Edge run from sewing stitches too short for DST, and lets the anchor holding a closed Running seam be moved. See [verification](#short-underlay-stitch-and-seam-correction) and decision 049.

- After Step 3.9, [Satin underlay](SATIN_STITCH_ENGINE.md#underlay) was brought forward from Phase 06. Center run, Edge run and Zigzag sew before the top stitches of the same object, and [Properties](STITCH_VISUALIZATION.md#satin-underlay) offers five choices with editable length, spacing and inset per layer. None stays the default and existing objects are unchanged. Decision 048 covers the separate pass, its role in the plan and the optional `inset_mm` field. No dependency, profile, encoder or database changes. **Nothing has been tested on fabric.** The dashboard label still names Step 3.9.

- Step 3.9 adds [Minimum color width](STITCH_VISUALIZATION.md#minimum-color-width) to Edit Image → Color Quantization. It is Off by default and accepts 3, 5 or 7 source pixels. Thin color areas take the nearest surviving color on the full-resolution labels, before separation and preview reduction. The panel shows changed and left pixel counts and warns that thin artwork lines can disappear. Decision 047 covers the rule and [version 9](STITCH_VISUALIZATION.md#file-format). Projects through version 8 load with it Off, and files without it keep their exact bytes. No vectorization, embroidery objects or dependencies were added.

- A correction after Step 3.8 adds [Lock stitches](STITCH_VISUALIZATION.md#lock-stitches). New blank designs use profile `workspace-v2` with a tie-in and tie-off at each thread start and end. Built-in examples and existing files stay on `workspace-v1` without ties. One whole-design switch changes the profile as an undoable edit. Decision 046 covers the frozen profiles. The DST encoder, stitch generators, dependencies and database are unchanged. This is not roadmap Step 3.9.

- Step 3.8 adds [Color Separation](STITCH_VISUALIZATION.md#color-separation) to Edit Image in Design outlines and Both. Each quantized color has a source count, coverage percentage, visibility control and temporary Solo preview. Apply saves only the visibility choices. Decision 044 covers disjoint full-resolution assignments, palette changes and [version 8](STITCH_VISUALIZATION.md#file-format). Projects through version 7 load with every color visible.

- Step 3.7 adds [Color Quantization](STITCH_VISUALIZATION.md#color-quantization) to Edit Image in Design outlines and Both. It defaults Off with a starting maximum of eight colors. Synchronized controls accept 2–32 whole colors. The editor shows the used count, ordered swatches and transparency. Reset leaves upstream edits intact. Decision 043 covers weighted median cut and reuse of the masked crop. [Version 7](STITCH_VISUALIZATION.md#file-format) stores one extra byte beyond version 6 when enabled. Projects through version 6 open with quantization Off.

- Step 3.6 adds [Background Removal](STITCH_VISUALIZATION.md#background-removal) to Edit Image in Design outlines and Both. Pick a pixel to start Connected at tolerance zero. All Matching can erase enclosed details. The checkerboard, swatch and removed count preview the result. Reset clears removal independently. Decision 042 covers the processed crop cache and [version 6 framing](STITCH_VISUALIZATION.md#file-format). Projects through version 5 load with removal Off. Session only remains the default.

- Step 3.5 adds [Noise Reduction](STITCH_VISUALIZATION.md#noise-reduction) to Edit Image → Enhance in Design outlines and Both. The default is Off. Edge-preserving and Median share a whole-percent Strength control, independent bypass and reset. Show Original bypasses all pixel changes. Decision 041 covers the source-pixel filters and [version 5 framing](STITCH_VISUALIZATION.md#file-format).

- Step 3.4 adds [Enhance](STITCH_VISUALIZATION.md#enhance-a-reference) to Edit Image. Synchronized sliders and numbers control brightness, contrast, saturation, gamma and sharpness. Per-control resets and Reset Enhancements affect only color processing. Show Original temporarily bypasses enhancement. Decision 040 covers full-resolution processing and [version 4 framing](STITCH_VISUALIZATION.md#file-format). No denoising, background removal, vectorization or automatic digitizing.

- Step 3.3 adds [Edit Image](STITCH_VISUALIZATION.md#edit-image) in Design outlines and Both. A draft holds the oriented source crop, physical placement, aspect lock, rotation and reflections. Apply commits one reference change. Reset Crop reveals the original at the current scale. Reset Transform restores placement for the visible crop. Decision 039 covers mapping and [version 3 framing](STITCH_VISUALIZATION.md#file-format). Embedding retains cropped-out content and original metadata.

- Step 3.2 adds [optional embedded references](STITCH_VISUALIZATION.md#portable-reference-images). **Session only** remains the default. **Embed in project** includes the unchanged original, even when hidden, with a warning about metadata and GPS. Decision 038 records the [version 2 container](STITCH_VISUALIZATION.md#file-format), checksum and asset ownership. Image-free saves retain version 1 JSON. Legacy schema 1 remains read-only.

- Step 3.1 adds a [session-only raster reference](STITCH_VISUALIZATION.md#raster-reference) for blank and editable designs. The scoped native picker reads a still PNG or JPEG locally. A Rust blocking task validates content, applies EXIF orientation and produces a bounded preview. The Inspector controls center, width, opacity, visibility, reset and removal. Fit and the existing Pen share the millimeter camera. Decision 037 covers the decoder and lifetime. No image data enters history, project or recovery snapshots, DST or thread sheets. The project limit stays at 16 MiB.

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
| frontend/src-tauri | Tauri 2.13.1, tauri-build 2.8.1, Serde 1.0.230, serde_json 1.0.157, ureq 3.6.1, image 0.25.10 (PNG, JPEG), crc32fast 1.5.6. See Cargo.lock. |

## Automated tests on GitHub

- [The Tests workflow](../.github/workflows/tests.yml) replaces the Pages deployment. It passed 495 Python, 140 frontend and 27 Rust tests on Windows, plus Ruff, ESLint, Prettier, TypeScript, the Vite build, cargo fmt and Clippy. Native desktop scripts are not part of it. See decision 045. Turning Pages off in the repository settings is still pending.

## Sew-out operator checks

Run on 2027-01-01 on Linux with Python 3.13, not on Windows.

- `columns.json`, `fills.json` and the console now list the warnings of the DST encoder as `operator_checks`, the same ones the export dialog shows. The default samples have 5 for Satin and 6 for the fills, including up to 4 consecutive jumps that may trigger an unintended cut. `warnings` still covers generation only and stays empty for both.
- The DST files, thread sheets and projects are byte-identical before and after. No application code changed.
- All 681 Python tests and Ruff passed. The three script tests fail without the change. Frontend and Rust suites were not rerun.
- **Still open:** the checks themselves. The samples have no hoop, so their fit is unverified. Nothing was sewn.

## Fill underlay coverage warning

Run on 2027-01-01 on Linux with Python 3.13, not on Windows.

- A 20 × 10 mm body with an arm 2, 2.5 or 3 mm wide got no Fill underlay in the arm and no warning. It now gets UNDERLAY_PARTIAL. Edge run + Fill in either order, or 1 mm rows on the 2 mm arm, gives no warning.
- **Stitches are unchanged.** 150 random blobs and arms with None and four layer orders gave 750 identical plans and DST files before and after.
- An independent grid search for the distance inside the area agreed on all 479 random combs and blobs, 14 of them too close to the limit to judge. Of 1,500 ordinary rectangles, thin rectangles, ellipses, blobs and triangles with Fill, two thin rectangles were reported.
- GEOS 3.13 can return an invalid buffer for several touching paths at once, which caused a false warning. Each path is now buffered separately, and a test covers it.
- All 680 Python tests and Ruff passed. The new tests fail when the gap rule, the separate buffers or the other layers are left out. Frontend and Rust code is unchanged, and those suites were not rerun.
- **Limitations:** the check adds 5–55% to generation with Fill underlay, most with many holes or islands. See the [timings](TATAMI_FILL_ENGINE.md#cost-of-underlay). Short arms ending within one row spacing of a row are not reported. Satin is unchanged, including underlay turns under 0.15 mm that can block DST export.
- **Not checked:** the Windows desktop app, a real machine and fabric.

## Tatami underlay verification

Run on 2027-01-01 on Linux with Python 3.11.18, not on Windows, on branch `feat/tatami-underlay`.

- **Nothing changed with None.** The previous and the new code generated 150 random Satin columns with every underlay choice, 150 random fills with None and the three built-in examples. All 603 hashes of plan and DST matched, with and without ties. The solid and hole reference files stay at 692 and 728 bytes.
- [Engine tests](../backend/tests/tatami_fill/test_underlay.py) cover a solid rectangle, a hole, two regions, 45° and very small shapes: containment, order, stitch limits and repeatability. [Workspace tests](../backend/tests/test_fill_underlay.py) cover save and reopen, undo, recovery sources, DST against pyembroidery, each value, invalid values, ties, compensation and damaged plans.
- **The hole example gains no trims.** It has 4 with every choice. Jumps rise from 13 to 16 with Edge run or Fill and to 18 with both. One of them leads from the unchanged start to the underlay. Other settings can add trims: 2 mm rows with both layers need 6.
- **Limits:** a fill with 192 slots has 142,388 commands without underlay. With Edge run it exceeds 150,000 and is refused with the existing message. A 99,750-stitch fill is refused when its underlay passes the 100,000 generator limit. The last plan stays in both cases.
- **Speed:** no slowdown with None. See the [timings](TATAMI_FILL_ENGINE.md#cost-of-underlay), which also give the cost with underlay on.
- The real interface ran in Chromium with a simulated desktop bridge and the real backend: choose Edge run + Fill, refuse 0, change the spacing, Undo, Redo, recover the autosaved copy, save, reopen and export. The saved DST matched a fresh export. Screenshots and files are in `.tools/underlay-ui/` of that Linux session, not on the Windows development machine.
- The sew-out script wrote 603 Satin and 1,326 fill stitches without warnings, and pyembroidery read the same numbers.
- All 676 Python tests passed, with pip check and Ruff. All 167 frontend tests passed, with ESLint, Prettier, TypeScript and the Vite build.
- Rust code is unchanged. cargo fmt, check and Clippy passed locally for the `x86_64-pc-windows-gnu` target. `cargo test` was not run locally. It passed on Windows in the Tests workflow for `81ffa51`.
- **Not run:** `.\tests\phase02.ps1 -NativeOnly`, because the Windows computer could not be reached from that session. Its underlay part uses a Satin column, so it covers the shared code but not the Tatami choices. Save dialogs, recovery files and export have therefore not been checked in the real desktop app with Tatami underlay.
- **Not checked:** fabric, a real machine and whether the starting values are suitable.
- **Limitations:** a file written outside the app with Center run or Zigzag on a fill, or with underlay stitches longer than 4 mm, is refused when opened. Earlier builds ignored those settings. The app never offered them. Thousands of holes, or of gaps in one row, make underlay slow, although generating the top rows of the same shape takes longer.
- **Corrections after review:** the plan now starts at the first top stitch, as without underlay. Before, underlay moved the DST grid, and a fill with a very sharp tip could stop or start being exportable. In 1,199 random fills the outcome was the same with and without underlay. A connector too short to sew no longer drops the whole Fill layer, rows too short to sew no longer use the stitch limit, and a geometry failure in underlay skips that layer instead of failing the fill.

## Recovery copies kept until an edit

Run on 2027-01-01 on Linux, not on Windows.

- A viewer test opens a recovery copy with changed stitches and waits longer than the autosave delay. Before the correction the copy was written without an edit. Now nothing is written until an edit, which is then autosaved. The warning says that the copy stays unchanged until you edit or save.
- Queue tests cover an edit undone before its autosave, Undo after and during the first autosave, Undo after that autosave failed, and Undo after a save removed the copy.
- All 161 frontend tests, TypeScript, ESLint and Prettier passed. Python and Rust code is unchanged, and those suites were not rerun locally.
- **Not checked:** the Windows desktop app and the desktop scripts.

## Opening files with changed stitches

Run on 2027-01-01 on Linux, not on Windows.

- The 243 files saved by the code before the Edge run correction were opened again. The 219 unchanged ones show no warning and save to identical bytes. The 24 that were refused now open with a warning, export to DST, and reopen without a warning after saving.
- New tests cover the warning, saving and export after it, and refusal of damaged plans. The Python and Rust limits and file format are unchanged.
- The real interface was opened in Chromium with a simulated desktop bridge and a response from the real backend. The warning fits at 1280 × 800 and 850 × 640, and opening wrote nothing.
- **Not checked:** the Windows desktop app itself, and recovery copies with changed stitches beyond the shared code path.

## Short underlay stitch and seam correction

Run on 2027-01-01 on Linux with Python 3.13, not on Windows.

- Random curved and bent columns with Edge run or Center run, old and new code on the same input: 148 of 886 could not be exported before and none afterwards. Three layers that sewed before are now skipped with a warning.
- 243 files were saved by the previous code and opened by the new code: 240 random Satin columns covering None and each underlay choice except Custom layers, and the three built-in examples. All 219 that could be exported before reopened and saved to identical bytes. The other 24 could not be exported and were refused when opened.
- All 595 Python tests and Ruff passed. Twelve of the new test cases fail on the previous code.
- **Limitations:** files holding an Edge run or Center run stitch under 0.15 mm were refused by this correction. They now open with a [warning](#opening-files-with-changed-stitches). Not checked: Windows desktop scripts, frontend and Rust suites locally, and fabric.

## Repository maintenance

- Added [Claude Code review workflows](CLAUDE_CODE.md) for embroidery, workspace compatibility, reference images and the Windows desktop. Four read-only project agents back four review commands. A fifth skill selects existing local checks. Claude Code 2.1.358 passed strict component validation. Agent responses and a live Claude session were not tested. No app code, dependencies, formats or roadmap steps changed. Pending checks include the Windows editor and physical Satin and Tatami sew-outs.

- On 2027-01-01 the repository was reorganized without changing application behavior. Two identical DST exports and a broken agent skill were deleted. Saved-project fixtures moved to `backend/tests/fixtures`. Older verification records moved to the [log](history/VERIFICATION_LOG.md), test instructions to [TESTING.md](TESTING.md), and the lasting rules from `STATE.md` to [INVARIANTS.md](INVARIANTS.md). The README was rewritten, and an MIT license and GitHub templates were added. See decision 051. All 597 Python tests, Ruff, 156 frontend tests, ESLint, Prettier and the build passed on Linux. The Rust checks were not run locally. The Python, frontend and Rust jobs of the Tests workflow passed on Windows for `3dd3f9c`. The desktop scripts in `tests/` were not run. They were not changed, but `phase01.ps1` copies a moved fixture.
- Generated `graphify-out/` files are no longer tracked and are ignored. The unused Graphify merge attribute was removed. No application code, workflow, script or test references the directory. Local checkout paths in the README and docs were replaced with generic ones. No application behavior changed, so the test suites were not run. Earlier commits still contain the removed files.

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
- Physical hoop containment and whole-project performance are unverified. Satin and Tatami underlay are verified computationally only. No simulation or project migrations exist. Export checks a supplied usable polygon at original placement. Real machine clearances, jump-to-trim settings, palette assignment, anchoring and fabric sew-out remain operator checks.

## Next planned work

Stop after Tatami underlay. Run `phase02.ps1 -NativeOnly` on Windows and try a Tatami underlay there before relying on it in the desktop app. A sew-out of the [columns](SATIN_STITCH_ENGINE.md#underlay) and [fills](TATAMI_FILL_ENGINE.md#underlay) is needed before the starting values can be trusted. Further work awaits separate authorization.
