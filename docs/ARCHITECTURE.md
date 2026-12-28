# Architecture

## Current modular monolith

One desktop product has two local processes. The Rust host owns one Python runtime per application instance. The split allows computation to evolve separately while remaining locally installed and versioned together.

1. React renders the dashboard and Stitch Viewer in the main Tauri webview. Zustand serializes status refreshes. TypeScript invokes `system_status`, `stitch_preview` and the scoped export commands below. An ordinary browser has no IPC access.
2. Tauri schedules the blocking supervisor off the UI thread. The supervisor starts the repository's virtual environment on demand and serializes lifecycle changes with a mutex.
3. Python binds IPv4 loopback port zero once, passes that open socket to Uvicorn, waits for startup and writes one JSON line containing port and a random per-launch bearer token to its private stdout pipe. Diagnostics go to stderr. Rust disables HTTP proxies and redirects and makes bounded authenticated requests.
4. FastAPI owns request validation, authentication, error translation and lifespan. Configuration and JSON logging live in app/core. Infrastructure owns SQLite. Startup initializes a metadata table. The system probe opens the existing file read-only, queries that table and closes the connection. An initialization failure is logged and reported as degraded connectivity.
5. An explicit retry probes again and can replace a failed service. On application exit Rust closes the child's stdin, waits for clean shutdown and uses the owned child handle only if necessary. Pipe EOF also signals parent loss. No process-name scans or port-based kills.

The trust boundary excludes a compromised OS account and untrusted changes to the local checkout. Session credentials stay out of URLs, logs and frontend state. Cross-origin browser access is disabled. No external network is required for these runtime calls.

| Authenticated GET | Scope |
| --- | --- |
| /api/v1/health | Live HTTP response independent of storage |
| /api/v1/version | Python application version read from pyproject.toml |
| /api/v1/system/status | Version, environment, OS, interpreter, SQLite library and live connectivity |

### Read-only preview

Step 1.8 adds authenticated POST `/api/v1/preview/{kind}` for motif, hole and project. A Tauri blocking task copies the local session under the supervisor mutex and releases it before the HTTP call. The frontend sends selected bytes without a path. Python loads native geometry modules before starting the blocking stdin watcher on Windows. Preview assembly runs on a worker thread with one active build at a time.

[app/preview.py](../backend/app/preview.py) uses the generators and sequencer for examples and the existing project codec for imports. [The viewer](STITCH_VISUALIZATION.md) indexes the response once in a web worker. Local prefix state drives Canvas 2D, the inspector and playback. No new database tables, file writes or per-frame IPC.

## Desktop design system

The [Step 2.1 design system](DESIGN_SYSTEM.md) shares Tailwind 4 tokens, native control styles and a React tool button across the existing screens. Dashboard, viewer and export layout styles remain local. Palette entries use their original RGB values. Canvas measurements still come from the observed element and its device pixel ratio. Visual state has no path into generation, the stored preview buffer or the host's save ticket.

## Domain boundary

Step 1.2 adds [app/domain](../backend/app/domain) alongside the existing runtime. Only the Python standard library and Pydantic are required. No endpoints or SQLite tables were added. Read the [schema and relationship diagram](EMBROIDERY_DATA_MODEL.md) before changing a domain contract.

1. Level 1 geometry stores absolute millimeter coordinates and typed paths.
2. Level 2 design owns the palette, hoop, layers, objects and editable stitch parameters. Manual intent stays editable here.
3. Level 3 plans reference a source design revision. The project resolves thread IDs and accepts absent or stale plans. The independent JSON module validates and serializes the complete aggregate.
4. Level 4 machine encoding consumes validated plans independently of generation. The first supported output is classic DST.

## Geometry engine

The [geometry package](../backend/app/geometry) consumes Level 1 domain values and returns new geometry or measurement results. Its [public contract](GEOMETRY_ENGINE.md) includes numerical tolerances, explicit topology checks, directed path indexes and clipped intervals. Python code handles curves and affine calculations. A private adapter bridges linear geometry to GEOS through Shapely. Project serialization and domain validation remain independent of that dependency.

Future application services can call the engine from workers. Keep inputs immutable and reuse a PathMeasure for repeated queries against one path revision. No HTTP route, database table, stitch command, renderer or UI dependency was added to the engine.

## Running stitch generation

Step 1.4 adds [app/engines/running_stitch](../backend/app/engines/running_stitch). The [running stitch contract](RUNNING_STITCH_ENGINE.md) accepts one editable path and its domain parameters or a compatible object. It uses the geometry engine for bounded flattening and distance lookup. It returns an immutable fragment with an explicit starting position, absolute STITCH targets, optional source references, measured statistics and diagnostics. A failed fragment has no commands.

The caller supplies the source revision. Keep generation settings alongside the request when reproducing a result. Step 1.7 verifies revisions and thread references, arranges arrival at the starting point and finalizes the plan. No UI, HTTP, database or encoder dependencies were added.

## Satin stitch generation

Step 1.5 adds [app/engines/satin_stitch](../backend/app/engines/satin_stitch). The [satin contract](SATIN_STITCH_ENGINE.md) maps two existing rail paths through ordered guide pairs, measures a midpoint path and samples alternating positions. The engine checks the complete traversal in a planar region through the private geometry adapter. It validates compensation and movement subdivision before publishing an immutable STITCH fragment. It reuses the running engine's status and diagnostic types. No graph, HTTP, storage or desktop services participate.

The caller chooses the spacing convention and supplies the source revision. The object retains its editable rails, parameters and underlay. Step 1.7 handles revision and thread checks, positioning and finalization.

## Tatami fill generation

Step 1.6 adds [app/engines/tatami_fill](../backend/app/engines/tatami_fill). The [fill contract](TATAMI_FILL_ENGINE.md) accepts a TATAMI_FILL object, a polygon, an explicitly closed path or disjoint polygons. The geometry engine validates and clips linearized components, including holes, on one shared grid. The fill engine distributes absolute STITCH targets within each permitted interval and checks the complete result against the effective component. Signed offsets use the geometry engine's polygon buffer.

Each row contains independent fragments with required starting positions and local traversal preferences. A consumer must establish positioning separately for every fragment. Options and measured results live outside project JSON.

## Stitch sequencing

Step 1.7 adds [app/engines/stitch_sequence](../backend/app/engines/stitch_sequence). It binds existing generator results to a validated design snapshot, retains visible layer and object order, and consumes Tatami fragments in stored traversal order. A shared grid or thread ID does not imply continuous sewing. Position changes between fragments use explicit JUMP commands. The default policy protects excluded space, disconnected components, uncertain common coverage and thread changes.

The [sequence contract](STITCH_SEQUENCE_ENGINE.md) produces a schema 1 finalized StitchPlan with one END. An independent replay checks the actual commands against the required positions, selected threads, source movements and attachment state. Command ranges, diagnostics and measurements remain transient. The pure backend API does not regenerate sources, optimize global order, encode machine files or interact with the desktop.

## Classic DST

The worker transfers the original snapshot back alongside its index. `prepare_dst` sends that buffer to the existing authenticated preview endpoint with kind `dst` or `dst-strict`. [Shared validation](../backend/app/engines/plan_review.py) checks plan state and references before [encoding](../backend/app/engines/dst.py). Python returns a report, thread sheet and verified bytes. Only the report reaches the UI. Rust holds the result for the current ticket. `discard_dst` invalidates that ticket and `save_dst` opens a Windows picker before committing the selected file. No webview filesystem permission or backend write path is needed. See [DST export](DST_EXPORT.md).

## Module boundaries

Add services and engines only when a step needs them. Application services orchestrate operations. Domain and computational modules never depend on FastAPI, webviews or SQLite. Modules 04 and 05 have their Phase 01 implementations. Module 07 supports running, satin and Tatami stitches. Module 13 supports classic DST. The other rows describe planned work.

| Module | Input and responsibility | Output | Dependencies |
| --- | --- | --- | --- |
| 01 Design Engine | Apply edits to a design revision | New revision and reversible changes | Data model, geometry |
| 02 Image Processing Engine | Prepare source raster and scale | Derived image, masks and transform | Raster adapters |
| 03 Vectorization Engine | Trace prepared masks | Scaled outlines and regions | Image outputs, geometry |
| 04 Computational Geometry Engine | Operate on curves, regions and transforms | Measurements, intersections and paths | Math and unit conventions |
| 05 Embroidery Data Model | Express design intent and validate invariants | Typed editable state and separate derived contracts | Units and primitive values |
| 06 Automatic Digitizing Engine | Analyze shapes and constraints | Editable digitizing proposals | Geometry, model, fabric and machine profiles |
| 07 Stitch Generation Engine | Sample digitized objects with settings | Deterministic stitch blocks | Model, geometry, fabric parameters |
| 08 Fabric Intelligence Engine | Interpret material, thread and design settings | Compensation and density recommendations | Versioned fabric profiles, measurements |
| 09 Stitch Path Optimization Engine | Order blocks under sequencing constraints | Ordered sequence and travel decisions | Geometry, machine limits, model |
| 10 Quality Control Engine | Inspect a revision or sequence against constraints | Located findings and proposed fixes | Geometry, fabric and machine rules |
| 11 Simulation Engine | Interpret a sequence and material settings | Playback states and visual geometry | Sequence contracts, rendering adapters |
| 12 Machine File Import Engine | Decode bytes according to public format rules | Normalized machine events and loss report | Format adapters, units, profiles |
| 13 Machine File Export Engine | Encode validated events for a target | Quantized bytes and diagnostics | Format adapters and machine profiles, independent of generation |
| 14 Machine Profile Engine | Validate machine and hoop configuration | Versioned limits and capabilities | Profile definitions |
| 15 Advanced Embroidery Engine | Plan specialty techniques | Editable technique settings and plans | Model, geometry, material and machine constraints |
| 16 AI Assistance Engine | Evaluate opt-in design context | Reviewable suggestions | Local inference adapter and model contracts |
| 17 Production Management Engine | Track approved revisions, quantities and jobs | Production records and reports | Application services, persistence and profiles |
| 18 Project Persistence Engine | Save or restore revisioned assets and settings | Reproducible project snapshots and migration diagnostics | Model contracts, storage adapters |

Keep import and export independent of each other. Machine events may lack design intent. Never assume a decoded sequence reconstructs original editable shapes.
