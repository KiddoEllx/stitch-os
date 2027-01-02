# Development status | 2027-01-02

**Phase 04 — Smart Vectorization**

**Step 4.1 — Trace one color into an outline preview**, complete. Its Windows desktop check passed. The correction for soft edges passed it too. **A correction for tiny holes is complete in software and has not been run on Windows.**

Phase 03 is complete, see the [review](PHASE_03_E2E_REPORT.md). Satin and Tatami underlay were brought forward from Phase 06.

**Application version 0.1.0**

Checks for every earlier step are in the [verification log](history/VERIFICATION_LOG.md).

## Scope implemented

- A second correction to Step 4.1 fills see-through holes below 0.1 mm² in [traces](STITCH_VISUALIZATION.md#trace-color), so that stray pixels do not become holes of later objects. A smallest area of 0 keeps the trace exact. Colors, appearance, saved projects, plans and DST did not change. See [verification](#step-41-correction-for-tiny-holes) and decision 058.

- A correction to Step 4.1 leaves pixels below half opacity out of [traces](STITCH_VISUALIZATION.md#trace-color). Logos with soft edges on a transparent background no longer come out too large. Colors, appearance, saved projects, plans and DST did not change. See [verification](#step-41-correction-for-soft-edges) and decision 057.

- Step 4.1 adds [Trace color](STITCH_VISUALIZATION.md#trace-color) to Edit Image → Color Separation. It outlines one color over the image, with holes, in design millimeters. Smallest area and Simplification are the only settings. Images with the earlier color rule are refused with an explanation. The preview creates no objects, stitches, threads, Undo entries or saved data. `reference.ps1` gained `-Trace`. No dependency, file format, plan, DST or database changes. See [verification](#step-41-verification) and decision 056.

- A correction to Step 3.7 [keeps clearly different colors apart](STITCH_VISUALIZATION.md#color-quantization) when colors are limited, which fixes defect P3-1. New limits are saved in [version 10](STITCH_VISUALIZATION.md#file-format). Projects in versions 7 to 9 keep their earlier rule, look and bytes until the user changes the limit or presses **Keep different colors apart**. No dependency, stitch, plan, DST or database changes. See [verification](history/VERIFICATION_LOG.md#color-rule-verification) and decision 055.

- The [Phase 03 review](PHASE_03_E2E_REPORT.md) tested Steps 3.1 to 3.9 together on Windows. Everything worked except one defect: [limiting colors can give different shapes the same color](PHASE_03_E2E_REPORT.md#p3-1-color-quantization-merges-distinct-colors). The review recorded it without fixing it. `reference.ps1` gained `-Combined` and `-Versions`. No application code, format or dependency changed. See [verification](history/VERIFICATION_LOG.md#phase-03-review-verification) and decision 054.

- A correction after Tatami underlay warns when Fill rows miss a part of the area, such as a narrow arm between two rows. No stitches, files, formats or frontend code change. See [verification](history/VERIFICATION_LOG.md#fill-underlay-coverage-warning) and decision 053.

- After Satin underlay, [Tatami underlay](TATAMI_FILL_ENGINE.md#underlay) was brought forward from Phase 06. Edge run and a sparse Fill at 90° sew before the top rows, and [Properties](STITCH_VISUALIZATION.md#tatami-underlay) offers None, Edge run, Fill and Edge run + Fill with editable length, row spacing and inset per layer. None stays the default and existing objects are unchanged. Decision 052 covers the separate runs. No schema field, dependency, profile, encoder or database changes. See [verification](history/VERIFICATION_LOG.md#tatami-underlay-verification). **Nothing has been tested on fabric.**

- A recovered copy is no longer overwritten by autosave before the first edit, so its original stitches and the warning about them survive another restart. See [verification](history/VERIFICATION_LOG.md#recovery-copies-kept-until-an-edit) and decision 050.

- Files whose saved stitches differ from the current engine now open with regenerated stitches and a warning instead of being refused. Damaged files are still refused. See [verification](history/VERIFICATION_LOG.md#opening-files-with-changed-stitches) and decision 050.

- A correction after Satin underlay stops Edge run from sewing stitches too short for DST, and lets the anchor holding a closed Running seam be moved. See [verification](history/VERIFICATION_LOG.md#short-underlay-stitch-and-seam-correction) and decision 049.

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

## Step 4.1 correction for tiny holes

Checked on 2027-01-02 in a Linux container, with the same replacement for the Tauri window as [below](#step-41-verification). **The extended `.\tests\reference.ps1 -Trace` has not been run on Windows.**

| Check | Result |
| --- | --- |
| Letters and digits of four fonts at four sizes, 600 px at 100 mm | All six false holes filled. No real opening lost, the smallest had 0.28 mm² |
| Last pixel of a narrowing gap | Filled. With a smallest area of 0 it stays and the trace is exact |
| Holes that must stay | Another solid color or an island inside, the edge of the crop, 0.1 mm² or more |
| Slanted gap of one pixel between two areas | Stays open, the areas do not join |
| Desktop scenario | All 19 recorded checks passed |
| 8,388,608 pixels | Each trace 0.17 to 0.19 s from click to outline. The worst synthetic image took 0.75 s and up to 112 MiB more memory in Rust |

One image review read the full code diff and found no defect in the product. It found two weak tests, which are fixed. The timing at the pixel limit now reaches the new code.

Final checks: 680 Python, 187 frontend and 56 Rust tests passed. Ruff, ESLint, Prettier, TypeScript, the Vite build, cargo fmt, cargo check and Clippy passed.

Not checked: Windows, the real logo below with this correction, and whether such holes really close in sewing.

## Step 4.1 correction for soft edges

**On Windows**, the operator ran the extended `.\tests\reference.ps1 -Trace` on this correction. Both stages passed with clean shutdowns. This covers soft edges drawn by GDI+ in the real app.

**In a Linux container**, the numbers below were measured on 2027-01-02, with the same replacement for the Tauri window as [below](#step-41-verification).

| Check | Result |
| --- | --- |
| Look-alike wordmark, 600 px at 100 mm, transparent, simplification 0.15 mm | Area 0.6% too large, before 20%. Same 15 areas and 4 holes in the main color |
| Ring of 60 and 44 px with soft edges, both settings at 0 | 1,310 pixels, true size 1,307. With the bar beside it, all visible pixels are 7% above the true size |
| Cutoff | Alpha 128 is kept, 127 is left out, and left-out pixels join no areas |
| Color that is faint everywhere | Refused with an explanation |
| Opaque images | The logo, the scan, `large.jpg` and random planes keep their exact pixel counts |
| Desktop scenario | All 18 recorded checks passed |
| 8,388,608 pixels | Each trace 0.11 to 0.13 s from click to outline. No earlier step repeated |

One image review read the full diff and found no defect in the product. It found one test that the earlier behavior would also have passed, which now checks the exact result.

Final checks: 680 Python, 187 frontend and 54 Rust tests passed. Ruff, ESLint, Prettier, TypeScript, the Vite build, cargo fmt, cargo check and Clippy passed.

Not checked: the first real logo with this correction, and lines near one pixel in real artwork.

## Step 4.1 verification

**On Windows**, the operator ran `.\tests\reference.ps1 -Trace` on `main` after the merge. Both stages, `reference` and `trace`, passed with clean shutdowns, and the DST movements of the plain design were as expected. This covers the real window, WebView2, IPC and the GDI+ images. The script does not judge speed. Its timings are in the evidence folder on that computer and were not read for this record.

**In a Linux container**, before the merge, the numbers below were measured. The desktop scenario `tests/trace.mjs` ran there with the real interface in headless Chromium and the real Rust image commands, behind a temporary replacement for the Tauri window and its IPC. The images of `reference.ps1` were redrawn with Pillow. All 17 recorded checks passed.

| Check | Result |
| --- | --- |
| 10 × 10 square with a 4 × 4 hole | 84 pixels, one area, one hole |
| Pixels that touch at a corner | Two areas |
| Traced area with both settings at 0 | Equals the pixel count for 300 random planes, and for every color of the redrawn `large.jpg` at limits of 4, 8 and 32 |
| Known corners in mm | Crop, 90°, 30°, either flip and both flips: within 1e-13 mm. The outline lies within 1e-5 mm of the drawn image |
| Flat logo, limit 4 | Navy and orange: one area each. **Turquoise: one large area and three slivers of 199, 79 and 79 pixels** from the blended edge of the navy bar. The default 1 mm² leaves one sliver. A minimum color width of 3 leaves one area for each color |
| Noisy scan of `-Combined`, its crop, Median 100%, width 5, limit 4 | One area each for turquoise, navy and orange, nothing extra |
| Simplification | 1,500 random shapes at five tolerances: within the tolerance, no crossings, holes inside. GEOS separately found no invalid or overlapping polygon in 4,801 areas with 1,102 holes |
| Empty, full and noisy planes | End with a result or a message that names the setting to change |
| Earlier color rule | Explained and not traced. Nothing switched, project bytes unchanged |
| Preview only | No unsaved mark, Undo entry or saved byte after tracing |
| 8,388,608 pixels | First preview 3.3 s. Each trace 0.12 to 0.17 s from click to outline. Longest frame 59 ms. Peak memory rose from 131 to 132 MiB. No trace repeated noise reduction, removal or quantization |

One image review read the full diff and found no wrong geometry or data loss. Its three findings are fixed:

- The work limit did not count the crossing and side tests. Many holes beside a long edge could hold up later previews. All of them now count, and hopeless traces are refused first.
- A late answer could appear after changing a setting and changing it back, or after closing and reopening the editor. Any change now discards it.
- The test for cached image steps could pass after a rebuild. It now plants values that a rebuild would replace.

Final checks: 680 Python, 187 frontend and 52 Rust tests passed, with 3 Rust timings run separately on request. Ruff, ESLint, Prettier, TypeScript, the Vite build, cargo fmt, cargo check and Clippy passed.

Not checked: speed on Windows, a release build, real photographs and scans, and the two starting values on real designs. Nothing was sewn.

## Repository maintenance

- On 2027-01-01 the [roadmap](DEVELOPMENT_ROADMAP.md#execution-order) gained an execution order, gates, a working method and proposed steps for Phases 04 to 06. The [vision](PROJECT_VISION.md#destination) gained the full destination and a test library. The owner asked for the machine test to wait for Phase 05. Its place at the start of that phase, the early installer and PES, and the late AI phase are recommendations. Phase numbers are unchanged, and no proposed step is authorized. Documentation only, so no test suite was run.

- Added [Claude Code review workflows](CLAUDE_CODE.md) for embroidery, workspace compatibility, reference images and the Windows desktop. Four read-only project agents back four review commands. A fifth skill selects existing local checks. Claude Code 2.1.358 passed strict component validation. Agent responses and a live Claude session were not tested. No app code, dependencies, formats or roadmap steps changed. Pending checks include the Windows editor and physical Satin and Tatami sew-outs.

- On 2027-01-01 the repository was reorganized without changing application behavior. Two identical DST exports and a broken agent skill were deleted. Saved-project fixtures moved to `backend/tests/fixtures`. Older verification records moved to the [log](history/VERIFICATION_LOG.md), test instructions to [TESTING.md](TESTING.md), and the lasting rules from `STATE.md` to [INVARIANTS.md](INVARIANTS.md). The README was rewritten, and an MIT license and GitHub templates were added. See decision 051. All 597 Python tests, Ruff, 156 frontend tests, ESLint, Prettier and the build passed on Linux. The Rust checks were not run locally. The Python, frontend and Rust jobs of the Tests workflow passed on Windows for `3dd3f9c`. The desktop scripts in `tests/` were not run. They were not changed, but `phase01.ps1` copies a moved fixture.
- Generated `graphify-out/` files are no longer tracked and are ignored. The unused Graphify merge attribute was removed. No application code, workflow, script or test references the directory. Local checkout paths in the README and docs were replaced with generic ones. No application behavior changed, so the test suites were not run. Earlier commits still contain the removed files.

## Known issues and unverified work

- Trace color has been tried on two real logos, as a preview only. On a logo of 600 px at 100 mm, 0.1 mm kept pixel steps and 0.2 mm showed flat segments on curves. 0.15 mm was the best compromise and not smooth. After the soft edge correction the same logo left out 2,923 faint pixels, and ignored fragments fell from 339 to 2. Those two are small stars that a smallest area of 0.5 mm² keeps. One of its six holes is probably a single stray pixel. It has fewer areas than letters and stars, so some letters may be joined. Smooth curves belong to Step 4.4. It follows pixels, so blended edges can add slivers of another color. Close to the limit of 100,000 points, zooming took up to half a second per frame without graphics acceleration.
- The repository has no files saved by older builds for container versions 2 to 10, so CI cannot check that they still open. The review used local files.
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

Run `.\tests\reference.ps1 -Trace` on Windows for the tiny hole correction. Close STITCH OS first, keep Windows unlocked and leave the mouse and keyboard alone. Then trace the 600 px logo again at 0.5 mm² and 0.15 mm. Five holes and one filled hole are expected. Check which letters are joined.

The next step in the [execution order](DEVELOPMENT_ROADMAP.md#execution-order) is the proposed Step 4.2, which creates editable objects from the preview. It is not authorized yet.

Try a Tatami underlay in the Windows app before relying on it there. A sew-out of the [columns](SATIN_STITCH_ENGINE.md#underlay) and [fills](TATAMI_FILL_ENGINE.md#underlay) is needed before the starting values can be trusted. Further work awaits separate authorization.
