# Embroidery data model | schema 1

The Python package [app/domain](../backend/app/domain) defines values and consistency rules. It can be imported without starting an application, creating a file, or opening a database. Pydantic is the only external library it uses.

| Level | Data | Responsibility |
| --- | --- | --- |
| 1 | Geometry | Editable coordinates, paths, regions, rails and manual positions |
| 2 | Design | Ordered objects, intent, parameters, palette and optional hoop |
| 3 | Stitch plan | Optional absolute commands associated with a design revision |
| 4 | Machine encoding | Future adapter for unit conversion, quantization, deltas, limits and binary records |

```mermaid
classDiagram
    EmbroideryProject *-- "1" EmbroideryDesign
    EmbroideryProject *-- "0..1" StitchPlan
    EmbroideryDesign *-- "0..*" EmbroideryLayer
    EmbroideryDesign *-- "1" ThreadPalette
    EmbroideryDesign *-- "0..1" EmbroideryHoop
    EmbroideryLayer *-- "0..*" EmbroideryObject
    EmbroideryObject *-- "1" StitchParameters
    EmbroideryObject *-- "0..1" DesignGeometry
    EmbroideryObject ..> EmbroideryThread : thread_id
    ThreadPalette *-- "0..*" EmbroideryThread
    EmbroideryThread *-- "1" ThreadColor
    EmbroideryHoop *-- "0..1" PolygonGeometry
    PolygonGeometry *-- "1..*" Path
    SatinColumn *-- "2" Path
    VectorPath *-- "1..*" Segment
    ManualStitchParameters *-- "1" ManualStitchPath
    StitchPlan ..> EmbroideryDesign : id and revision
    StitchPlan *-- "0..*" Command
    StitchPlan ..> ThreadPalette : validates references
    StitchPlan ..> PlanStatistics : computed
```

`DesignGeometry`, `Path`, `Segment`, `StitchParameters` and `Command` are unions. Their serialized discriminators select concrete types. A project can have an empty design, populated layers without a plan, or a design with a draft or finalized plan.

## Coordinates and geometry

All physical dimensions and absolute positions are millimeters. The origin is the design workspace center, aligned with the hoop center when configured. +X points right, +Y up. Angles are degrees counterclockwise from +X. Supply canonical angles in [0, 360). For example supply 270 for a clockwise quarter-turn. Negative angles and 360 are rejected without silent wrapping. Pixels, zoom, DPI and screen Y inversion belong to rendering adapters.

Numbers use finite binary64 floats. Numeric strings and booleans are invalid measurements. Negative coordinates are valid. Use the same binary64 value on a Python JSON round trip. For other readers compare within one binary64 ULP of the source value. There is no machine grid or decimal truncation. Structural joins use a separate absolute tolerance of **1e-9 mm per axis**, inclusive. Validation does not snap coordinates.

| Type | Stored fields and structural requirements |
| --- | --- |
| Point2D | Absolute x and y. The coincides predicate checks the join tolerance. |
| Size2D | Positive width and height. |
| BoundingBox | min_x ≤ max_x and min_y ≤ max_y. Point and line bounds are legal. |
| Polyline | kind polyline. Two or more ordered points, no adjacent repeats. A closed polyline needs three distinct vertices. Never repeat the first point at the end. The closed flag supplies the straight closing edge. |
| LineSegment | kind line. Distinct start and end. |
| QuadraticBezierSegment | kind quadratic. Distinct start and end with one control point named control. |
| CubicBezierSegment | kind cubic. Distinct start and end with control1 and control2 in traversal order. |
| VectorPath | kind vector_path. One or more continuous typed segments. The closed flag must agree with the final end meeting the first start. Include the closing segment explicitly to retain its controls. Two straight out-and-back segments cannot form a closed ring. |
| PolygonGeometry | kind polygon. Closed exterior and zero or more closed holes. Boundaries may use either path type. |
| SatinColumn | kind satin_column. Distinct left_rail and right_rail paths of matching closure plus optional ordered straight guides. A guide records a desired cross-column direction from start to end. |
| ManualStitchPath | At least one explicit absolute position. Repeated positions are preserved intentionally. |

These are structural checks. Ring winding, nonzero area, self-intersection, containment, rail crossing, guide incidence and geometric equivalence are unverified. No curves are flattened or boundaries repaired.

## Identity, palette and editing

The common Value base freezes models, validates defaults and nested inputs, and rejects extra fields. IDs are opaque, nonempty case-sensitive strings without whitespace. Names are nonblank Unicode text. Supply IDs when creating entities and preserve them during edits. A project has one design, at most one hoop and at most one plan. Each has its own ID namespace. Layer IDs and object IDs are each unique across the design. Thread IDs are unique within a palette. References always use IDs, never positions, names or colors.

- ThreadColor stores red, green and blue as integers in [0, 255]. `from_hex("#0a22FF")` accepts exactly six hex digits with a leading #. The derived `hex` property returns uppercase #RRGGBB. JSON stores RGB alone.
- EmbroideryThread pairs id, name and color with optional manufacturer, catalog_number, material, weight designation and metadata. ThreadPalette owns the ordered thread records. Identical colors may have distinct IDs.
- EmbroideryObject owns id, name, thread_id, parameters, optional source_geometry, absolute entry and exit hints, metadata, visible and locked flags. Its stitch_type property reads the parameter tag. Its geometry property returns the supplied geometry or the manual path. Visibility defaults to true and locked to false. Editing policies and entry/exit placement are outside these contracts.
- EmbroideryLayer owns id, name, ordered objects, visible and locked. EmbroideryDesign owns id, name, ordered layers, palette, optional hoop, metadata and a nonnegative revision. Empty layers and palettes are valid. Every object must reference an existing thread.
- EmbroideryHoop records id, name, positive nominal width_mm and height_mm, HoopShape, optional manufacturer, model and usable_boundary. RECTANGULAR permits unequal dimensions. CIRCULAR requires equal diameters. A missing usable polygon means the safe area is unknown. No automatic fitting or physical containment check is performed.

Lists and tuples become immutable tuples. Array order is authoritative everywhere. Unordered collections are rejected. Optional metadata is a read-only map of nonblank string keys to JSON scalars, including finite numbers and null. Nested vendor data needs a future schema extension.

Start at revision 0 unless importing a known revision. Replace changed values and call `design.revised(layers=updated_layers)` to produce a validated successor. This keeps the design ID, increments the revision once and leaves the old snapshot intact. The caller maintains a linear history, advances updated_at and revalidates the project. Do not reuse a revision for divergent edits. IDs and revision numbers cannot detect untracked edits or branch collisions. Pydantic's unchecked construction and copy helpers are unsuitable edit APIs.

## Stitch intent and parameters

`parameters.stitch_type` is the single StitchType tag. [Step 1.4](RUNNING_STITCH_ENGINE.md) generates fragments for RUNNING and TRIPLE_RUNNING. [Step 1.5](SATIN_STITCH_ENGINE.md) generates SATIN fragments. [Step 1.6](TATAMI_FILL_ENGINE.md) generates independent TATAMI_FILL fragments per clipped interval. Generation options are external to schema 1. Values in fixtures only illustrate schema use.

| Tag and parameters | Geometry | Meaning |
| --- | --- | --- |
| RUNNING · RunningStitchParameters | Polyline or VectorPath | stitch_length_mm is the requested distance along the path per stitch. |
| TRIPLE_RUNNING · TripleRunningParameters | Polyline or VectorPath | Same length. repeat_count counts total alternating traversals of a span, including the first. It must be an odd integer ≥3. Three means forward, back, forward. |
| SATIN · SatinStitchParameters | SatinColumn | spacing_mm is the longitudinal advance between successive cross-column passes. maximum_stitch_length_mm bounds a single stitch. Optional SplitSettings.maximum_piece_length_mm specifies a positive piece limit no greater than that maximum. |
| TATAMI_FILL · TatamiFillParameters | PolygonGeometry | row_spacing_mm is perpendicular distance between parallel rows. stitch_length_mm is distance along a row. angle_deg sets row direction. Optional Stagger.offset_fraction advances the starting phase by a fraction of the stitch length per row, strictly between 0 and 1. cycle_rows is the integer number of rows before reset, minimum 2. Omit stagger for no offset. |
| ZIGZAG · ZigzagParameters | Polyline or VectorPath | width_mm is the full transverse span. spacing_mm is the advance between consecutive alternating positions along the path. |
| MANUAL · ManualStitchParameters | ManualStitchPath | parameters.path.positions is authoritative. Omit source_geometry. These editable positions do not create plan commands. |

All lengths and spacings are positive. Satin defaults to one longitudinal advance per alternating pass. The explicit SAME_SIDE generation option interprets the supplied spacing as twice the target pass advance. Preserve the chosen option outside schema 1 when regenerating. Satin and tatami require finite signed pull_compensation_mm per side, positive outward and negative inward, and an explicit Underlay. No fabric-dependent limits are assumed.

Underlay.layers contains one or more ordered UnderlayLayer records. UnderlayType.NONE must stand alone without settings. CENTER_RUN and EDGE_RUN specify only stitch_length_mm along the underlay path. ZIGZAG and TATAMI also require spacing_mm for longitudinal advance or row separation respectively. All active layers require a positive stitch length. The optional positive inset_mm is the distance kept from the column or fill edge. It is omitted from JSON when unset, so earlier files keep their bytes. Satin [generates](SATIN_STITCH_ENGINE.md#underlay) the first three kinds and rejects TATAMI. Tatami fills [generate](TATAMI_FILL_ENGINE.md#underlay) EDGE_RUN and TATAMI and reject the other two.

Future candidates include CONTOUR_FILL, RADIAL_FILL, GUIDED_FILL, STIPPLING, CROSS_STITCH, DECORATIVE, APPLIQUE and PUFF_3D. Adding a variant requires a tagged parameter model, geometry compatibility rules, fixtures and a schema compatibility decision.

## Plans and commands

The [Step 1.7 sequencer](STITCH_SEQUENCE_ENGINE.md) finalizes plans from generated fragments. The schema 1 codec stores the resulting command stream. Retain source results, sequence options and provenance separately for audits. The sequencer requires a nonempty sewn plan even though schema 1 also permits a no-op.

StitchPlan stores schema_version, id, source_design_id, source_revision, initial_position, initial_thread_id, ordered commands, finalized and optional generation_metadata. A detached plan validates its structure independently. Call `plan.validate_threads(palette)` when resolving it independently. EmbroideryProject always checks the initial and changed threads against its design palette, including stale plans.

| Command class and kind | Only payload | Meaning |
| --- | --- | --- |
| Stitch · STITCH | target | Move to this absolute coordinate while stitching. |
| Jump · JUMP | target | Move without stitching. |
| Trim · TRIM | none | Request a cut. |
| ColorChange · COLOR_CHANGE | thread_id | Select the referenced thread. |
| Stop · STOP | none | Pause without changing the selected thread. |
| End · END | none | Terminate the plan without motion. |

A draft has finalized=false and zero or more non-END commands. A finalized plan requires exactly one END at the end. END alone represents a finalized no-op. PlanStatistics is computed on demand. total_commands includes END, and stitches, jumps, trims, color_changes and stops count their respective tags. No timing or material estimates are inferred.

A plan belonging to another design or a future revision is rejected at the project boundary. An older plan may be retained if all its references still resolve. Call `plan.is_outdated(design)` before reuse. Removing a thread required by a previous plan requires detaching that plan or retaining the thread. A revision change never invokes generation.

## JSON contract

EmbroideryProject stores id, name, schema_version, created_at, updated_at, design, optional stitch_plan and optional metadata. Project and plan versions are required integer 1, independent of the desktop release. Timestamps use ISO calendar dates with T, seconds, optional 1–6 fractional digits and Z or a numeric ±HH:MM offset. updated_at cannot precede created_at.

Use `app.domain.serialization.serialize_project(project)` for compact Unicode text and encode it with UTF-8 for bytes. `deserialize_project(text_or_utf8_bytes)` checks syntax, duplicate keys, numeric validity, discriminator tags and the full project. Keys sort deterministically. Ordered arrays retain their positions and optional absent fields are omitted. Statistics, derived hex strings and duplicate manual coordinates are excluded. Invalid bytes, malformed JSON and schema violations raise ValueError subclasses. Pydantic errors carry nested field paths and zero-based indexes.

The following schema 1 example was serialized from a real empty editable project and formatted for readability.

```json
{
  "created_at": "2026-12-27T00:00:00Z",
  "design": {
    "id": "design",
    "layers": [],
    "name": "First design",
    "palette": {"threads": []},
    "revision": 0
  },
  "id": "project",
  "name": "Blank",
  "schema_version": 1,
  "updated_at": "2026-12-27T00:00:00Z"
}
```

Future migrations should inspect versions before binding models, validate against the source schema, transform one version at a time and validate the result. Preserve IDs, order, original input and explicit conversion diagnostics. Check both plan and project versions. Reject unsupported versions until a tested migration exists. The codec handles no disk storage, commercial project files or machine formats.

## Test fixtures

[Pytest fixtures](../backend/tests/domain/conftest.py) define A (running rectangle), B (curved satin rails), C (fill with a hole), D (two layers and colors with all six parameter types), E (hand-authored commands) and F (empty project). The complete round-trip fixture attaches E to D for serialization testing only. It makes no claim that the commands reproduce those shapes.
