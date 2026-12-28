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
