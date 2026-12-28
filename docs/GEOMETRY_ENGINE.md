# Computational geometry engine | Phase 01, Step 1.3

The [Python package](../backend/app/geometry) accepts the frozen [schema 1 values](EMBROIDERY_DATA_MODEL.md). It creates new values or explicit measurement results. It does not edit projects, manage design revisions or construct machine or embroidery commands. The schema and codec are unchanged.

## Architecture and contract

| Module | Public entry points and results |
| --- | --- |
| precision | GeometryError, AccuracyError and LimitError. Physical defaults and hard work limits. |
| primitives | distance, squared_distance, midpoint, lerp, add, subtract, multiply, magnitude, normalize, dot, cross, perpendicular, axis, direction, angle_between, normalize_angle, project_line, closest_on_segment, point_segment_distance and orientation. A free vector uses Point2D components. |
| transforms | Affine.translation, scale, rotation, reflect_horizontal, reflect_vertical, then, inverse and apply. |
| bounds | from_points, bounds, union, intersection, contains, width, height, center and expand. Inputs use BoundingBox or existing domain geometry. |
| bezier | controls, evaluate, derivative, second_derivative, tangent, normal, extrema, split, reverse, flatten_curve and arc_length for linear, quadratic and cubic segments. |
| paths | flatten returns a Polyline. reverse_path preserves path type. polyline_length and path_length return mm. PathMeasure provides a reusable prefix table. |
| intersections | line_line, line_segment, segment_segment, segment_polyline, segment_polygon and polyline_polyline return Intersection. |
| polygons | signed_area, winding, normalize_rings, area, perimeter, centroid, classify, contains, intersects, validate_polygon, boolean, offset and parallel_offset. |
| scanlines | clip returns an ordered tuple of Scanline records. |
| cleanup | deduplicate, resample_points, short_edges, remove_collinear, self_intersects and simplify. All geometry-changing operations are opt-in. |

The package root exports Affine, PathMeasure, flatten, path_length, reverse_path and the three error classes. Import the other operations from their modules. The private `_geos` adapter isolates Shapely construction, conversion, errors and canonical polygon output. Neither Shapely nor NumPy objects are part of the public contract. The domain never imports the engine. The numerical core is usable without importing GEOS.

## Coordinates, precision and limits

Use finite binary64 millimeters and square millimeters, centered on the workspace or hoop. +X is right, +Y is up. Angles in degrees increase counterclockwise from +X. Direction and normalized angles lie in [0, 360). Unsigned angles between vectors lie in [0, 180]. Screen and machine conversions are external. There is no precision grid, machine rounding or global snapping.

| Check | Meaning |
| --- | --- |
| 1e-9 mm per axis | Existing schema endpoint coincidence, including adjacent vertex and join validation. No coordinates are rewritten in the input. |
| 0.01 mm | Default maximum control-hull deviation for flattening. Override with positive finite tolerance_mm. This is an approximation setting, independent of machine resolution. |
| 0.001 mm | Default total length error budget for arc_length and PathMeasure. Override with error_mm or length_error_mm. |
| Local ULP checks | Curves reject requests finer than eight ULPs of the largest input coordinate. A grid position within one ULP of the end or a preserved corner gives priority to the actual vertex. Scanline safeguards below use the magnitude of that line's coordinates. |
| Exact binary input predicates | Orientation, infinite/finite straight-line intersections and affine singularity use rational arithmetic on represented coefficients. There is no arbitrary near-parallel cutoff. Returned coordinates convert back to binary64. |
| Work limits | At most 32 subdivision levels, 1,000,000 adaptive vertices or samples, 100,000 candidate lines and 500,000 clipped intervals. Per-call depth, sample and line caps can be reduced. Round joins allow 1 to 4096 segments per quadrant and an expansion guard. |

All supplied tolerances and spacings must be positive and finite. Closed polyline vertices omit the repeated start. A closed VectorPath carries an explicit last segment. During approximation the preceding endpoint represents a join and the first vertex represents closure. The largest join gap is reserved from deviation and the sum of gaps from the length budget. A budget too small for the gaps fails.

Zero normalization, direction, tangent or projection on a coincident infinite line is undefined. Such inputs raise GeometryError. A zero-length finite segment is a point. Closest-point queries clamp to finite endpoints. The default perpendicular is the left normal. Orientation returns +1 for a left turn, −1 for right and 0 for collinear. Parameters and normalized distances must be in [0, 1].

Affine maps use column vectors and rows (a,b,tx), (c,d,ty). `a.then(b)` applies a first. Rotation accepts a pivot. Horizontal reflection mirrors across y = constant and vertical across x = constant. Zero determinant is rejected. Apply supports points, straight and Bézier segments, polylines, vector paths, regions including holes, manual positions, satin rails and guides. Traversal order is preserved, so a reflection reverses winding.

Bounds include endpoints and interior derivative roots for each coordinate. The control hull is not used as an exact box. Boxes can have zero extent. Contact returns a degenerate box, disjoint intersection returns None and empty point input raises. Negative expansion shrinks if the resulting bounds remain ordered. A box center and an area-weighted centroid are separate operations.

## Béziers and length lookup

Evaluation and splitting use De Casteljau interpolation. Derivatives evaluate scaled successive differences of the control net. Interior extrema candidates solve the linear or quadratic derivative polynomial with scaled coefficients and a cancellation-resistant quadratic formula. Splits at 0 and 1 represent the empty side with None. A subsegment that violates the domain minimum endpoint separation is rejected. Curve reversal swaps endpoints and reverses controls.

Adaptive subdivision uses an explicit stack, visiting the left child first. Temporary complex values hold pairs of binary64 coordinates. A finite chord with a tolerance-radius capsule contains the entire Bézier if it contains every control point, by convexity. Testing the finite segment also catches collinear overshoot. The algorithm subdivides at the midpoint until the bound passes. This is a geometric deviation bound, independent of parameter speed. A closed two-segment path forces at least one subdivision of each curve to retain a possible third vertex.

For length, the chord gives a lower bound and the control polygon an upper bound. The budget is divided between curved segments and halved for each child. Sum accepted chord lengths when each gap fits its local budget. These bounds are mathematical bounds in exact arithmetic, subject to binary64 roundoff. `PathMeasure` enforces both length and deviation constraints. `flatten_curve` returns point tuples and `flatten` accepts a segment or path. Flattening alone only enforces deviation.

PathMeasure stores directed vertices, compensated cumulative lengths and total length. For closed paths the internal lookup table includes the closing edge. Construction is O(n) on the linearized vertices. Distance lookup uses binary search in O(log n). The closest query scans segments in O(n) and returns Nearest with point, distance_mm, along_mm and segment_index. The first equal-distance candidate wins by default. Passing require_unique=True rejects ties at distinct arc distances within eight ULPs of the path length or distances. The two representations of a closed seam count as one location. junction_indices records interior authored joins by occurrence, including repeated visits to one coordinate. The [running stitch engine](RUNNING_STITCH_ENGINE.md) uses these indexes for corner detection.

- `point_at(s)` accepts 0 through length. `at_fraction(t)` scales by physical length. Distance queries never wrap or extrapolate.
- `tangent(s)` and `normal(s)` use the outgoing chord at an interior knot and the incoming chord at total length. These are linearized directions. For analytic derivatives use the Bézier API.
- `subsection(start,end)` and `split(s)` return ordered tuples with both ends, retaining intervening vertices. Zero length is one point. Use two subsections for a wrapped interval. Whole closed traversals explicitly include the return point in these tuples.
- `resample(spacing_mm)` uses integer multiples from the start and leaves the residual interval at the end. Open paths include the exact final point. Closed paths omit the duplicate return. Spacing larger than length gives both open ends or just the closed start. Optional preserve_corners includes original vertices or segment junctions without resetting the distance grid. No intermediate subdivision vertex is mandatory merely because a curve was flattened.
- Raw repeated points may be passed to `cleanup.resample_points` to request exact consecutive duplicate removal first. The ordinary domain constructor continues to reject repeated vertices.

## Intersections and regions

Straight-line calls take four Point2D arguments, two per operand. Finite operands may be points. Polyline and polygon calls intersect boundaries, including hole boundaries. Intersection separates isolated points, endpoint_contacts, overlapping endpoint pairs and coincident_lines. Its empty property distinguishes a miss. Multi-edge overlaps may be partitioned at vertices. Use bounds.intersection for axis-aligned rectangles.

A region group is one PolygonGeometry or a sequence interpreted as its filled union. Curved boundaries are flattened with the requested deviation. Area excludes holes, perimeter includes them, and winding uses the sign of a translated shoelace sum. Ring signed area is algebraic. Point classification gives INSIDE, BOUNDARY or OUTSIDE. Hole interiors are outside. Containment uses covers, including boundaries. Intersection includes touching. An empty group has zero area and perimeter and no centroid.

`validate_polygon` returns Diagnostic records with code, location and message. Checks include ring self-intersections, zero signed area and GEOS validity for shell and hole relationships. Computational operations reject invalid regions. There is no automatic repair. Canonical output has counterclockwise shells, clockwise holes, a lexicographically minimal start for each ring and sorted holes and regions. This ordering applies to computed polygons only.

`boolean(operation, operands)` accepts UNION, INTERSECTION, DIFFERENCE and SYMMETRIC_DIFFERENCE. Difference subtracts the union of the remaining operands from the first. Empty input or no areal result gives (). Point and line contacts have no area and are excluded from polygon output. Use the intersection API when those contacts matter. All representable polygon parts survive. A real sub-schema sliver that cannot be encoded raises AccuracyError instead of being filtered by area.

`offset` expands with positive distance and erodes with negative distance. Holes respond in the opposite direction. Zero returns normalized valid regions. Empty, split and disconnected results are allowed. `parallel_offset` uses positive left and negative right relative to traversal. For a closed ring, left is inward for counterclockwise traversal. It returns all resulting boundary polylines. Open fragments keep the GEOS traversal and are sorted by coordinate sequence. Join options are ROUND, MITER and BEVEL. miter_limit controls the ratio before cutting back a long corner. quadrant_segments controls circular approximation. GEOS may enforce a minimum subdivision count for parallel curves.

## Clipped parallel lines

For unit direction u and left normal n, candidate line i has points

```text
origin + (phase_mm + i * spacing_mm) * n + s * u
```

Project the union's bounding corners on u and n. For a single polygon at an oblique angle tighten the normal range using the projected exterior with an eight-ULP allowance. Compute inclusive integer limits with one representable step of outward allowance. Cap the range before allocation. Each line spans the projected extent plus padding. Intersect it with the validated union in the original coordinates. Keep positive-length linear pieces, orient along u, and sort by increasing projection. Rows are ordered by increasing signed index. offset_mm is relative to the given origin. Empty rows are omitted, so indexes can have gaps. The optional max_intervals guard defaults to 500,000 and applies during collection. The [Tatami engine](TATAMI_FILL_ENGINE.md) reuses this clipping loop with a prepared polygon per component.

The permitted set includes outer and hole boundaries. A line on an edge can return boundary pieces, including adjacent pieces at vertices. Isolated tangent points are excluded. Overlapping input regions are united once to avoid duplicate intervals. Endpoints at a vertex can round to a microscopic fragment. Only contacts within both the schema coincidence test and eight ULPs of the probe coordinates are skipped. Positive sub-schema fragments above that noise floor produce an explicit accuracy error.

Each emitted segment must pass GEOS covers against the entire permitted region. If rounding puts a clipped endpoint just outside, the implementation retries with both ends shifted toward each other by up to 512 coordinate ULPs. Failure raises AccuracyError. No interpolation joins disconnected intervals or traverses a hole. There is no alternating row order, sequencing or needle movement.

## Cleanup, errors and limitations

Deduplication removes exact neighbors and optionally a repeated closing point. short_edges reports starting indexes, optionally including the return edge. remove_collinear removes only intermediate points between their neighbors. simplify uses GEOS with topology preservation enabled by default. It can lose vertices and alter shape within the requested tolerance. Disabling preservation can collapse a shape. Incompatible results are rejected. These operations are local to a path. Validate the whole region again after editing its rings.

Handle ValueError for invalid arguments and domain validation, GeometryError for undefined operations, AccuracyError for unmet numerical bounds, and LimitError for work guards. Topology diagnostics are available before construction operations. Unexpected arithmetic overflow at extreme coordinates can also raise OverflowError. Keep coordinates within a scale at which binary64 can represent the required details.

Curved topology is evaluated on polylines. Features close to the error budget can change classification under approximation. Validate at a tighter tolerance if needed. GEOS predicates operate on represented coordinates, with no guarantee of identical last bits across library versions. A theoretically tangent rotated edge may fall just inside or outside after floating-point rotation. The engine cannot reconstruct lost input precision. Resource limits do not bound all internal GEOS memory, especially for intricate overlays.

## Executable examples

Run in the backend directory with the local virtual environment.

```python
from app.domain.geometry import Point2D, Polyline, PolygonGeometry
from app.geometry import Affine, PathMeasure
from app.geometry.polygons import area, offset, validate_polygon
from app.geometry.scanlines import clip

outline = Polyline(
    points=tuple(Point2D(x=x, y=y) for x, y in [(0, 0), (100, 0), (100, 50), (0, 50)]),
    closed=True,
)
region = PolygonGeometry(exterior=outline)
assert validate_polygon(region) == ()
assert area(region) == 5000
metric = PathMeasure(outline)
assert metric.length == 300
assert metric.at_fraction(0.5) == Point2D(x=100, y=50)
assert metric.resample(25)[0] == outline.points[0]
turned = Affine.rotation(90).apply(region)
assert area(turned) == 5000
assert area(offset(region, -1, join="MITER")) == 98 * 48
rows = clip(region, angle_deg=0, spacing_mm=10)
assert len(rows) == 6
assert rows[2].segments[0].end == Point2D(x=100, y=20)
```

Future consumers can use these outputs without coupling geometry to embroidery policy.

| Future consumer | Geometric input it can request |
| --- | --- |
| Running Stitch | Directed arc-length locations, endpoint and corner handling |
| Satin Stitch | Separate PathMeasure indexes per rail, tangents and direction guides |
| Tatami Fill | Ordered clipped intervals with preserved holes and gaps |
| Underlay | Validated inset regions and independent boundaries |
| Pull compensation | Directional parallel curves and signed region offsets |
| Quality control | Invalidity diagnostics, short edges, bounds and containment |

## Reproducible measurements

From backend run `.\.venv\Scripts\python.exe -m benchmarks.geometry`. The script constructs deterministic inputs outside timing, warms each workload once, measures five runs with perf_counter and checks repeatable results. It has no timing assertions and is excluded from normal tests.

Windows 10 build 19045 x64, Intel64 Family 6 Model 78 Stepping 3, CPython 3.11.0 AMD64, Pydantic 2.14.4, NumPy 2.3.5, Shapely 2.1.2 and GEOS 3.13.1. Measurements are specific to this working machine and its load.

| Workload | Median ms | Observed range ms |
| --- | ---: | ---: |
| Build 10,000-vertex index | 60.403 | 56.445–83.041 |
| 1,000 lookups on 10,000 vertices | 24.946 | 22.932–29.870 |
| Build 100,000-vertex index | 539.041 | 417.277–730.252 |
| 1,000 lookups on 100,000 vertices | 45.040 | 22.941–269.693 |
| Index 32 inflected cubics with 0.01 mm deviation and length budgets | 745.489 | 673.060–1012.239 |
| Validate and measure square with 100 holes | 46.992 | 32.219–67.606 |
| Clip that region at 31° and 0.5 mm spacing, 1,646 pieces | 2118.678 | 1939.022–2227.065 |

Cache distance indexes across queries and schedule expensive work outside the UI thread in future integrations. These measurements cover geometry operations only.
