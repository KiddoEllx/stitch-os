# Graph Report - stitch-os  (2026-12-31)

## Corpus Check
- 231 files · ~196,166 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 18 file(s) not represented in the graph (top: .css 12, (none) 2, .dst 2)

## Summary
- 2020 nodes · 7694 edges · 80 communities (68 shown, 12 thin omitted)
- Extraction: 93% EXTRACTED · 7% INFERRED · 0% AMBIGUOUS · INFERRED: 516 edges (avg confidence: 0.91)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `b4953ec8`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- Point2D
- Polyline
- Polyline
- main.py
- Bézier curves and bounds
- Architecture and development decisions
- Project serialization and plans
- VectorPath
- package.json
- Rust backend supervision
- Value
- replay.ts
- Tauri application configuration
- TypeScript compiler settings
- Geometry and hoop constraints
- App.tsx
- regenerate
- dependencies
- phase02.mjs
- EditSource
- Frontend build scripts
- usePaths.ts
- Frontend lint configuration
- Surface.tsx
- Viewer.tsx
- Desktop package
- Python backend package
- json
- Viewer.test.tsx
- PolygonGeometry
- PlanSnapshot
- selection.ts
- preview.py
- projects.rs
- imageGeometry.ts
- export.rs
- Player
- sources.py
- GeometryError
- Affine
- pytest
- Stitch Viewer
- reference.ts
- main.rs
- test_version_alignment
- Phase 02 · Complete editor audit
- portable.test.ts
- LayersPanel.tsx
- interface
- Dialog
- PathMeasure
- reference.rs
- enhance.rs
- portable.rs
- raster.rs
- engine.py
- test_design.py
- TripleRunningParameters
- test_threads.py
- useReference.ts
- background.rs
- enhancement.test.tsx
- quantize.rs
- view
- test_transforms.py
- ProjectActions.tsx
- separation.rs
- test_history.py
- runtime.ts
- vite.config.ts

## God Nodes (most connected - your core abstractions)
1. `Point2D` - 129 edges
2. `Polyline` - 82 edges
3. `PolygonGeometry` - 76 edges
4. `VectorPath` - 67 edges
5. `Value` - 63 edges
6. `generate()` - 61 edges
7. `PathMeasure` - 59 edges
8. `LineSegment` - 57 edges
9. `regenerate()` - 57 edges
10. `EmbroideryDesign` - 55 edges

## Surprising Connections (you probably didn't know these)
- `Authenticated loopback session` --references--> `authenticate()`  [INFERRED]
  docs/ARCHITECTURE.md → backend/app/main.py
- `Protection and size boundaries` --references--> `open_project()`  [INFERRED]
  docs/PHASE_02_E2E_REPORT.md → backend/app/preview.py
- `Parent pipe shutdown` --references--> `watch_parent()`  [INFERRED]
  docs/ARCHITECTURE.md → backend/app/__main__.py
- `Authenticated loopback session` --references--> `Session`  [INFERRED]
  docs/ARCHITECTURE.md → frontend/src-tauri/src/backend.rs
- `Parent pipe shutdown` --references--> `shutdown()`  [INFERRED]
  docs/ARCHITECTURE.md → frontend/src-tauri/src/backend.rs

## Import Cycles
- 2-file cycle: `frontend/src/viewer/imageGeometry.ts -> frontend/src/viewer/reference.ts -> frontend/src/viewer/imageGeometry.ts`

## Hyperedges (group relationships)
- **Desktop status request lifecycle** — docs_architecture_react_dashboard_and_zustand_snapshots, docs_architecture_tauri_process_supervisor, docs_architecture_authenticated_loopback_session, docs_architecture_sqlite_runtime_metadata_probe [EXTRACTED 1.00]
- **Directed path to verified stitches** — docs_running_stitch_engine_entry_and_seam_selection, docs_running_stitch_engine_authored_corner_preservation, docs_running_stitch_engine_balanced_and_fixed_intervals, docs_running_stitch_engine_adaptive_stitch_chord_verification, docs_running_stitch_engine_single_object_command_fragment [EXTRACTED 1.00]
- **Project consistency checks** — docs_embroidery_data_model_immutable_design_revisions, docs_embroidery_data_model_thread_identity_and_palette, docs_embroidery_data_model_draft_and_finalized_stitch_plans, docs_embroidery_data_model_versioned_project_json [EXTRACTED 1.00]

## Communities (80 total, 12 thin omitted)

### Community 0 - "Point2D"
Cohesion: 0.10
Nodes (34): Point2D, _align(), _anchors(), _breaks(), _check_cells(), Correspondence, _maximum_turn(), prepare() (+26 more)

### Community 1 - "Polyline"
Cohesion: 0.13
Nodes (23): coords(), parts(), point(), polygon(), polyline(), regions(), _ring(), xy() (+15 more)

### Community 2 - "Polyline"
Cohesion: 0.17
Nodes (42): Polyline, QuadraticBezierSegment, generate(), RunningOptions, lengths(), line(), p(), positions() (+34 more)

### Community 3 - "main.py"
Cohesion: 0.09
Nodes (8): status_router(), Settings, Database, create_app(), authenticate(), stitch_preview(), test_api_and_database_loss(), test_two_real_servers_and_parent_exit()

### Community 4 - "Bézier curves and bounds"
Cohesion: 0.15
Nodes (26): arc_length(), controls(), derivative(), _differences(), evaluate(), _evaluate(), extrema(), _flat() (+18 more)

### Community 5 - "Architecture and development decisions"
Cohesion: 0.07
Nodes (56): STITCH OS project instructions, Health, Status, health(), status(), version(), Version, Authenticated loopback session (+48 more)

### Community 6 - "Project serialization and plans"
Cohesion: 0.17
Nodes (20): End, EmbroideryProject, deserialize_project(), serialize_project(), test_command_errors(), test_complete_roundtrip(), test_editable_without_stitches(), test_empty() (+12 more)

### Community 7 - "VectorPath"
Cohesion: 0.07
Nodes (37): EmbroideryObject, CubicBezierSegment, LineSegment, SatinColumn, _Segment, VectorPath, ManualStitchParameters, SatinStitchParameters (+29 more)

### Community 8 - "package.json"
Cohesion: 0.10
Nodes (28): devDependencies, eslint@^9.39.1, jsdom@^27.2.0, prettier@^3.7.0, tailwindcss@^4.1.17, @tauri-apps/cli@^2.9.0, @testing-library/jest-dom@^6.9.1, @testing-library/react@^16.3.0 (+20 more)

### Community 9 - "Rust backend supervision"
Cohesion: 0.13
Nodes (7): Backend, missing_python_is_actionable(), real_backend_round_trip_and_restart(), Service, Session, shutdown(), Status

### Community 10 - "Value"
Cohesion: 0.12
Nodes (21): Value, HoopShape, ManualStitchPath, SplitSettings, Stagger, TatamiFillParameters, Underlay, UnderlayLayer (+13 more)

### Community 11 - "replay.ts"
Cohesion: 0.08
Nodes (25): Review(), indexOutlines(), Outline, checkPoint(), Column, Command, emptyReplay(), firstAfter() (+17 more)

### Community 12 - "Tauri application configuration"
Cohesion: 0.12
Nodes (16): app, security, windows, build, beforeBuildCommand, beforeDevCommand, devUrl, frontendDist (+8 more)

### Community 13 - "TypeScript compiler settings"
Cohesion: 0.12
Nodes (16): compilerOptions, isolatedModules, jsx, lib, module, moduleResolution, noEmit, noUncheckedIndexedAccess (+8 more)

### Community 14 - "Geometry and hoop constraints"
Cohesion: 0.31
Nodes (9): EmbroideryHoop, Size2D, test_bad_coordinates(), test_bad_dimensions(), test_circular_hoop(), test_coordinates_and_dimensions(), test_invalid_polyline(), test_inverted_box() (+1 more)

### Community 15 - "App.tsx"
Cohesion: 0.17
Nodes (11): App(), DashboardKeys(), response, Connection(), Props, useRuntime, NativeInput, RecoveryOffer() (+3 more)

### Community 16 - "regenerate"
Cohesion: 0.14
Nodes (22): regenerate(), edit_properties(), PropertyEdit, design(), fill(), outline(), point(), project() (+14 more)

### Community 17 - "dependencies"
Cohesion: 0.18
Nodes (9): STITCH OS webview entry, dependencies, lucide-react@^0.577.0, react@^19.2.0, react-dom@^19.2.0, @tauri-apps/api@^2.8.0, zustand@^5.0.8, react-dom (+1 more)

### Community 18 - "phase02.mjs"
Cohesion: 0.08
Nodes (91): cargo, env, frontend, kit, root, tools, background(), pick() (+83 more)

### Community 19 - "EditSource"
Cohesion: 0.15
Nodes (15): unique_ids(), EmbroideryDesign, EmbroideryLayer, _change(), _copy(), edit_layers(), _index(), LayerEdit (+7 more)

### Community 20 - "Frontend build scripts"
Cohesion: 0.22
Nodes (9): scripts, build, dev, format, lint, tauri, test, typecheck (+1 more)

### Community 21 - "usePaths.ts"
Cohesion: 0.08
Nodes (74): anchor(), Curve, distance(), fromPath(), hitNode(), mix(), moveNode(), nearest() (+66 more)

### Community 22 - "Frontend lint configuration"
Cohesion: 0.29
Nodes (6): @eslint/js@^9.39.1, eslint-plugin-react-hooks@^7.0.1, typescript-eslint@^8.48.0, @eslint/js, eslint-plugin-react-hooks, typescript-eslint

### Community 23 - "Surface.tsx"
Cohesion: 0.07
Nodes (59): Camera, draw(), fit(), increment(), Layers, screen(), screenX(), screenY() (+51 more)

### Community 24 - "Viewer.tsx"
Cohesion: 0.05
Nodes (64): ToolButton(), PointEditor(), ExportDialog(), Report, actionName(), Entry, matchesSource(), record() (+56 more)

### Community 28 - "json"
Cohesion: 0.12
Nodes (15): configure_logging(), JsonFormatter, serve(), watch_parent(), open_project(), fixtures(), project(), test_contract() (+7 more)

### Community 29 - "Viewer.test.tsx"
Cohesion: 0.11
Nodes (19): load(), cancel(), finish(), disconnect, down, drawingCanvas(), editable(), historyKey() (+11 more)

### Community 30 - "PolygonGeometry"
Cohesion: 0.09
Nodes (45): PolygonGeometry, guarded(), union(), area(), boolean(), centroid(), classify(), contains() (+37 more)

### Community 31 - "PlanSnapshot"
Cohesion: 0.10
Nodes (29): _invalid_number(), parse_document(), _unique_object(), EditSource, PlanSnapshot, build(), _check(), _document() (+21 more)

### Community 32 - "selection.ts"
Cohesion: 0.15
Nodes (29): boxPoints(), Bounds, Point, apply(), center(), direction(), dragMatrix(), enclosed() (+21 more)

### Community 33 - "preview.py"
Cohesion: 0.18
Nodes (19): EmbroideryThread, check_plan(), Outline, states(), Target, _design(), example(), motif() (+11 more)

### Community 34 - "projects.rs"
Cohesion: 0.14
Nodes (21): choose(), claim(), CONFLICT, Destination, draft(), FAILED, interrupted_autosave_keeps_last_draft(), open_project() (+13 more)

### Community 35 - "imageGeometry.ts"
Cohesion: 0.12
Nodes (30): cropKeys, editField(), Field, ImageDraft, ImageEditor(), field(), measure(), number() (+22 more)

### Community 36 - "export.rs"
Cohesion: 0.13
Nodes (12): cancellation_stale_ticket_double_save_and_replacement(), discard_dst(), Exports, Pending, prepare_dst(), Prepared, replace(), save() (+4 more)

### Community 37 - "Player"
Cohesion: 0.17
Nodes (14): Draft, Field, lengths, pattern(), PropertiesPanel(), change(), choice(), numeric() (+6 more)

### Community 38 - "sources.py"
Cohesion: 0.17
Nodes (7): _bind(), _fill(), Fragment, normalize(), Rejected, Report, _validate()

### Community 39 - "GeometryError"
Cohesion: 0.12
Nodes (21): deduplicate(), _redundant(), remove_collinear(), resample_points(), self_intersects(), short_edges(), simplify(), call() (+13 more)

### Community 40 - "Affine"
Cohesion: 0.16
Nodes (18): BoundingBox, bounds(), center(), contains(), expand(), from_points(), height(), intersection() (+10 more)

### Community 41 - "pytest"
Cohesion: 0.19
Nodes (19): clip(), Scanline, p(), test_independent_rails(), test_almost_parallel_intersection(), test_collapsed_detail_is_diagnosed(), test_cumulative_resolution_and_corner_limits(), test_curved_boundary() (+11 more)

### Community 42 - "Stitch Viewer"
Cohesion: 0.07
Nodes (28): Background removal, Color quantization, Color separation, Controls and cursor, Data and limits, Edit Image, Editable projects and recovery, Enhance a reference (+20 more)

### Community 43 - "reference.ts"
Cohesion: 0.15
Nodes (29): Channel, controls, enhanced(), Enhancement, neutral, Noise, validEnhancement(), EnhancementPanel() (+21 more)

### Community 44 - "main.rs"
Cohesion: 0.23
Nodes (3): stitch_preview(), Supervisor, system_status()

### Community 45 - "test_version_alignment"
Cohesion: 0.67
Nodes (3): test_version_alignment(), Version alignment and dependency locks, version

### Community 46 - "Phase 02 · Complete editor audit"
Cohesion: 0.20
Nodes (10): 100,000-stitch workload, Decision, Distinct suite cases, Editor coverage, First failures and reruns, Independent file checks, Phase 02 · Complete editor audit, Protection and size boundaries (+2 more)

### Community 47 - "portable.test.ts"
Cohesion: 0.22
Nodes (10): Input, Loaded, snapshot(), ProjectFiles, Reference, blankReplay(), source(), blank() (+2 more)

### Community 48 - "LayersPanel.tsx"
Cohesion: 0.16
Nodes (17): Drop, insertion(), LayersPanel(), cancel(), create(), drop(), row(), step() (+9 more)

### Community 49 - "interface"
Cohesion: 0.33
Nodes (5): interface, display_name, short_description, policy, allow_implicit_invocation

### Community 50 - "Dialog"
Cohesion: 0.33
Nodes (6): Dialog, Dst, Open, Project, Reference, Sheet

### Community 51 - "PathMeasure"
Cohesion: 0.15
Nodes (20): Conflict, _adjust(), _check(), _count(), _grid(), Needle, _positions(), _refine() (+12 more)

### Community 52 - "reference.rs"
Cohesion: 0.11
Nodes (12): FILE_TOO_LARGE, MAX_FILE, enhance_reference(), IMPORT, import_reference(), Masked, masks_use_the_unscaled_crop_and_reuse_only_identical_inputs(), packet() (+4 more)

### Community 53 - "enhance.rs"
Cohesion: 0.16
Nodes (21): bilateral_reduces_seeded_grain_and_keeps_a_one_pixel_line(), Crop, denoise(), high_depth_and_fractional_preview_round_only_at_output(), Method, Bilateral, Median, NEUTRAL (+13 more)

### Community 54 - "portable.rs"
Cohesion: 0.16
Nodes (20): assemble(), checksum(), DENOISED, ENHANCED, enhanced_header_roundtrip_and_validation(), exact_combined_limit_includes_header_and_original(), HEADER, hidden_reference_round_trip_and_corruption() (+12 more)

### Community 55 - "raster.rs"
Cohesion: 0.16
Nodes (13): bounds_input_pixels_and_preview_independently(), check_size(), CORRUPT, decode(), DIMENSIONS, MAX_EDGE, MAX_PIXELS, oriented() (+5 more)

### Community 56 - "engine.py"
Cohesion: 0.24
Nodes (11): Stitch, _emit(), generate_points(), _statistics(), Diagnostic, Distribution, RunningStatistics, RunningStitchResult (+3 more)

### Community 62 - "test_design.py"
Cohesion: 0.17
Nodes (12): StitchType, UnderlayType, ThreadColor, test_color_and_identity(), test_hex(), test_invalid_design_references(), test_lengths_and_spacing(), test_object_type_and_order() (+4 more)

### Community 63 - "TripleRunningParameters"
Cohesion: 0.16
Nodes (8): RunningStitchParameters, TripleRunningParameters, outline(), _patch(), main(), p(), workloads(), Alternating segment traversals

### Community 64 - "test_threads.py"
Cohesion: 0.25
Nodes (9): edit_threads(), ThreadDetails, ThreadEdit, details(), edit(), test_blank_create_duplicate_isolation_and_deletion(), test_identical_colors_real_order_sheet_and_classic_dst(), test_invalid_stale_and_unchanged() (+1 more)

### Community 65 - "useReference.ts"
Cohesion: 0.30
Nodes (15): validView(), headerSize(), spaceError(), pickRaster(), Raster, referenceKey(), CommitReference, useReference() (+7 more)

### Community 66 - "background.rs"
Cohesion: 0.18
Nodes (8): CROP, Mode, All, Connected, PICK, Removal, remove(), TRANSPARENT

### Community 67 - "enhancement.test.tsx"
Cohesion: 0.17
Nodes (10): previewImage(), create, image, original, pick, renderEditor(), Editor(), preview() (+2 more)

### Community 68 - "quantize.rs"
Cohesion: 0.32
Nodes (8): apply(), Bin, exact_budget_empty_hidden_and_alpha_weighting(), Group, nearest(), palette(), Rgb, stable_palette_and_exact_mapping()

### Community 69 - "view"
Cohesion: 0.30
Nodes (13): BackgroundPanel(), tolerance(), update(), extended(), resetTransform(), resizeImage(), suspended(), view() (+5 more)

### Community 70 - "test_transforms.py"
Cohesion: 0.26
Nodes (7): Transform, transform_object(), transformed(), change(), test_curves_group_locks_and_hints(), test_hole_containment(), test_line_regeneration_and_dst()

### Community 71 - "ProjectActions.tsx"
Cohesion: 0.21
Nodes (9): Continue, Prompt, Question(), useProjectActions(), guard(), leave(), navigate(), DocumentState (+1 more)

### Community 72 - "separation.rs"
Cohesion: 0.39
Nodes (4): exact_color_selection_survives_reordering_and_absent_colors(), Separation, solos_partition_visible_pixels_and_restore_exact_alpha(), TRANSPARENT

### Community 73 - "test_history.py"
Cohesion: 0.50
Nodes (5): check(), restore(), test_resize_restore_bytes(), test_restore_assignment_and_rgb(), test_restore_transport_blank_hidden_and_invalid()

### Community 74 - "runtime.ts"
Cohesion: 0.43
Nodes (5): React dashboard and Zustand snapshots, readStatus(), SystemStatus, Runtime, Snapshot

### Community 75 - "vite.config.ts"
Cohesion: 0.40
Nodes (4): @tailwindcss/vite@^4.1.17, @vitejs/plugin-react@^5.1.0, @tailwindcss/vite, @vitejs/plugin-react

## Knowledge Gaps
- **12 isolated node(s):** `stitch-os`, `Connected`, `All`, `Bilateral`, `Median` (+7 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 472 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **12 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `Point2D` connect `Point2D` to `preview.py`, `Polyline`, `Polyline`, `Bézier curves and bounds`, `Architecture and development decisions`, `sources.py`, `VectorPath`, `Affine`, `GeometryError`, `Value`, `pytest`, `Geometry and hoop constraints`, `regenerate`, `PathMeasure`, `engine.py`, `PolygonGeometry`, `TripleRunningParameters`?**
  _High betweenness centrality (0.077) - this node is a cross-community bridge._
- **Are the 56 inferred relationships involving `Point2D` (e.g. with `EmbroideryObject` and `Jump`) actually correct?**
  _`Point2D` has 56 INFERRED edges - model-reasoned connections that need verification._
- **What connects `stitch-os`, `Connected`, `All` to the rest of the system?**
  _12 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Point2D` be split into smaller, more focused modules?**
  _Cohesion score 0.09935710111046171 - nodes in this community are weakly interconnected._
- **Why does `Stitch Viewer` connect `Stitch Viewer` to `Architecture and development decisions`?**
  _High betweenness centrality (0.051) - this node is a cross-community bridge._
- **Are the 14 inferred relationships involving `Polyline` (e.g. with `EmbroideryObject` and `_path()`) actually correct?**
  _`Polyline` has 14 INFERRED edges - model-reasoned connections that need verification._
- **Should `Polyline` be split into smaller, more focused modules?**
  _Cohesion score 0.12612612612612611 - nodes in this community are weakly interconnected._