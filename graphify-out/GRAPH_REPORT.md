# Graph Report - stitch-os  (2026-12-27)

## Corpus Check
- Corpus is ~35,136 words - fits in a single context window. You may not need a graph.

## Summary
- 844 nodes · 3279 edges · 28 communities (22 shown, 6 thin omitted)
- Extraction: 91% EXTRACTED · 9% INFERRED · 0% AMBIGUOUS · INFERRED: 302 edges (avg confidence: 0.94)
- Token usage unavailable. Local AST extraction used no model. The document agent did not expose usage, so zero counters are placeholders.
- Extraction diagnostics flagged 246 unresolved endpoint references, mostly library imports, and 3 self-loops. The undirected graph combined 560 relationships between existing endpoint pairs. A directed graph would combine 552. The exported JSON has no dangling links.
- Five files yielded no symbols beyond file entries, including frontend/src/main.tsx, frontend/vite.config.ts, frontend/eslint.config.js, frontend/src-tauri/Cargo.toml and backend/pyproject.toml.

## Community Hubs (Navigation)
- Path measurement and vectors
- Polygons and intersections
- Running stitch generation
- Backend status and startup
- Bézier curves and bounds
- Architecture and development decisions
- Project serialization and plans
- Editable embroidery objects
- Frontend dependencies and versions
- Rust backend supervision
- Domain value types
- Geometry and stitch benchmarks
- Tauri application configuration
- TypeScript compiler settings
- Geometry and hoop constraints
- React dashboard components
- Thread colors and palettes
- Desktop state and IPC
- Desktop development launcher
- Design revisions and layers
- Frontend build scripts
- Frontend lint configuration
- Desktop package
- Python backend package

## God Nodes (most connected - your core abstractions)
1. `Point2D` - 116 edges
2. `Polyline` - 73 edges
3. `PolygonGeometry` - 69 edges
4. `generate()` - 61 edges
5. `GeometryError` - 54 edges
6. `PathMeasure` - 53 edges
7. `RunningOptions` - 47 edges
8. `Value` - 46 edges
9. `VectorPath` - 46 edges
10. `LineSegment` - 41 edges

## Surprising Connections (you probably didn't know these)
- `Parent pipe shutdown` --references--> `watch_parent()`  [INFERRED]
  docs/ARCHITECTURE.md → backend/app/__main__.py
- `Authenticated loopback session` --references--> `authenticate()`  [INFERRED]
  docs/ARCHITECTURE.md → backend/app/main.py
- `Authenticated loopback session` --references--> `serve()`  [INFERRED]
  docs/ARCHITECTURE.md → backend/app/__main__.py
- `Authenticated loopback session` --references--> `Session`  [INFERRED]
  docs/ARCHITECTURE.md → frontend/src-tauri/src/backend.rs
- `Parent pipe shutdown` --references--> `shutdown()`  [INFERRED]
  docs/ARCHITECTURE.md → frontend/src-tauri/src/backend.rs

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Desktop status request lifecycle** — docs_architecture_react_dashboard_and_zustand_snapshots, docs_architecture_tauri_process_supervisor, docs_architecture_authenticated_loopback_session, docs_architecture_sqlite_runtime_metadata_probe [EXTRACTED 1.00]
- **Project consistency checks** — docs_embroidery_data_model_immutable_design_revisions, docs_embroidery_data_model_thread_identity_and_palette, docs_embroidery_data_model_draft_and_finalized_stitch_plans, docs_embroidery_data_model_versioned_project_json [EXTRACTED 1.00]
- **Directed path to verified stitches** — docs_running_stitch_engine_entry_and_seam_selection, docs_running_stitch_engine_authored_corner_preservation, docs_running_stitch_engine_balanced_and_fixed_intervals, docs_running_stitch_engine_adaptive_stitch_chord_verification, docs_running_stitch_engine_single_object_command_fragment [EXTRACTED 1.00]

## Communities (28 total, 6 thin omitted)

### Community 0 - "Path measurement and vectors"
Cohesion: 0.06
Nodes (68): LineSegment, Point2D, Conflict, _adjust(), _check(), _count(), _grid(), Needle (+60 more)

### Community 1 - "Polygons and intersections"
Cohesion: 0.06
Nodes (89): PolygonGeometry, Polyline, deduplicate(), _redundant(), remove_collinear(), resample_points(), self_intersects(), simplify() (+81 more)

### Community 2 - "Running stitch generation"
Cohesion: 0.12
Nodes (57): CubicBezierSegment, QuadraticBezierSegment, VectorPath, TripleRunningParameters, _emit(), generate(), generate_points(), _path() (+49 more)

### Community 3 - "Backend status and startup"
Cohesion: 0.07
Nodes (18): Health, Status, status_router(), health(), status(), version(), Version, Settings (+10 more)

### Community 4 - "Bézier curves and bounds"
Cohesion: 0.11
Nodes (37): BoundingBox, arc_length(), controls(), derivative(), _differences(), evaluate(), _evaluate(), extrema() (+29 more)

### Community 5 - "Architecture and development decisions"
Cohesion: 0.12
Nodes (42): STITCH OS project instructions, Authenticated loopback session, Desktop architecture, Parent pipe shutdown, SQLite runtime metadata probe, Tauri process supervisor, Phase 01 architecture decisions, Shapely and GEOS licensing (+34 more)

### Community 6 - "Project serialization and plans"
Cohesion: 0.13
Nodes (29): ColorChange, End, Jump, StitchPlan, Stop, Trim, EmbroideryProject, deserialize_project() (+21 more)

### Community 7 - "Editable embroidery objects"
Cohesion: 0.14
Nodes (26): EmbroideryObject, ManualStitchParameters, RunningStitchParameters, SatinStitchParameters, SplitSettings, Stagger, StitchType, TatamiFillParameters (+18 more)

### Community 8 - "Frontend dependencies and versions"
Cohesion: 0.07
Nodes (37): test_version_alignment(), Version alignment and dependency locks, devDependencies, eslint@^9.39.1, jsdom@^27.2.0, prettier@^3.7.0, tailwindcss@^4.1.17, @tailwindcss/vite@^4.1.17 (+29 more)

### Community 9 - "Rust backend supervision"
Cohesion: 0.08
Nodes (9): Backend, missing_python_is_actionable(), real_backend_round_trip_and_restart(), Service, Session, shutdown(), Status, Supervisor (+1 more)

### Community 10 - "Domain value types"
Cohesion: 0.16
Nodes (7): unique_ids(), Value, HoopShape, SatinColumn, _Segment, PlanStatistics, Stitch

### Community 11 - "Geometry and stitch benchmarks"
Cohesion: 0.20
Nodes (7): main(), measured_paths(), report(), square(), main(), p(), workloads()

### Community 12 - "Tauri application configuration"
Cohesion: 0.12
Nodes (16): app, security, windows, build, beforeBuildCommand, beforeDevCommand, devUrl, frontendDist (+8 more)

### Community 13 - "TypeScript compiler settings"
Cohesion: 0.12
Nodes (16): compilerOptions, isolatedModules, jsx, lib, module, moduleResolution, noEmit, noUncheckedIndexedAccess (+8 more)

### Community 14 - "Geometry and hoop constraints"
Cohesion: 0.20
Nodes (12): EmbroideryHoop, ManualStitchPath, Size2D, test_bad_coordinates(), test_bad_dimensions(), test_boundaries(), test_circular_hoop(), test_coordinates_and_dimensions() (+4 more)

### Community 15 - "React dashboard components"
Cohesion: 0.20
Nodes (10): react@^19.2.0, App(), response, Connection(), Props, ThreadWave(), useRuntime, lucide-react (+2 more)

### Community 16 - "Thread colors and palettes"
Cohesion: 0.18
Nodes (8): ThreadColor, ThreadPalette, test_color_and_identity(), test_hex(), test_repeats(), test_required_identifier(), test_rgb(), Thread identity and palette

### Community 17 - "Desktop state and IPC"
Cohesion: 0.17
Nodes (13): React dashboard and Zustand snapshots, STITCH OS webview entry, dependencies, lucide-react@^0.577.0, react-dom@^19.2.0, @tauri-apps/api@^2.8.0, zustand@^5.0.8, readStatus() (+5 more)

### Community 18 - "Desktop development launcher"
Cohesion: 0.15
Nodes (6): cargo, env, frontend, kit, root, tools

### Community 19 - "Design revisions and layers"
Cohesion: 0.27
Nodes (4): EmbroideryDesign, EmbroideryLayer, test_invalid_design_references(), test_revisions_and_immutable_data()

### Community 20 - "Frontend build scripts"
Cohesion: 0.22
Nodes (9): scripts, build, dev, format, lint, tauri, test, typecheck (+1 more)

### Community 22 - "Frontend lint configuration"
Cohesion: 0.29
Nodes (6): @eslint/js@^9.39.1, eslint-plugin-react-hooks@^7.0.1, typescript-eslint@^8.48.0, @eslint/js, eslint-plugin-react-hooks, typescript-eslint

## Knowledge Gaps
- **3 isolated node(s):** `stitch-os-backend`, `stitch-os`, `Planned DST export`
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 178 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **6 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `Phase 01 architecture decisions` connect `Architecture and development decisions` to `Frontend dependencies and versions`?**
  _High betweenness centrality (0.135) - this node is a cross-community bridge._
- **Are the 56 inferred relationships involving `Point2D` (e.g. with `EmbroideryObject` and `Jump`) actually correct?**
  _`Point2D` has 56 INFERRED edges - model-reasoned connections that need verification._
- **What connects `stitch-os-backend`, `stitch-os`, `Planned DST export` to the rest of the system?**
  _3 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Path measurement and vectors` be split into smaller, more focused modules?**
  _Cohesion score 0.0627422480620155 - nodes in this community are weakly interconnected._
- **Why does `Point2D` connect `Path measurement and vectors` to `Polygons and intersections`, `Running stitch generation`, `Bézier curves and bounds`, `Architecture and development decisions`, `Project serialization and plans`, `Editable embroidery objects`, `Domain value types`, `Geometry and stitch benchmarks`, `Geometry and hoop constraints`?**
  _High betweenness centrality (0.133) - this node is a cross-community bridge._
- **Are the 14 inferred relationships involving `Polyline` (e.g. with `EmbroideryObject` and `_path()`) actually correct?**
  _`Polyline` has 14 INFERRED edges - model-reasoned connections that need verification._
- **Should `Polygons and intersections` be split into smaller, more focused modules?**
  _Cohesion score 0.055364173228346455 - nodes in this community are weakly interconnected._