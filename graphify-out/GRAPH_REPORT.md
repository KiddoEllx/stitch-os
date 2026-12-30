# Graph Report - stitch-os  (2026-12-30)

## Corpus Check
- 198 files · ~156,501 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 16 file(s) not represented in the graph (top: .css 10, (none) 2, .dst 2)

## Summary
- 1698 nodes · 6583 edges · 63 communities (47 shown, 16 thin omitted)
- Extraction: 93% EXTRACTED · 7% INFERRED · 0% AMBIGUOUS · INFERRED: 481 edges (avg confidence: 0.91)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `2b18ebbf`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- Point2D
- Polyline
- Running stitch generation
- main.py
- Bézier curves and bounds
- Architecture and development decisions
- Project serialization and plans
- Editable embroidery objects
- devDependencies
- Rust backend supervision
- Domain value types
- benchmarks/geometry.py
- Tauri application configuration
- TypeScript compiler settings
- Geometry and hoop constraints
- Viewer.tsx
- regenerate
- dependencies
- phase02.mjs
- EditSource
- Frontend build scripts
- usePaths.ts
- Frontend lint configuration
- Surface.tsx
- shortcuts.ts
- Desktop package
- Python backend package
- test_transforms.py
- replay.ts
- PolygonGeometry
- PlanSnapshot
- selection.ts
- preview.py
- projects.rs
- polygons.py
- export.rs
- Player
- sources.py
- PathMeasure
- Affine
- GeometryError
- Stitch Viewer
- bounds.py
- main.rs
- package.json
- Phase 02 · Complete editor audit
- ProjectFiles
- LayersPanel
- interface
- Dialog
- jsdom@^27.2.0
- @tauri-apps/cli@^2.9.0
- @testing-library/jest-dom
- @types/react@^19.2.0
- @types/react-dom@^19.2.0
- typescript@~5.9.3

## God Nodes (most connected - your core abstractions)
1. `Point2D` - 129 edges
2. `Polyline` - 82 edges
3. `PolygonGeometry` - 76 edges
4. `VectorPath` - 67 edges
5. `Value` - 63 edges
6. `generate()` - 61 edges
7. `PathMeasure` - 59 edges
8. `LineSegment` - 57 edges
9. `regenerate()` - 56 edges
10. `GeometryError` - 55 edges

## Surprising Connections (you probably didn't know these)
- `Protection and size boundaries` --references--> `open_project()`  [INFERRED]
  docs/PHASE_02_E2E_REPORT.md → backend/app/preview.py
- `Authenticated loopback session` --references--> `authenticate()`  [INFERRED]
  docs/ARCHITECTURE.md → backend/app/main.py
- `Authenticated loopback session` --references--> `Session`  [INFERRED]
  docs/ARCHITECTURE.md → frontend/src-tauri/src/backend.rs
- `Parent pipe shutdown` --references--> `shutdown()`  [INFERRED]
  docs/ARCHITECTURE.md → frontend/src-tauri/src/backend.rs
- `React dashboard and Zustand snapshots` --references--> `App()`  [INFERRED]
  docs/ARCHITECTURE.md → frontend/src/App.tsx

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Desktop status request lifecycle** — docs_architecture_react_dashboard_and_zustand_snapshots, docs_architecture_tauri_process_supervisor, docs_architecture_authenticated_loopback_session, docs_architecture_sqlite_runtime_metadata_probe [EXTRACTED 1.00]
- **Directed path to verified stitches** — docs_running_stitch_engine_entry_and_seam_selection, docs_running_stitch_engine_authored_corner_preservation, docs_running_stitch_engine_balanced_and_fixed_intervals, docs_running_stitch_engine_adaptive_stitch_chord_verification, docs_running_stitch_engine_single_object_command_fragment [EXTRACTED 1.00]
- **Project consistency checks** — docs_embroidery_data_model_immutable_design_revisions, docs_embroidery_data_model_thread_identity_and_palette, docs_embroidery_data_model_draft_and_finalized_stitch_plans, docs_embroidery_data_model_versioned_project_json [EXTRACTED 1.00]

## Communities (63 total, 16 thin omitted)

### Community 0 - "Point2D"
Cohesion: 0.09
Nodes (43): Point2D, _corners(), _direction(), prepare(), _reverse(), _seam(), _align(), _anchors() (+35 more)

### Community 1 - "Polyline"
Cohesion: 0.10
Nodes (30): Polyline, deduplicate(), _redundant(), remove_collinear(), resample_points(), self_intersects(), short_edges(), simplify() (+22 more)

### Community 2 - "Running stitch generation"
Cohesion: 0.06
Nodes (78): CubicBezierSegment, QuadraticBezierSegment, _Segment, VectorPath, TripleRunningParameters, _emit(), generate(), generate_points() (+70 more)

### Community 3 - "main.py"
Cohesion: 0.14
Nodes (10): Health, Status, status_router(), health(), status(), version(), Version, Database (+2 more)

### Community 4 - "Bézier curves and bounds"
Cohesion: 0.15
Nodes (28): LineSegment, arc_length(), controls(), derivative(), _differences(), evaluate(), _evaluate(), extrema() (+20 more)

### Community 5 - "Architecture and development decisions"
Cohesion: 0.05
Nodes (61): STITCH OS project instructions, configure_logging(), JsonFormatter, authenticate(), serve(), watch_parent(), Authenticated loopback session, Desktop architecture (+53 more)

### Community 6 - "Project serialization and plans"
Cohesion: 0.11
Nodes (30): ColorChange, End, Jump, StitchPlan, Stop, Trim, EmbroideryProject, deserialize_project() (+22 more)

### Community 7 - "Editable embroidery objects"
Cohesion: 0.07
Nodes (40): EmbroideryObject, ManualStitchPath, SatinColumn, ManualStitchParameters, RunningStitchParameters, SatinStitchParameters, SplitSettings, Stagger (+32 more)

### Community 8 - "devDependencies"
Cohesion: 0.17
Nodes (12): devDependencies, tailwindcss@^4.1.17, @tailwindcss/vite@^4.1.17, @types/node@^22.18.0, vite@^7.2.4, @vitejs/plugin-react@^5.1.0, vitest@^4.0.15, tailwindcss (+4 more)

### Community 9 - "Rust backend supervision"
Cohesion: 0.12
Nodes (7): Backend, missing_python_is_actionable(), real_backend_round_trip_and_restart(), Service, Session, shutdown(), Status

### Community 10 - "Domain value types"
Cohesion: 0.13
Nodes (13): unique_ids(), Value, EmbroideryDesign, HoopShape, PlanStatistics, Stitch, ThreadPalette, ThreadDetails (+5 more)

### Community 11 - "benchmarks/geometry.py"
Cohesion: 0.43
Nodes (4): main(), measured_paths(), report(), square()

### Community 12 - "Tauri application configuration"
Cohesion: 0.12
Nodes (16): app, security, windows, build, beforeBuildCommand, beforeDevCommand, devUrl, frontendDist (+8 more)

### Community 13 - "TypeScript compiler settings"
Cohesion: 0.12
Nodes (16): compilerOptions, isolatedModules, jsx, lib, module, moduleResolution, noEmit, noUncheckedIndexedAccess (+8 more)

### Community 14 - "Geometry and hoop constraints"
Cohesion: 0.22
Nodes (9): EmbroideryHoop, Size2D, test_bad_coordinates(), test_bad_dimensions(), test_circular_hoop(), test_coordinates_and_dimensions(), test_invalid_polyline(), test_inverted_box() (+1 more)

### Community 15 - "Viewer.tsx"
Cohesion: 0.06
Nodes (51): App(), DashboardKeys(), Connection(), Props, useRuntime, actionName(), Entry, matchesSource() (+43 more)

### Community 16 - "regenerate"
Cohesion: 0.14
Nodes (25): EmbroideryThread, ThreadColor, regenerate(), _thread(), edit_threads(), ThreadEdit, design(), test_color_and_identity() (+17 more)

### Community 17 - "dependencies"
Cohesion: 0.25
Nodes (8): dependencies, lucide-react@^0.577.0, react@^19.2.0, react-dom@^19.2.0, @tauri-apps/api@^2.8.0, zustand@^5.0.8, react-dom, zustand

### Community 18 - "phase02.mjs"
Cohesion: 0.09
Nodes (71): cargo, env, frontend, kit, root, tools, button(), call() (+63 more)

### Community 19 - "EditSource"
Cohesion: 0.27
Nodes (12): EmbroideryLayer, EditSource, _change(), _copy(), edit_layers(), _index(), LayerEdit, edit() (+4 more)

### Community 20 - "Frontend build scripts"
Cohesion: 0.22
Nodes (9): scripts, build, dev, format, lint, tauri, test, typecheck (+1 more)

### Community 21 - "usePaths.ts"
Cohesion: 0.08
Nodes (77): anchor(), Curve, distance(), fromPath(), hitNode(), mix(), moveNode(), nearest() (+69 more)

### Community 22 - "Frontend lint configuration"
Cohesion: 0.29
Nodes (6): @eslint/js@^9.39.1, eslint-plugin-react-hooks@^7.0.1, typescript-eslint@^8.48.0, @eslint/js, eslint-plugin-react-hooks, typescript-eslint

### Community 23 - "Surface.tsx"
Cohesion: 0.06
Nodes (59): DigitizeOverlay(), PointEditor(), Camera, draw(), fit(), increment(), Layers, screen() (+51 more)

### Community 24 - "shortcuts.ts"
Cohesion: 0.06
Nodes (43): ToolButton(), ExportDialog(), Report, Review(), HistoryControls(), clamp(), InspectorPanel(), InspectorTab (+35 more)

### Community 28 - "test_transforms.py"
Cohesion: 0.08
Nodes (26): Settings, open_project(), Transform, transform_object(), transformed(), check(), restore(), test_resize_restore_bytes() (+18 more)

### Community 29 - "replay.ts"
Cohesion: 0.07
Nodes (37): @testing-library/react@^16.3.0, response, load(), cancel(), finish(), indexOutlines(), Outline, checkPoint() (+29 more)

### Community 30 - "PolygonGeometry"
Cohesion: 0.15
Nodes (34): PolygonGeometry, polygon(), area(), boolean(), normalize_rings(), validate_polygon(), concave(), crossed() (+26 more)

### Community 31 - "PlanSnapshot"
Cohesion: 0.14
Nodes (22): PlanSnapshot, build(), build_example(), example(), _check(), _document(), open_workspace(), _options() (+14 more)

### Community 32 - "selection.ts"
Cohesion: 0.16
Nodes (27): boxPoints(), Bounds, apply(), center(), direction(), dragMatrix(), enclosed(), Handle (+19 more)

### Community 33 - "preview.py"
Cohesion: 0.13
Nodes (24): check_plan(), Outline, states(), Target, _design(), motif(), rail(), _polar() (+16 more)

### Community 34 - "projects.rs"
Cohesion: 0.15
Nodes (21): choose(), claim(), CONFLICT, Destination, draft(), FAILED, MAX, open_project() (+13 more)

### Community 35 - "polygons.py"
Cohesion: 0.16
Nodes (19): guarded(), call(), union(), centroid(), classify(), contains(), Diagnostic, intersects() (+11 more)

### Community 36 - "export.rs"
Cohesion: 0.12
Nodes (13): cancellation_stale_ticket_double_save_and_replacement(), discard_dst(), Exports, Pending, prepare_dst(), Prepared, replace(), save() (+5 more)

### Community 37 - "Player"
Cohesion: 0.12
Nodes (23): Draft, Field, lengths, pattern(), PropertiesPanel(), change(), choice(), numeric() (+15 more)

### Community 38 - "sources.py"
Cohesion: 0.17
Nodes (7): _bind(), _fill(), Fragment, normalize(), Rejected, Report, _validate()

### Community 39 - "PathMeasure"
Cohesion: 0.21
Nodes (9): flatten(), _linear(), path_length(), PathMeasure, positive(), test_arclength_index(), test_closed_path(), test_nonuniform_curve_parameter() (+1 more)

### Community 40 - "Affine"
Cohesion: 0.19
Nodes (7): polyline_length(), Affine, test_independent_rails(), test_affine(), test_invalid(), test_rigid_invariants(), test_scale()

### Community 41 - "GeometryError"
Cohesion: 0.18
Nodes (13): AccuracyError, GeometryError, LimitError, clip(), _covered(), Scanline, test_directed_containment(), test_horizontal_holes() (+5 more)

### Community 42 - "Stitch Viewer"
Cohesion: 0.10
Nodes (20): Controls and cursor, Data and limits, Editable projects and recovery, File format, Geometric shape tools, Grid, rulers, guides and snapping, Interactive design canvas, Keyboard shortcuts (+12 more)

### Community 43 - "bounds.py"
Cohesion: 0.37
Nodes (11): BoundingBox, bounds(), center(), contains(), expand(), from_points(), height(), intersection() (+3 more)

### Community 44 - "main.rs"
Cohesion: 0.23
Nodes (3): stitch_preview(), Supervisor, system_status()

### Community 45 - "package.json"
Cohesion: 0.18
Nodes (10): test_version_alignment(), Version alignment and dependency locks, eslint@^9.39.1, prettier@^3.7.0, name, private, type, version (+2 more)

### Community 46 - "Phase 02 · Complete editor audit"
Cohesion: 0.20
Nodes (10): 100,000-stitch workload, Decision, Distinct suite cases, Editor coverage, First failures and reruns, Independent file checks, Phase 02 · Complete editor audit, Protection and size boundaries (+2 more)

### Community 48 - "LayersPanel"
Cohesion: 0.39
Nodes (9): insertion(), LayersPanel(), cancel(), create(), drop(), row(), step(), send() (+1 more)

### Community 49 - "interface"
Cohesion: 0.33
Nodes (5): interface, display_name, short_description, policy, allow_implicit_invocation

### Community 50 - "Dialog"
Cohesion: 0.40
Nodes (5): Dialog, Dst, Open, Project, Sheet

## Knowledge Gaps
- **7 isolated node(s):** `stitch-os`, `Open`, `Project`, `Sheet`, `Dst` (+2 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 394 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **16 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `Point2D` connect `Point2D` to `preview.py`, `Running stitch generation`, `Polyline`, `Bézier curves and bounds`, `polygons.py`, `Project serialization and plans`, `Editable embroidery objects`, `sources.py`, `PathMeasure`, `Domain value types`, `bounds.py`, `GeometryError`, `Affine`, `benchmarks/geometry.py`, `Geometry and hoop constraints`, `Architecture and development decisions`, `PolygonGeometry`?**
  _High betweenness centrality (0.076) - this node is a cross-community bridge._
- **Are the 56 inferred relationships involving `Point2D` (e.g. with `EmbroideryObject` and `Jump`) actually correct?**
  _`Point2D` has 56 INFERRED edges - model-reasoned connections that need verification._
- **What connects `stitch-os`, `Open`, `Project` to the rest of the system?**
  _7 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Point2D` be split into smaller, more focused modules?**
  _Cohesion score 0.08575949367088608 - nodes in this community are weakly interconnected._
- **Why does `scripts` connect `Frontend build scripts` to `package.json`?**
  _High betweenness centrality (0.034) - this node is a cross-community bridge._
- **Are the 14 inferred relationships involving `Polyline` (e.g. with `EmbroideryObject` and `_path()`) actually correct?**
  _`Polyline` has 14 INFERRED edges - model-reasoned connections that need verification._
- **Should `Polyline` be split into smaller, more focused modules?**
  _Cohesion score 0.0975177304964539 - nodes in this community are weakly interconnected._