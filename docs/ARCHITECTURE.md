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

### Preview and source transforms

The authenticated POST `/api/v1/preview/{kind}` accepts motif, hole, line, project, transform, path and layers requests through `stitch_preview`. A Tauri blocking task copies the local session under the supervisor mutex and releases it before the HTTP call. The frontend sends selected bytes without a filesystem path. Python loads native geometry modules before starting the blocking stdin watcher on Windows. Preview assembly runs on a worker thread with one active build at a time.

[app/preview.py](../backend/app/preview.py) uses the generators and sequencer for examples and the existing project codec for imports. [The viewer](STITCH_VISUALIZATION.md) indexes the response once in a web worker. Local prefix state drives Canvas 2D, the inspector and playback. No new database tables, file writes or per-frame IPC.

The [interactive canvas](STITCH_VISUALIZATION.md#interactive-design-canvas) consumes optional validated outlines from that same response. The worker indexes visible source paths separately from the command prefix. SVG projects the full source through the Canvas camera. Pointer feedback, zoom and mode changes remain local. The original preview bytes stay available to the existing export flow.

Step 2.4 supplies the example design and generation profile alongside the plan. Eligible outlines carry object IDs, fill semantics and exact path bounds. A confirmed edit sends that source, base revision, selected IDs and a single affine matrix in millimeters. [Python](../backend/app/transforms.py) validates eligibility and transforms immutable objects. A no-op returns an empty response. A changed design goes through generation, sequencing, plan review and worker validation before React replaces the current design, replay index and export buffer together. Canceled and superseded requests cannot publish results. The server keeps no edit session.

Step 2.5 starts an empty design locally at revision zero. Only a completed drawing or node edit sends a `path` request. Its target is either a new Running object's layer, thread and pitch, or an existing Running or Triple Running ID. Python validates the source, explicit vector segments, target permissions and revision, then reuses the same regeneration transaction. New designs receive their first exportable snapshot only after a successful response.

Step 2.6 maps canvas gestures and inspector values to the same millimeter geometry in [shapes.ts](../frontend/src/viewer/shapes.ts). Shape parameters stay in the editor. The Pen serializer emits a single ordinary vector path for the existing regeneration transaction. On success, selection uses the appended object's ID from the returned layer. Cancellation and rejection discard the shape preview and retain the committed replay and DST snapshot.

Step 2.7 adds a `layers` edit to the authenticated preview boundary. [Layer edits](../backend/app/layers.py) validate revision, IDs, locks and destination before replacing the ordered collections in one revised design. A visible result follows the existing generator and sequence review. An empty or fully hidden result returns only the validated edit source. The worker builds a planless replay and discards the export buffer. Read-only imports carry a compact hierarchy for inspection without an edit source. The project codec, storage and DST format are unchanged.

Step 2.8 adds a `properties` transaction to that same boundary. The [Properties panel](../frontend/src/viewer/PropertiesPanel.tsx) keeps a draft for the current revision and selection. [Property edits](../backend/app/properties.py) match visible, unlocked IDs, apply only supplied settings and revalidate the concrete parameter model. An omitted field retains its value. An explicit null disables split or stagger. The transient outline target advertises fill eligibility after a polygon check. Python checks again before inserting a new fill. The existing profile generates all visible results at the new revision for one sequence and plan review. Selection counts use the replay's cumulative STITCH counts at the half-open SOURCE range boundaries.

Step 2.9 routes `threads` through the same authenticated preview and revision checks. [Palette edits](../backend/app/threads.py) validate the active ID, requested operation, references and permissions against the entire source. Color, metadata and assignment changes replace one validated design. A blank or all-hidden design still returns its palette and source without an export snapshot. The [Threads panel](../frontend/src/viewer/ThreadsPanel.tsx) derives usage from the full hierarchy and sewing blocks from indexed plan transitions. The drawing choice and playback highlight are local. The existing sequencer, UTF-8 thread sheet, project codec and classic DST encoder remain unchanged.

Step 2.10 keeps a bounded [timeline](../frontend/src/viewer/history.ts) alongside the current loaded document. One transaction publishes a validated replay, matching export snapshot and history cursor together. A restore posts a previously accepted `EditSource` to the authenticated `restore` preview route. It uses the same generation, sequencing, validation and worker indexing as edits, preserving the saved revision. Empty or fully hidden designs keep their editable source without an export buffer. The restore request allows up to 16 MiB to accommodate the existing preview response budget.

The viewer pauses playback and blocks new edits and export while restoring. Cancellation and replacement invalidate the operation token. The old cursor and branch survive a failed request. Before publishing a restore, the viewer checks the session, token, design ID, revision and returned source tree. Export review remains modal and closing it discards its native ticket. The next review prepares fresh bytes from the current snapshot.

Step 2.11 keeps guides and precision settings on the session-keyed canvas surface. A measured viewport inside the ruler margins supplies fractional CSS dimensions to the existing camera. [Precision geometry](../frontend/src/viewer/precision.ts) caches visible object targets by source and selection geometry. The pointer handler resolves snap candidates in model space before updating local drawing or transform previews. Only completed edits enter the normal transaction, regeneration and history paths.

Step 2.12 uses the existing authenticated path and property transactions. The [digitizing tools](../frontend/src/viewer/useDigitize.ts) retain point, rail and direction drafts in the viewer. [Path edits](../backend/app/transforms.py) validate the requested object type, drawing context and traversal. Manual coordinates enter the [sequencer](STITCH_SEQUENCE_ENGINE.md) as a single fragment bound to the current object, revision and thread. Satin uses the existing column generator and Tatami direction sends only the angle. The display reads actual start and end positions from source command ranges.

### Project files

Step 2.13 adds `open_project`, `write_project`, `release_project` and `recovery_files` in [Rust](../frontend/src-tauri/src/projects.rs). The main window listens for close requests and can destroy itself after the guard. No general filesystem permission is granted. Native dialogs and app-local storage resolve paths. The authenticated `workspace` and `serialize` preview operations call [the workspace codec](../backend/app/workspace.py) without passing filenames to Python. Rust returns a display name, embroidery preview and any embedded reference on open. Schema 1 goes through the existing `project` operation.

The [document queue](../frontend/src/viewer/projectFiles.ts) serializes autosave, explicit save and retirement. The worker must accept the replacement before the viewer resets history or releases the old binding. Clean state compares the embroidery source and embedded reference against the last successful explicit write or the initial state for ordinary opens. Undo back to that state retires an outstanding reference draft, including a queued removal. A recovered document starts unsaved. See [workflow and limits](STITCH_VISUALIZATION.md#editable-projects-and-recovery).

Step 2.14 uses a [typed shortcut registry](../frontend/src/viewer/shortcuts.ts) for the active screen. Components register available callbacks during layout and retire them on replacement or unmount. A single window dispatcher resolves focus, selection, modifiers, repeat and Escape priority. The [reference](../frontend/src/viewer/KeyboardShortcuts.tsx) and toolbar hints read the registry. File operations, history, draft submission and export retain their existing validation boundaries.

### Raster references

The parameterless [import_reference](../frontend/src-tauri/src/reference.rs) command uses a window-owned Open dialog. One blocking task at a time reads a capped local file and calls the [offline decoder](../frontend/src-tauri/src/raster.rs). It takes bytes, validates the format and dimensions, applies EXIF orientation and returns full-resolution pixels. A separate function creates the bounded display image. No image path reaches React, and no image data goes through HTTP or SQLite.

Cancellation returns an empty response. A successful binary response contains four little-endian u32 values (oriented width and height, preview width and height), RGBA8 pixels and unchanged encoded source bytes. [The frontend reader](../frontend/src/viewer/reference.ts) validates sizes before creating a bitmap and a separate original Blob. [The session owner](../frontend/src/viewer/useReference.ts) retires pending results on cancel, history changes, project switching or unmount. Surface projects the image's top left through the existing Y-up camera and redraws the bitmap before replay when the cached prefix is invalidated.

Step 3.2 adds [version 2 framing](STITCH_VISUALIZATION.md#file-format) in [Rust](../frontend/src-tauri/src/portable.rs). The project queue captures the committed reference separately from the immutable embroidery snapshot. The native writer validates the image, computes its checksum, appends the canonical workspace and checks the final byte length before invoking the existing atomic save path. On open the response includes the placement header and an import packet before the embroidery preview. Only the latter goes to the replay worker and DST pipeline. The old document remains active until both image and embroidery validation succeed.

Step 3.3 keeps the image draft separate from the committed reference. [Image geometry](../frontend/src/viewer/imageGeometry.ts) maps oriented source pixel edges to millimeters relative to the visible center. Signed local scales account for reflection and the downward pixel Y axis. The inverse undoes rotation before dividing by those scales. Painting converts the source rectangle to fractional preview coordinates; handles and Fit use the same transformed corners and CSS camera. Only Canvas backing pixels use device scaling. Each crop maps its new midpoint through the previous transform and preserves both scales. Apply checks any increase in framing size, then reuses the existing reference transaction. The embroidery snapshot and replay remain shared.

Step 3.4 adds [offline enhancement](../frontend/src-tauri/src/enhance.rs). `enhance_reference` receives the immutable original and validated crop/settings over binary IPC. It acquires the existing decoder lock on a blocking thread and decodes with EXIF orientation once per request. `render` accepts an oriented image and returns full-resolution RGBA8 with `edge=None`, or an area-reduced crop for display. The desktop requests a maximum edge of 1,536 px. A processed bitmap fills the same visible rectangle through the existing camera. The unmodified bitmap remains available for comparison.

Step 3.5 applies [noise reduction](STITCH_VISUALIZATION.md#noise-reduction) before enhancement. Separate rolling windows hold up to three rows of source pixels and three rows of tone-adjusted pixels. Both filters clip at the crop. Display reduction follows sharpening. The version 5 header is 122 bytes and the project limit remains 16 MiB.

Step 3.6 inserts [background removal](STITCH_VISUALIZATION.md#background-removal) between sharpening and display reduction. The viewer inverts its camera and placement to locate the oriented pixel. Rust returns a reduced bitmap plus the full-resolution swatch and removed count. The editor waits for the current result before accepting a pick or applying an active mask. The single native cache holds up to 8 MiB of source, 32 MiB of processed crop and 9 MiB of unmasked preview. A mask can temporarily need another 32 MiB for RGBA and up to 32 MiB for traversal. These bounds exclude IPC, decoder, display and other working buffers. Only compact settings enter version 6 (128-byte header).

Step 3.7 runs [color quantization](STITCH_VISUALIZATION.md#color-quantization) on a private copy of the full crop after optional removal. The same cache now retains up to 32 MiB of masked RGBA keyed by the point, mode and tolerance within the source, crop and upstream settings entry. A new mask replaces the old one. The temporary quantization copy uses up to 32 MiB. The preview response adds a count byte and up to 32 sorted RGB triples after any mask metadata. Only the maximum color count enters version 7 (129-byte header). The reference key and size check cover the setting. History and recovery continue to share the existing embroidery source.

Step 3.8 adds [color separation](STITCH_VISUALIZATION.md#color-separation) after quantization. Rust caches the sorted palette, pixel counts and one index byte per crop pixel (up to 8 MiB). Source, crop, enhancement, mask, color limit or [color rule](DECISIONS.md#055--keep-different-colors-apart) changes invalidate the assignments. Visibility and Solo changes reuse them. Each render starts from the upstream RGBA, applies the assigned RGB, clears hidden alpha and reduces the result for display. The preview response appends one little-endian u32 count per palette entry after the RGB triples and before the bitmap. The bounded editor cache retains the draft during Solo. Only hidden RGB values affect the reference key and version 8 header (133–226 bytes).

Step 3.9 adds [minimum color width](STITCH_VISUALIZATION.md#minimum-color-width) in [thin.rs](../frontend/src-tauri/src/thin.rs), between quantization and separation. It works on the cached label plane only and knows nothing about images, the UI or files. Two linear passes find the pixels covered by a uniform square. A breadth-first pass then recolors the rest one ring at a time. Temporary memory is one state byte per pixel plus 4–8 bytes per pixel in the current ring, at most tens of MiB. A width change repeats quantization and reuses the denoised and masked crops. When the setting is on, the preview response adds two little-endian u32 totals, changed and left, after the color counts. The width joins the reference key and the version 9 header (131–227 bytes).

Step 4.1 adds [Trace color](STITCH_VISUALIZATION.md#trace-color). [trace.rs](../frontend/src-tauri/src/trace.rs) receives a label plane, a width, one label and a pixel size. It knows nothing about images, placement, the UI or files. Linear passes find the connected areas and their boundaries on whole pixel edges. Simplification measures distances in millimeters. Its crossing and side tests use exact integer arithmetic. `trace_reference` reuses the cached labels of the preview, so a changed trace setting repeats no earlier operation. The binary response holds little-endian u32 totals (areas, ignored areas, repaired sections, left-out faint pixels, filled holes), then the ring lengths of each area with its outer boundary first, then all corners as u16 pairs relative to the crop. [trace.ts](../frontend/src/viewer/trace.ts) checks it and maps the corners to millimeters with the placement that also draws the image. [useTrace.ts](../frontend/src/viewer/useTrace.ts) ties every result to its request and never touches the document, the history or the image draft.

[Preview ownership](../frontend/src/viewer/useEnhancement.ts) is local to the document. Draft changes debounce for 90 ms. Only one request runs at a time per viewer. Superseded work is skipped before dispatch or discarded on return. Placement, zoom and opacity are independent of the preview key. At most three derived bitmaps (committed, draft and noise bypass, each ≤9 MiB RGBA8) are retained separately from the existing history budget. Temporary decode, IPC and graphics allocations are additional. The saved reference key includes enhancement and noise settings. Undo, Redo, autosave and explicit saves reuse the same immutable embroidery snapshot.

The authenticated `workspace-size` operation measures the same version 1 serialization used on disk. It returns a byte count and never generates a plan. Under the preview lock Python keeps SHA-256 digests of the last 51 server-generated previews so unchanged snapshots can reuse that generation on save, even after a canceled load. Other supplied plans undergo deterministic regeneration and comparison. Open always validates the stored plan, and replaces it with the regenerated one if only the stitches differ. `saved_stitches` in that response triggers the viewer's warning and is never written to a file. Image-only history navigation changes the reference and cursor together, leaving the design revision, replay, source and export bytes in place.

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

The caller chooses the spacing convention and supplies the source revision. The object retains its editable rails, parameters and underlay. [underlay.py](../backend/app/engines/satin_stitch/underlay.py) turns the underlay layers into a separate pass on the same guided sections, and the sequencer keeps it apart with its own UNDERLAY role. Step 1.7 handles revision and thread checks, positioning and finalization.

## Tatami fill generation

Step 1.6 adds [app/engines/tatami_fill](../backend/app/engines/tatami_fill). The [fill contract](TATAMI_FILL_ENGINE.md) accepts a TATAMI_FILL object, a polygon, an explicitly closed path or disjoint polygons. The geometry engine validates and clips linearized components, including holes, on one shared grid. The fill engine distributes absolute STITCH targets within each permitted interval and checks the complete result against the effective component. Signed offsets use the geometry engine's polygon buffer.

[underlay.py](../backend/app/engines/tatami_fill/underlay.py) generates optional underlay runs from the regions before compensation. Lane sewing and its limits are shared with Satin in [engines/underlay.py](../backend/app/engines/underlay.py).

Each row contains independent fragments with required starting positions and local traversal preferences. A consumer must establish positioning separately for every fragment. Options and measured results live outside project JSON.

## Stitch sequencing

Step 1.7 adds [app/engines/stitch_sequence](../backend/app/engines/stitch_sequence). It binds existing generator results to a validated design snapshot, retains visible layer and object order, and consumes Tatami fragments in stored traversal order. A shared grid or thread ID does not imply continuous sewing. Position changes between fragments use explicit JUMP commands. The default policy protects excluded space, disconnected components, uncertain common coverage and thread changes.

The [sequence contract](STITCH_SEQUENCE_ENGINE.md) produces a schema 1 finalized StitchPlan with one END. An independent replay checks the actual commands against the required positions, selected threads, source movements and attachment state. Command ranges, diagnostics and measurements remain transient. The pure backend API does not regenerate sources, optimize global order, encode machine files or interact with the desktop.

## Classic DST

The worker transfers the original snapshot back alongside its index. `prepare_dst` sends that buffer to the existing authenticated preview endpoint with kind `dst` or `dst-strict`. [Shared validation](../backend/app/engines/plan_review.py) checks plan state and references before [encoding](../backend/app/engines/dst.py). Python returns a report, thread sheet and verified bytes. Only the report reaches the UI. Rust holds the result for the current ticket. `discard_dst` invalidates that ticket and `save_dst` opens a Windows picker before committing the selected file. No webview filesystem permission or backend write path is needed. See [DST export](DST_EXPORT.md).

## Module boundaries

Add services and engines only when a step needs them. Application services orchestrate operations. Domain and computational modules never depend on FastAPI, webviews or SQLite. Modules 04 and 05 have their Phase 01 implementations. Module 07 supports running, satin and Tatami stitches. Module 03 traces one color into a preview. Module 13 supports classic DST. The other rows describe planned work.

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
