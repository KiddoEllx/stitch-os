# Architecture decisions | Phase 01

## 001 · Local process ownership

Keep one repository and one application with a Python process owned by the Rust host. Use a narrow command for status. The native layer handles the backend session, startup and teardown. Python receives no credentials from disk. Private stdout is reserved for the handshake and stderr for structured logs. A loopback bind with port zero avoids selecting and releasing a port before use.

Use a 60-second startup bound for cold Windows imports, a four-second HTTP timeout, a one-second SQLite lock timeout and a four-second child exit grace period. A blocked request runs on a worker. The UI displays the last probe and provides manual refresh. No automatic polling or permanent background service.

## 002 · Storage and failures

Use standard-library SQLite without an ORM. The only persistent table is runtime metadata. A per-operation connection avoids cross-thread sharing. Check the actual schema using a read-only connection so a missing file does not pass. Report the backend and database separately. Retry after a degraded probe re-runs initialization. Application errors are logged locally with a generic API response.

## 003 · Versioning, installs and offline use

Version 0.1.0 is the foundation release identifier. Frontend package, Cargo manifest and Python project versions are synchronized by a test. Tauri inherits Cargo's version. The bridge rejects a response from an incompatible version. Keep package-lock.json, Cargo.lock and requirements.lock under version control. Python development dependencies are included in the lock for a single reproducible local environment.

After a dependency change, resolve in a clean environment, check peer and interpreter compatibility, regenerate the affected lock and run all affected suites. Use pip freeze only from the dedicated environment. Review license changes. The [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/), [Vite setup](https://v2.tauri.app/start/frontend/vite/), [Vite requirements](https://vite.dev/guide/), [Tailwind plugin](https://tailwindcss.com/docs/installation/using-vite), [Vitest requirements](https://vitest.dev/guide/) and [FastAPI version guidance](https://fastapi.tiangolo.com/deployment/versions/) informed the selection. Use the supported MSVC setup on new Windows machines. A workspace-only GNU toolchain enables local testing where MSVC is missing.

## 004 · License review

The installed Python distribution metadata, npm lock entries and locally downloaded Windows Cargo manifests were inspected. Direct components include MIT (React, Zustand, Vite, Tailwind, FastAPI, Pydantic, Pytest, Ruff), Apache-2.0 (TypeScript), ISC (Lucide), BSD-3-Clause (Uvicorn and HTTPX), and MIT or Apache-2.0 (Tauri, Serde and ureq). Preserve bundled notices, including those for icons. Transitive metadata includes BSD, ISC, MPL-2.0, Unicode-3.0, Zlib, Python, BlueOak and Creative Commons terms. Keep unmodified dependency notices and review applicable attribution and source obligations before redistribution.

This is a development inventory. The local GNU toolchain, SDKs, Python runtime and WebView2 are separate tools. Do not ship the ignored tool directories. Audit actual distributed binaries and all platform-specific packages again during packaging. No heavy future engine libraries are installed.

## 005 · Physical values and editable intent

Step 1.2 explicitly requires degrees. This supersedes the earlier radians convention for stored values. Use degrees for domain fields and JSON and convert only inside future math adapters. Preserve hoop-centered axes and binary64 millimeters. Require canonical angles and explicit closure so invalid input cannot be silently repaired. A closing curve needs an explicit final segment. A closed polyline uses an implicit straight closing edge.

## 006 · Validated snapshots

Use the installed Pydantic 2 library with frozen models, immutable sequences and scalar metadata. Collection positions alone define order. The parameter tag is authoritative for stitch type. A manual object's path lives in its parameters. The palette owns thread details, allowing multiple threads of identical RGB. A design revision increments independently of plan production. The project resolves all thread references and can retain a stale but still referentially valid plan.

## 007 · Project interchange

Use independent integer project and plan schema versions, initially 1. The desktop version stays 0.1.0. Revalidate before serialization because unchecked Python copies can bypass construction. Reject unknown fields, duplicate JSON keys and timestamps finer than microseconds. Schema migrations will require explicit version-by-version adapters. The [domain reference](EMBROIDERY_DATA_MODEL.md) documents the contract and its limits. No application dependencies or lockfiles changed.

## 008 · Planar geometry and licensing

Use [Shapely 2.1.2](https://pypi.org/project/shapely/2.1.2/) for polygon topology, overlays, linear clipping, simplification and offsets. It requires Python 3.10+, NumPy 1.21+ and GEOS 3.9+. The CPython 3.11 Windows x64 wheel installed here includes GEOS 3.13.1. [NumPy 2.3.5](https://pypi.org/project/numpy/2.3.5/) supports this Python 3.11 environment and is locked as Shapely's dependency. The engine does not need a second public array representation. The benchmark reads the installed NumPy version.

Shapely and [NumPy](https://numpy.org/doc/stable/license.html) use BSD terms. [GEOS](https://libgeos.org/) uses the LGPL. Keep notices, inspect bundled numerical library licenses and review source availability and replacement requirements before redistributing the binaries. The Windows installation uses wheels, with no separate GEOS service or runtime downloads.

## 009 · Geometry precision and representation

Preserve schema 1 and handle its minimum vertex separation explicitly. Use binary64 and physical error bounds for constructive curve approximations. Keep exact rational signs for scalar line predicates on represented inputs. GEOS works on validated linearized boundaries with no grid snapping or implicit repair. Polygon results retain every representable region with deterministic winding, start and order. Reject unrepresentable details explicitly. Scanline results remain independent directed intervals, with no cross-gap linking.

Use iterative De Casteljau subdivision with separate deviation and cumulative length budgets. A local complex pair holds two temporary binary64 coordinates in the hot loop. Public results remain domain values. Benchmarks and safety limits are documented in the [engine reference](GEOMETRY_ENGINE.md).

## 010 · Running stitch fragments

Generate one directed object at a time. Keep the initial position separate from absolute STITCH targets. Repeat each accepted movement an odd number of times in alternating directions. Retain the existing target and repeat fields. [Generation options](RUNNING_STITCH_ENGINE.md) are frozen request values. They require no schema migration. Do not add positioning, trim, color or termination commands. A future sequence engine owns those decisions.

## 011 · Stitch accuracy and quality

Reserve a separate allowance for path flattening. Bound each resulting chord using every intervening vertex and recheck after local redistribution. Identify corners at authored junctions by occurrence and one-sided direction. Reject ambiguous entry choices. Keep maximum movement and geometric deviation hard, with minimum movement a preference unless strict mode is selected. Fail atomically on unresolved constraints or work limits.

## 012 · Satin spacing and command ownership

Preserve the existing schema 1 per-pass meaning of spacing_mm. The request-only SAME_SIDE option uses half the supplied pitch per alternating pass. SplitSettings remains the single switch for subdivision. Pull compensation is signed per side. Underlay settings are preserved and produce no extra commands here. Callers retain options separately for regeneration. Existing projects and plans need no migration.

## 013 · Satin correspondence and containment

Use ordered rail distances and explicit guides to define a piecewise affine map. Merge the rail breakpoints to measure a midpoint reference path. Validate local orientation, rail simplicity, hole topology and whole needle movements on the linearized ribbon. Incompatible constraints fail atomically. The [satin reference](SATIN_STITCH_ENGINE.md) distinguishes geometric spacing warnings from hard limits. These computations provide no guarantee of physical coverage.

## 014 · Tatami placement and identity

Use one signed integer row grid across all components. Sample each clipped interval in the positive geometric direction, then reverse the positions and interval order according to the traversal preference. Keep each fragment's start outside its commands and preserve the original interval identifier. A future sequence engine owns positioning. Reuse schema 1 Stagger and keep generation options transient.

## 015 · Fill topology and hard limits

Reject overlapping or touching source regions. Callers can explicitly union them in the geometry engine. Use a signed mitered offset for nonzero compensation and expose the complete effective polygon collection. Warn on topology changes and missing coverage. Enforce row, interval and movement budgets before expansion and validate full represented lines. The [fill reference](TATAMI_FILL_ENGINE.md) documents numerical limits and coverage assumptions.

## 016 · Authoritative generated movements

The [sequence engine](STITCH_SEQUENCE_ENGINE.md) consumes previously generated fragments in design order. Explicit binding supplies missing object, revision and thread identity without overwriting conflicting data. Keep Tatami row and fragment order, including reversed rows. Never recreate a fragment with inferred options. Use transient half-open command ranges to distinguish copied stitches from anchors and controls while preserving plan schema 1.

## 017 · Travel and verification

Start detached, by default at the first usable start with its thread selected. Require exact arrival. Reject distinct points within schema coincidence tolerance instead of moving the start of an original stitch. Check complete travel against the effective component. Treat unknown inter-object coverage conservatively. Consolidate trim reasons and test the inclusive threshold on the full gap. Keep anchoring opt-in. Independently replay the finalized commands before publication and reject empty or inconsistent sequences atomically.

## 018 · Preview authority and isolation

Read a finalized, current schema 1 plan and its palette once per load. Generated examples retain sequencer diagnostics and ranges. A saved plan can be checked for structural and command consistency without guessing the original transient policy. Only the original sources and policy permit a full Step 1.7 audit. Keep project bytes on the existing authenticated channel and never grant the preview service filesystem access to user paths.

## 019 · Local replay and display

Index command prefixes in a web worker and use the applied count as the sole cursor. Pause on the first STOP in each elapsed interval. Extend the canvas for forward movement and redraw the prefix when seeking backward or changing the projection or layers. Render jumps separately and preserve thread identity by ID. The [viewer](STITCH_VISUALIZATION.md) depicts logical attachment only.

## 020 · Explicit classic DST

Use a local Python writer to retain each source penetration and expose expansion ranges. Quantize absolute targets relative to the start. Block ambiguous STOP, collapsed sewing and overlong stitches. Make three-jump trimming explicit and optional through strict rejection. The [profile](DST_EXPORT.md) defines ST, CO, dimensions, independent validation and equipment limitations. The development-only pyembroidery 1.5.1 wheel supports Python 3.11 and ships an MIT license. Its reader is independent of the writer and requires disabling trim inference and clipping for raw comparisons.

## 021 · Native destination ownership

Keep prepared bytes immutable in the host and bind the reviewed result to a per-preparation ticket. Closing, changing policy or replacing the project invalidates prior work. Use windows-sys 0.61.2 from the existing lock with the common-dialog feature. Its Rust 1.71 minimum is compatible with this checkout and its license is MIT or Apache-2.0. Windows confirms replacement and Rust stages the write in the selected directory. A separate UTF-8 sheet carries ordered thread details outside classic DST.

## 022 · Phase 01 movement fidelity

Replay the persisted plan through the native viewer and decode the saved bytes independently. Keep desktop instrumentation in the test harness. Use an isolated decimal context for DST target subtraction so the caller's precision and the scale of a tiny origin cannot change a half-step decision. Preserve the schema, documented rounding rule and existing file profile. See the [Phase 01 review](PHASE_01_E2E_REPORT.md).

## 023 · Shared desktop controls and thread identity

Use one [graphite theme](DESIGN_SYSTEM.md) in the existing Tailwind CSS entry point. Retain native form fields, dialog modality, keyboard handling and the Windows picker. Use cobalt for actions and selection, with text or shape cues for state. The active thread follows the command cursor. Highlighting is a separate toggle that can remain on a different thread. Keep surface colors in CSS and thread RGB in the plan. No dependency, permission, data model or encoder change is needed.

## 024 · Inspector preferences

Store only the requested width and desktop collapse flag in WebView local storage under `stitch-os.viewer.inspector`. Apply window limits when displaying the panel and keep temporary narrow visibility in memory. An automatic resize never writes preferences. Invalid storage falls back to defaults and failed writes leave the controls usable. The [workspace](STITCH_VISUALIZATION.md#workspace-layout) keeps the same canvas and replay index across layout changes. Project JSON and export snapshots remain unchanged.

## 025 · Read-only source outlines

Project visible source paths and thread references into the existing validated preview. The worker caches path data in millimeters. A pointer-transparent SVG layer can show the complete design while Canvas 2D incrementally paints the stitch prefix. Both share a camera in fractional CSS pixels. Only the Canvas backing dimensions round to whole device pixels. The stored schema, generation inputs and DST encoder remain independent of display mode.

## 026 · Regenerate workspace examples as one revision

Only the built-in designs carry a known generation and sequencing profile. Schema 1 imports retain their original plan for viewing and export because the format omits transient settings. Keep edits in memory and ask before replacing unsaved work. During a gesture, project a matrix over the committed source and suppress stitch display and export. On confirmation, regenerate all visible objects so every generator result carries the same revision. This costs a full rebuild for each accepted example edit and keeps the existing sequence validation intact. Keep the last valid snapshot until the new one passes review. The project codec, physical stitch settings and DST encoder remain unchanged.

## 027 · Editable Running paths

Extend the known workspace profile to blank designs with one unlocked layer, a turquoise palette entry and no stitch plan. Draw in millimeters. Each anchor owns its incoming and outgoing handles, including the first anchor at a closed seam. Keep handle linkage in the current editing session. Convert quadratic segments exactly to cubics on edit. Use De Casteljau subdivision to insert nodes and send explicit source segments to Python on confirmation. The Running engine retains control over sampling and stitch generation. Closed paths stay Running outlines. Schema 1 imports retain the limitations in decision 026.

## 028 · Shape construction

Treat shapes as a way to create editable paths. Store straight edges as lines and each quarter arc as a cubic with tangent handles scaled by `4/3 × tan(π/8)` along the corresponding radius. This approximates circular and elliptical arcs. Merge touching tangencies at the radius limit, including the closed seam. The Moroccan preset uses the outline of two equal squares rotated 45° apart. Once created, the object has ordinary nodes and no parametric constraints. The existing Running profile owns pitch, corner preservation and sequencing.

## 029 · Layer order and visibility

Use the design's layer and object tuples as the sewing order. Address moves by stable IDs and the next remaining sibling. Collect moving objects in design order before inserting them, independent of selection order. Generate fresh IDs for duplicates and revalidate all copied data. Parent visibility and locks combine with child flags without overwriting them. Keep drawing destination, row expansion, selection and drag markers local. A committed design edit rebuilds the visible plan at the new revision, including for name and lock changes. If nothing is visible, keep only the editable source. Blank designs offer turquoise A and gold B so multiple thread blocks can be drawn without palette editing.

## 030 · Session stitch settings

Keep sparse drafts in the inspector and validate the whole selection in Python. Convert Satin same-side spacing to the existing per-pass setting by dividing by two. Keep Satin per-side compensation and Tatami boundary offset separate in mixed selections. Existing Triple Running paths retain their odd repeat counts. Switching from Running starts at three traversals. The workspace retains its 4 mm Tatami maximum and half-row phase. Let the engine choose balanced distribution for unstaggered rows and the global grid for staggered rows. An explicit Tatami copy uses the solid reference defaults and the outline thread. It gets a fresh ID and sews immediately before its original. A failed edit or unchanged patch retains the last snapshot and export bytes.

## 031 · Thread identity and protected uses

Keep palette entries distinct by ID even when their RGB channels match. Track the drawing thread and viewer highlight independently by ID, so removing an earlier unused entry cannot change either choice. New entries and duplicates append to the palette without changing assignments. The existing thread model remains authoritative for validated RGB and optional supplier details.

All references count toward usage and deletion protection. A shared edit includes hidden references and requires every use to be unlocked. When a lock prevents it, offer a new entry and move only the visible, unlocked uses to it in the same transaction. A selection assignment rejects the entire group if an ID is missing or protected. The initial plan thread and each COLOR_CHANGE define the displayed blocks and the ordered sheet. Classic DST only records change positions.

## 032 · Session history

Retain the complete workspace edit source for each successful transaction. Share equal JSON subtrees with the preceding state, including source geometry and unchanged generation settings. Exclude command arrays, replay indexes, export buffers and viewer controls. Limit the timeline to 51 states and a conservative 32 MiB of serialized UTF-8 sources counted before sharing. Drop the oldest states first when adding an edit. A baseline marker belongs only to the state created by opening a design. Eviction cannot make later edits clean.

Regenerate a chosen source at its recorded revision. Each request has an independent operation token and belongs to one viewer session. Only a successful matching response can move the cursor. Only a successful edit can replace the future. This permits repeated revisions after branching without accepting stale work. History is local to the current open design and is never persisted.

## 033 · Precision workspace

Keep guides, grid and snap choices local to the document view. The canvas and both rulers share the measured camera. Device scale affects the backing bitmap only. Compare distances in millimeters using CSS pixel tolerance divided by camera scale. Resolve equal distances by guide, visible object, then grid, with stable IDs breaking ties within each group. Locked visible artwork remains a reference. Exclude every moving object from its own targets. Apply one correction to the translated group or intersect the constrained handle trajectory with eligible targets. Guide operations never enter document transactions.

## 034 · Manual digitizing

Use the existing MANUAL positions as one direct sequence fragment. Reject consecutive duplicates, retain returns and leave quantization and per-axis limits to DST preflight. Satin rungs are directed line segments belonging to the column. Project edits onto the opposite rails and validate correspondence with the Satin engine. The existing PASS setting of 0.25 mm represents 0.5 mm same-side spacing. New columns use a 7 mm maximum, zero compensation, no split and inactive underlay.

Store traversal through authored path order, rail order and existing closed-path entry and exit fields. Keep seams on Running anchors. The markers follow validated source ranges, so they include the effect of Satin sampling. Direction dragging sends only the Tatami angle. All edits share the validated session history and export guards.

## 035 · Editable project boundary and recovery

Keep the schema 1 project codec intact. Its files do not specify how to regenerate. Use a separate `.stitchos` envelope for `workspace-v1` source, the profile's complete generator and sequencing options and a checked plan. Reject missing fields, unsupported profiles and options, and any disagreement with deterministic regeneration (opening now warns instead, see decision 050). This adds work on save and open, but catches stale instructions even at the same revision. Blank and hidden sources have a null plan.

Rust owns user-selected destinations, the exact bytes last read or written, and UUID-based local recovery files. Compare the destination after flushing a sibling temporary file. Hold the existing file's lock through replacement and publish the new binding only after success. An exclusive sibling lock prevents another running desktop from claiming a live draft. Windows removes the lock on process termination. React keeps a saved source independent of timeline eviction. Queue immutable committed snapshots per session and drain outstanding writes before deleting a draft. Recovery grants no original destination. The dashboard offers each retained copy at launch.

## 036 · Keyboard dispatch

Keep shortcuts inside the active WebView. Match `KeyboardEvent.key` so letters follow the displayed layout. Check overlapping bindings across focus and selection contexts when loading the registry. Accept only one mounted owner per command. Resolve Escape through the active interaction stack, with native dialogs and local field edits taking precedence. Leave handled events to their existing owner. The Windows host defines no application menu accelerators or global hotkeys. Future menus must share the same dispatch path to avoid duplicate execution.

## 037 · Session raster references

Use Rust `image` 0.25.10 (MIT or Apache-2.0; Rust 1.88+, checked with 1.101) with only PNG and JPEG enabled. The locked additions offer permissive MIT or Apache-2.0 terms. This reuses the locked PNG codec and keeps file selection and bounded decoding in a single native task. Decode by content and apply orientation once before downsampling. Sending raw preview pixels avoids a second metadata interpretation in WebView2. Keep the original bytes in a separate immutable Blob for the active session. Explicit millimeter width sets scale independently of file or monitor DPI. Image changes affect only view state. The document and machine formats stay unchanged.

## 038 · Portable reference images

Keep embedding opt-in because original image metadata can disclose location. Use a fixed 52-byte versioned prefix, the original bytes and the existing version 1 workspace. This keeps the size calculation exact, avoids base64 expansion and preserves existing image-free files. Rust validates the asset before opening or writing, including hidden references. The already locked `crc32fast` 1.5.6 (MIT or Apache-2.0, Rust 1.63+) provides accidental corruption detection. This checksum provides no authentication. Recovery uses the same representation.

Use the immutable original's SHA-256 identity plus placement and visibility to compare the reference against the saved state. Share original Blobs and display bitmaps across history states. Bound retained asset and source bytes together, with a separate preview budget large enough for two full-size previews during replacement. Release unreachable bitmaps on eviction, branching and close. A session-only image remains local to the viewer. It cannot enter durable snapshots through an embroidery edit.

## 039 · Reversible image editing

Use integer crop edges in the EXIF-oriented source, independent physical dimensions, visible center, local reflection flags, angle and aspect lock. This keeps cropping independent of preview resolution and permits restoring hidden source areas at the current scale and rotation. Keep transform drafts out of history and autosave until Apply. Reset Crop restores the source extent; Reset Transform restores the default placement of the current crop.

Use version 3 only when parameters exceed version 2's representation. Its 28 extra bytes are covered by the CRC and the combined size limit. Retaining version 2 for ordinary placements preserves compatibility and avoids shrinking the available space in existing projects. A reader that only understands version 2 must reject version 3. Cropping is reversible and cannot redact private data.

## 040 · Source-resolution reference enhancement

Keep color and sharpening operations in Rust, separate from the window, file codec, HTTP and embroidery engines. Compute the cropped source once per render with a three-row buffer. A clipped, alpha-weighted 3 × 3 box keeps sharpening local and independent of zoom; area averaging with premultiplied colors prevents invisible pixels from coloring a reduced preview. Preserve normalized floating-point values through the final display conversion. Neutral views bypass the operation.

Store only the five binary64 settings in an additional 40 bytes when an embedded reference uses enhancement. Version 4 covers these bytes with the existing CRC and size check. Versions 2 and 3 retain their layout. Derive previews on demand instead of storing bitmap copies in history, snapshots or recovery. Show Original is temporary editor state.

## 041 · Noise reduction before enhancement

Filter the immutable oriented crop before tone and sharpening. The [two 3 × 3 filters](STITCH_VISUALIZATION.md#noise-reduction) share a three-row source window. Alpha weights prevent hidden colors from bleeding across edges. Zero strength follows the exact previous processing path. A temporary comparison can reuse the draft and one additional bounded preview.

Version 5 extends version 4 by two checksum-protected bytes for method and whole-percent strength. Preserve a selected method at 0% so it reopens as chosen. Off needs no extra fields. Only committed settings participate in history, dirty tracking, file size checks and recovery.

The first 8,388,608-pixel Windows run took tens of seconds per filtered preview. Use Cargo optimization level 2 for the application package in development, keeping debug assertions on. This costs development build time and can complicate stepping through optimized code. Dependency profiles, release settings, processing limits and output precision stay unchanged.

## 042 · Background removal from processed source pixels

Store the EXIF-oriented seed coordinates so crop changes can suspend and restore a pick and upstream edits can change its sampled color. Match against one RGBA8 seed after sharpening. Four-way traversal marks pixels transparent when queued, so every pixel enters the stack at most once. All Matching uses one scan. Apply the mask before display reduction.

Keep a single native cache entry under the image processing lock. Compare source bytes, crop and upstream settings exactly. This trades memory for reuse during repicks, tolerance edits and mode changes. Mask a private copy so a new pick can sample a previously removed pixel. Persist only the point, mode and tolerance in six checksum-protected bytes beyond version 5. Resetting removal lets the writer select the earliest compatible format again.

## 043 · Color quantization after masking

Build the palette from full-resolution RGBA8 after removal. Retain one masked crop alongside the existing unmasked pixels. Count changes can reuse both stages. Quantize a temporary copy so edits never alter the picker input or accumulate color loss. Only the limit travels in history and version 7. The palette and output pixels are derived on demand.

Use [weighted median cut](STITCH_VISUALIZATION.md#color-quantization) with 32,768 bins. A separate exact check preserves crops already within budget. When over budget, binning can merge near colors and return fewer colors than requested. Integer weights and exact weighted sums make the palette independent of scan order. Use full 8-bit distances for final mapping and omit dithering.

## 044 · Reference color visibility and temporary Solo

Separate the full-resolution quantized crop by exact RGB before display reduction. Store one palette index per pixel, reserving 255 for transparent pixels. A visible pixel belongs to exactly one layer. Combining all layers reproduces the quantized crop, including partial alpha. Counts measure pixels with nonzero alpha. Cached indices and counts never enter projects or history.

Save hidden RGB values in ascending order so a new palette order cannot hide an unrelated color. Preserve absent choices until the next visibility edit. Clearing quantization clears separation. Solo overrides visibility only in the current preview. Applying while Solo is active commits the eye choices. Version 8 adds one count byte and three bytes per hidden color. An empty selection of hidden colors needs no format upgrade.

## 045 · Automated tests instead of GitHub Pages

Remove the Pages workflow. It published the entire repository as a website without a root index page. Run the Python, frontend and Rust tests, static checks and the frontend build in separate GitHub Actions jobs for every push and pull request. Use Windows runners because Windows is the supported platform. Pin actions to commit SHAs, which need manual updates. The interactive desktop scripts remain local because they need an unlocked Windows session.

## 046 · Lock stitches as a second workspace profile

The sequencer supported ties, but the only editor profile left them off, so every design exported from the app had untied thread ends. Changing the `workspace-v1` options would make every existing `.stitchos` file fail, because opening compares the saved options and plan with a fresh regeneration (decision 035). Keep v1 frozen. Add `workspace-v2`, which differs only by `tie_in` and `tie_off`. A published profile never changes. A different tie length or strategy needs another profile.

New blank designs use v2. Built-in examples and existing files stay on v1, so their stitches and bytes never change without a user action. The profile is part of the source, so edits, history, recovery and saves carry it. One whole-design switch changes it as a normal revision. The viewer rolls back any edit that returns another profile. Keep strict_ties off so a segment with no room for a tie produces a visible warning instead of blocking the design. The DST encoder is unchanged and never adds ties.

`workspace_version` stays 1 because the structure is the same. Older builds reject v2 files as unsupported instead of opening them without ties. Holding strength on fabric is not verified.

## 047 · Minimum color width on quantized labels

After Step 3.8, hiding a color could leave a faint line. Separation was correct. The source JPEG has a blended edge one pixel wide. Background removal at a moderate tolerance keeps it and quantization assigns it to an unrelated color. A higher tolerance only helps next to the background, not between two kept colors, and Phase 04 would trace such slivers as shapes.

Clean the labels instead of the RGB pixels, so no new colors appear, and do it at full resolution before separation, so counts, visibility and later tracing agree. Use coverage by an N × N square instead of connected area, because a long thin line can have a large area. Take the nearest surviving color with palette order for ties, so scan order cannot change the result. Transparency blocks spreading, so colors never jump across a gap. Isolated specks stay and are counted instead of being deleted, because removing them would change transparency.

Keep it Off by default, because the rule cannot tell a blended edge from a thin line in the artwork. Offer 3, 5 and 7 only. Save it in version 9, which appends one byte to the version 8 fields and allows zero hidden colors. Files without the setting keep their exact bytes. Repeat quantization on a width change instead of caching a second label plane.

## 048 · Satin underlay as its own pass

Satin columns had underlay settings that sewed nothing (decision 012). Generate CENTER_RUN, EDGE_RUN and ZIGZAG in the Satin engine, because they need its guided sections, and return them apart from the top commands. The sequencer gives them the role UNDERLAY so counts, labels and replay can tell them from the top stitches. Reject TATAMI on Satin. Tatami underlay is a separate step.

Sew every layer out and back, or twice around a closed column. The pass then ends beside the first top penetration and needs no jump or trim. The cost is double coverage. Skip a whole layer that does not fit instead of sewing part of it, and warn.

Two requirements conflict when pull compensation is positive: underlay stays inside the uncompensated column, and it ends exactly where the top starts, which is then outside. Let only the arriving stitch leave the column, by at most the compensation.

Opening a file compares it with a full dump of the source. Add `inset_mm` as an optional field that is left out when unset, so existing files open and keep their bytes. Leave the generator and sequence options, both workspace profiles and `workspace_version` unchanged. The engine default of 0.5 mm is frozen for the same reason. Older builds reject files that contain `inset_mm`.

The starting values are guesses made without a machine. Keep None as the default, make each value editable per layer and show "Not tested on fabric" beside them, so a sew-out can correct them without code changes. No quality claim is made.

## 049 · Merge underlay lane points that are too close to sew

On curved columns with uneven rails, Edge run lanes contained points about 0.001 mm apart. Some turned sharply, so the running engine kept them as corners and sewed them. DST rejected these stitches, so the design could not be exported.

When a lane would sew a stitch shorter than 0.15 mm, merge its close points and generate it again. Try both directions, because a corner can fit from only one. Skip the layer with a warning if neither works. The limit sits just above the longest step that can round to a single 0.1 mm DST position on both axes.

Lanes without such stitches take the previous path and keep their plans, so their files open with identical bytes. Files that contain them no longer match regeneration and were refused under decision 035 when this was written. They now open with a warning, see decision 050. Almost all of these could not be exported before either. Merging every lane unconditionally was rejected because it would also refuse files that worked.

An edited closed Running outline keeps its sewing start. A start on an anchor moves with it. If that anchor is deleted, the start moves to the nearest remaining one. Before, the old coordinate was kept and the edit was refused.

## 050 · Open files whose stitches changed

Decision 035 refused a file when its saved plan differed from regeneration. Every engine correction could then lock people out of designs that were intact, as decision 049 did. The user chose to open such files with a warning.

The design in the file is authoritative. When the file is otherwise valid and only the stitches differ, open it with the regenerated plan. The viewer states both stitch counts until the message is dismissed or the project is saved. The file on disk changes only on an explicit save, and the document is not marked Unsaved because its design is unchanged.

Everything else still fails closed: invalid JSON, missing or unknown fields, unsupported profiles and options, a stale revision, unknown threads, a plan that is not finalized, and a plan present or absent against the visibility of the source. Saving keeps the strict comparison, so a snapshot with altered stitches cannot be written.

The comparison cannot tell an engine change from edited or damaged coordinates inside a well-formed plan. Both are replaced by stitches generated from the design. A design that the current engine cannot generate at all is still refused with the engine's reason.

A recovered document is always unsaved, so autosave used to replace its copy with the regenerated stitches within 1.2 seconds, without any edit. The next recovery then showed no warning. The copy already holds the same design, so the document queue now leaves it alone until the document moves to another history state. From the first successful autosave on, every state is written again, including an Undo back to the recovered one. This applies to all recovered copies, because rewriting an unchanged one protects nothing.

## 051 · Repository layout and license

Keep the `backend`, `frontend`, `scripts`, `tests` and `docs` layout. The Rust host finds Python relative to its own crate, and the desktop scripts call each other by fixed paths and need an interactive Windows session to verify. Moving them would add risk without a benefit.

Keep [development status](DEVELOPMENT_STATUS.md) short, because it is read before every change. Finished verification records go to the [log](history/VERIFICATION_LOG.md). Rules that outlive a step go to [INVARIANTS.md](INVARIANTS.md), which replaces `STATE.md`.

Check out text with LF through `.gitattributes`, because Prettier failed on files that Git had converted to CRLF. Exclude `.stitchos` and `.dst` from conversion, because tests compare their bytes.

License the source under MIT, as the owner chose. Anyone may reuse or sell it, and published copies keep that permission. Dependencies keep their own terms, so decision 004 still applies before distributing binaries.

There is no `.env.example`, because nothing loads `.env` files. The README lists the two optional variables.

## 052 · Tatami underlay as separate runs

Generate EDGE_RUN and TATAMI layers in the fill engine and reuse the UNDERLAY role of decision 048. Reject CENTER_RUN and ZIGZAG, which need the two rails of a column. Lane merging, limits and the 0.5 mm default inset move to a module that both engines share.

Satin underlay is one pass that ends at the top start, so nothing may come between them. A fill with holes or several regions cannot be covered by one run without sewing across a gap. Return separate runs and let the sequencer travel and trim between them as it does between rows. Replay therefore accepts travel between underlay runs that carry a region, and stays strict for Satin.

Sew the underlay of every region before the first row. The rows are ordered by scanline and already alternate between regions, so finishing one region at a time would change the top order that existing files hold.

Inset from the boundary before compensation, as for Satin. Underlay regions then have their own numbers, so an underlay run and a row are compared by whether their regions meet.

Start the plan at the first top stitch, as without underlay, and jump to the first run. DST positions are rounded from the start, so a start at the underlay would move every top stitch on that grid and could make a working design impossible to export. The cost is one jump.

Center the sparse rows in each area at the exact spacing. Aligning them to the shared grid of the top rows could leave a small area with a single row at its edge. Join neighboring rows with a sewn stitch only where it stays inside the inset.

Skip a layer per region rather than for the whole object, because one small region should not remove underlay from a large one. Warn when a part is left out.

The starting values of 3 mm length, 3 mm spacing and 0.5 mm inset are guesses made without a machine. None stays the default. No profile, option, schema field, encoder or dependency changes, and no quality claim is made.

## 053 · Report Fill parts that no underlay row reaches

Fill underlay centers one sparse grid on each area, so an arm narrower than the row spacing can lie between two rows. It then got no underlay and no warning. Warn instead of adding or moving rows, because saved files depend on those stitches. Diagnostics are recomputed on opening and never saved, so files, plans and DST keep their exact bytes.

Measure from everything sewn in the region rather than from the Fill rows alone, because Edge run supports such an arm. Measure inside the area, because a row in a neighboring arm does not support this one. Growing the sewn paths in steps of at most two insets never crosses a gap. At most eight steps are used, so with an inset below one sixteenth of the row spacing a very narrow gap can still be crossed.

One row spacing and 1 mm² are geometric limits, not fabric results. Reuse UNDERLAY_PARTIAL, which the Properties panel already shows.

## 054 · Phase 03 review and the palette defect

Hold Phase 04 until color quantization keeps clearly different colors apart. Tracing would start from the color areas, so two shapes in one color cannot be separated later. The [report](PHASE_03_E2E_REPORT.md#p3-1-color-quantization-merges-distinct-colors) has the steps and measurements.

Record the defect instead of fixing it in the review. The code follows decision 043, so the rule itself has to change. Files hold the color limit and hidden RGB values but no palette. A new rule would change saved version 7 to 9 projects and could show hidden colors again. That needs its own step with a decision on compatibility.

Keep the combined scenario as `reference.ps1 -Combined`, because the single steps never use all image edits on one image. It hides the color nearest to orange and does not require orange itself, so it passes with the defect. A correction should tighten that check.

Take older files from a local folder through `-Versions` and do not commit them in this review. They total about 1.3 MB, and choosing small ones is separate work.

## 055 · Keep different colors apart

Replace weighted median cut for new color limits. It splits groups by pixel count, so a large area takes several colors while small, clearly different shapes share one ([P3-1](PHASE_03_E2E_REPORT.md#p3-1-color-quantization-merges-distinct-colors)). Choose colors that are both common and far from the ones already chosen, then refine them with four averaging passes. The weight of a bin includes its neighbors, because noise spreads a flat color over several bins while blended edges stay thin. Distance counts more than weight, so a 20 × 20 px shape outranks the shades of a large area. The calculation uses integers only, so pixel order cannot change the result.

A minimum distance between colors was rejected. It avoids some shades in flat areas at high limits, but leaves a gray ramp with 14 colors instead of 32.

Saved projects hold a limit and hidden RGB values, not a palette. Changing the rule for them would change their look and show hidden colors again. Keep median cut frozen for versions 7 to 9 and let version 10 select the new rule. The version number alone carries the choice, so no field is needed beyond those of version 9. An older project moves to the new rule only when the user changes the limit or presses **Keep different colors apart**, as one undoable edit.

Storing the palette was rejected, because it would have to be rebuilt after every upstream edit and could then disagree with the image. Older builds refuse version 10 files instead of showing other colors.

## 056 · Trace one color in Rust on pixel edges

Trace in Rust, beside the color labels. They already sit in the native cache at full resolution, so a changed trace setting needs no decoding, filtering or transfer of up to 8 MB of labels to Python. The module takes a label plane and a pixel size and returns corners. It needs no window, HTTP or new dependency. Shapely could check polygons in Python but not find the boundaries of pixels. Objects in the domain model come from a later step, which can pass the corners to the geometry engine.

Keep corners on whole pixel edges, so every crossing and side test is exact in integers. Join pixels through their sides only. Where two parts of a boundary meet at a corner, split them, so every ring is simple and areas that touch at a corner stay separate. Curves and smoothing belong to Step 4.4.

Simplify each ring with Douglas–Peucker and measure distances in millimeters, because a pixel can be wider than it is high. Then look for crossings, turned rings, holes that left their area and a changed order around shared corners. Return corners to the affected sections until nothing is wrong. Exact outlines are always safe, so this normally ends. After 64 rounds the trace is refused. Refusing at the first conflict was rejected, because one thin gap would block a whole image.

Limit one result to 20,000 areas and 100,000 points, and the corners before simplification to 4 million. Refuse early when the number of boundaries alone needs more points, since each keeps at least three. A budget of 2 billion comparisons covers the distance, crossing and side tests. These limits bound memory, time and drawing.

Start with 1 mm² and 0.1 mm. Both are guesses to be tested on real designs. The smallest area never removes holes, since that would cover pixels of another color. Decision 058 makes one exception for tiny see-through holes.

Keep the result out of the document. It is not an edit, so Apply, Undo, saving and recovery ignore it. Refuse the earlier color rule in Rust as well as in the panel. The panel only leads to the existing button that changes the rule.

## 057 · Trace only pixels that are at least half opaque

Logos are often exported with soft edges on a transparent background. Step 4.1 traced every pixel with any opacity, so each boundary lay up to one pixel outside the shape. A wordmark of 600 px at 100 mm came out 20% too large in area.

Leave out pixels with an alpha below 128 while tracing, before areas are found. On that wordmark a limit of 25% left the area 9% too large, 50% brought it within 1%, and 75% lost 10% and broke letters. The pixels are counted in the panel, because a thin line or a soft shadow can disappear with them.

Change nothing else. Applying the limit to the color labels would change the look, the palette and the counts of saved projects, and would need a new file version. Placing the image on white would invent colors that the artwork does not have. A setting was rejected, because half a pixel is the geometric boundary and not a matter of taste. Positions between pixels belong to Step 4.4.

## 058 · Fill tiny see-through holes while tracing

Pixels join through their sides only, so the last pixel of a narrowing gap can become a hole of its own. Step 4.2 would turn it into a real hole of an editable object, and stitches would have to go around it.

Fill a hole below 0.1 mm² when everything inside is less than half opaque. In letters and digits of four fonts at four sizes, traced at 600 px on 100 mm, all six false holes had one pixel (0.028 mm²) and the smallest real opening had 0.28 mm². A thread is about 0.4 mm wide, so a hole of this size is expected to close in sewing. That has not been tested on fabric.

Keep the hole when it contains a solid pixel of another color, an island of the same color or the edge of the crop, or when more than one area surrounds it. Otherwise a slanted gap of one pixel could join two letters. Never fill above the smallest area. With a smallest area of 0 the trace stays exact.

Using the smallest area itself as the limit was rejected, because 1 mm² would close small letters. A setting was rejected until a real design needs one.
