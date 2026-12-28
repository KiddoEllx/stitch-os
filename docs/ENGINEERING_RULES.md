# Engineering rules

## Physical geometry

- Name units explicitly. Millimeters are the primary physical unit. Keep pixels, monitor DPI, zoom and pan in view transforms. Raster imports must establish physical scale explicitly.
- Use a right-handed design plane with origin at workspace center, aligned with the hoop center when configured. +X points right and +Y points up. Domain and JSON angles are degrees counterclockwise from +X in [0, 360). Convert to radians locally for math functions that require them. Screen space starts at the top left and +Y points down. Apply the Y inversion only at the view boundary. Declare source and target origins, axes, angle units and transforms at every adapter.
- Retain at least binary64 precision for geometry. Define physical tolerances per operation, test degenerate inputs and reject non-finite coordinates. Round for display only. Apply machine coordinate quantization at the required format boundary, track residual error and check decoded bounds.

## Reproducibility and editing

- Keep source assets and editable design objects separate from derived stitches. Encoders consume validated sequences independently from generation. Preserve originals on import and describe any lost information.
- Plan reversible commands or versioned snapshots for undo/redo and non-destructive transforms. Key derived caches by source revision, settings, units and algorithm version. Never apply stale results after the design changes.
- Require deterministic iteration, documented tie breaks, explicit random seeds when needed, recorded profile revisions and pinned dependencies. Test reproducibility with repeat runs and serialized fixtures.

## Execution

- Keep expensive work off the UI thread and event loop. Plan bounded background workers with explicit job IDs, progress, timeouts and cooperative cancellation checkpoints. Publish successful results atomically. Release resources on cancellation or failure.
- Budget memory for large projects. Measure representative workloads before adding indexing, chunking, caching or parallelism. Maintain deterministic output across chunk and worker boundaries.
- Test pure modules without Tauri, HTTP or a database. Cover edge cases, errors and integration boundaries separately. Do not send artwork or telemetry off-device implicitly. Keep logs free of credentials.

The [embroidery data model](EMBROIDERY_DATA_MODEL.md) defines schema 1 and structural tolerances. The [geometry engine](GEOMETRY_ENGINE.md) separately defines approximation budgets, numerical safeguards and work limits. Keep cleanup opt-in, reject invalid topology before constructive operations and surface unmet precision requirements.
