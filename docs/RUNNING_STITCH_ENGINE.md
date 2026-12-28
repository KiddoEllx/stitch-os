# Running stitch engine | Phase 01, Step 1.4

[app/engines/running_stitch](../backend/app/engines/running_stitch) generates a single immutable command fragment from one directed path. It imports the [domain](EMBROIDERY_DATA_MODEL.md) and [geometry engine](GEOMETRY_ENGINE.md). It needs no desktop, database, HTTP service, rendered pixels, machine profile or encoder.

## Public contract

- `generate(source, parameters=None, *, options=RunningOptions(), entry=None, exit_point=None, source_revision=None)` returns RunningStitchResult. Pass a LineSegment, QuadraticBezierSegment, CubicBezierSegment, Polyline or VectorPath with a RunningStitchParameters or TripleRunningParameters value. A standalone segment is open. Polygons, rails and manual positions are unsupported.
- Alternatively pass an EmbroideryObject. The object owns its parameters, thread, entry and exit hints. Supplying duplicate intent is an error. Only RUNNING and TRIPLE_RUNNING objects qualify. The caller selects the object and supplies its nonnegative design revision when known. Visibility, locks and palette resolution stay with the caller.
- `generate_points(points, parameters, *, closed, options=RunningOptions())` is an explicit raw Point2D convenience adapter. It uses geometry cleanup to discard exact adjacent duplicates and an optional repeated closing vertex. It leaves the original sequence unchanged. An empty or collapsed input produces an error. Remaining schema violations raise validation errors. The raw vertex limit is 1,000,000.
- The result contains status, optional source_object_id, source_revision and thread_id, parameters, options, diagnostics, initial_position, final_position, commands and statistics. The first position is required before executing the first command. Every target is absolute in millimeters with +X right and +Y up. No target is rounded for a machine.
- SUCCESS may include information. WARNING includes a usable fragment with quality issues. ERROR includes a diagnostic and no commands, positions or statistics. Invalid settings supplied to a model constructor raise a Pydantic validation error. Callers should inspect status before using any fragment.

The modules separate contracts in models.py, path orientation and corners in traversal.py, distance grids and chord checks in sampling.py, and validation, emission and statistics in engine.py. The package root exposes both functions, RunningOptions, Distribution, RunningStitchResult, RunningStatistics, Diagnostic, Severity and Status.

## Generation settings

Use schema 1 stitch_length_mm as the only target. Lengths are finite binary64 millimeters. The settings below are request defaults and have no fabric or machine certification.

| RunningOptions field | Default | Meaning |
| --- | --- | --- |
| minimum_stitch_length_mm | 0 | Nonnegative preference no greater than the target |
| maximum_stitch_length_mm | None | Optional positive hard limit on every emitted chord, at least the target |
| maximum_curve_deviation_mm | 0.05 | Positive overall deviation budget for curves and polyline shortcuts |
| corner_detection_angle_deg | 45 | Inclusive change-of-direction threshold in [0, 180] degrees |
| preserve_corners | True | Require a needle at each detected authored corner |
| adaptive_sampling | True | Refine chords that violate deviation. Disabled mode rejects such chords |
| stitch_distribution_mode | BALANCED | BALANCED or FIXED_INTERVAL |
| redistribute_short_stitches | True | Permit residual redistribution and local quality adjustments |
| strict_minimum | False | Fail atomically if any movement remains below the minimum |
| reverse_direction | False | Traverse in reverse |
| nearest_endpoint | False | Select the closer open endpoint to an entry hint. Incompatible with forced reversal |
| projection_limit_mm | 0 | Nonnegative maximum projection distance for a requested closed seam, subject to schema coincidence |
| maximum_generated_stitches | 100000 | Integer 1 through 1000000, counting every repeated movement |

The domain parameter repeat_count is required for triple running. Odd counts of at least three include the initial traversal. For A to B the command targets are B, A, B at count three and B, A, B, A, B at count five. Finish at B before processing the next span.

Options, diagnostics and fragment statistics are transient. Project and plan schemas stay at 1. Preserve these options separately for reproducing a generation request. The project codec stores existing parameter fields and any explicitly attached plan commands.

## Traversal and mandatory anchors

The natural open direction runs from first to last. Explicit reversal uses the geometry engine. An ordinary entry must match the selected start. In nearest mode the entry is a reference point and no approach movement is inserted. Equal-distance endpoints are ambiguous. Exit must match the chosen end. Matching uses the schema tolerance of 1e-9 mm per axis.

An implicit polyline return and an explicit closing vector segment each produce one closing span before repetition. Both ends of the fragment are the seam. A requested seam uses the nearest location on the measured boundary, optionally inserting a vertex there and rotating the traversal. A tie at different arc locations fails. The projection limit applies to the linearized path. A curved entry between measured vertices can require a positive allowance even when on the mathematical curve. The exit hint must match the resulting seam.

Direction changes are measured at original vertices and segment junctions, identified by their occurrence along the path. For curves use the first distinct control from each end to handle stationary endpoints. Straight continuation is 0°, a right angle is 90° and a reversal is 180°. An exactly straight join is excluded even at threshold zero. The initial seam is always a required position. Detected corners include a qualifying closed join there. Flattening vertices do not count as authored corners.

## Sampling and verification

1. PathMeasure builds a compensated arc-length table. The path-length error budget is 0.001 mm. For curved paths reserve the smaller of 0.01 mm and one quarter of the requested deviation for bounded Bézier flattening, including join gaps. Straight vector paths reserve their largest actual gap. Polylines have no flattening error.
2. Split the distance grid at preserved corners. BALANCED uses ceil(section length / target) equal intervals. Ratios within eight binary64 ULPs of an integer use that integer, with at least one movement. FIXED_INTERVAL uses full target intervals then the residual. Both include the exact endpoint. Each mandatory section restarts the grid. A closed loop with no interior anchors gets at least three initial balanced intervals. The final return is an actual movement.
3. With redistribution enabled, a short fixed residual switches that section to balanced spacing. A larger explicit maximum can allow fewer intervals if balanced spacing falls below the minimum. For an unrepresentable hard-maximum grid the engine tries one extra balanced interval. For example, ten nominal 0.1 mm intervals on a 1 mm line can exceed 0.1 mm in binary64 subtraction. The target alone gives ten commands. An explicit hard 0.1 mm cap gives eleven here. No tolerance is added to a hard maximum.
4. Check each candidate chord against **all** interior vertices in its own arc interval using binary searches and finite point-to-segment distances. Split near the worst vertex or bisect if it is too close to an end. Refine locally using a bounded stack. Hard length and nonzero motion are checked independently of adaptive deviation refinement. With adaptive sampling off, an excessive deviation fails. Short straight sections can produce a single movement. Closed, curved and inflected paths use the same tests.
5. Two local passes may merge a redundant sample or move it to the arc midpoint of its neighbors if a short movement improves. They stay within the mandatory section and recheck deviation and length. This bounded heuristic can leave short stitches. Report each remaining short command with its index or reject the entire fragment in strict mode.
6. Recheck every final chord before emission. The distance to a finite segment is convex, so a linear edge attains its maximum distance at an endpoint. After splitting the source at needle locations, testing all intervening vertices bounds the entire linearized subpath. Add the initial flattening allocation by the triangle inequality. The resulting source-to-stitch bound is mathematical up to binary64 roundoff. It is not a dense sample estimate. Features below numerical resolution can fail explicitly. A depth limit of 32, geometry limits and command caps bound work. The repeat multiplier reduces the single-pass budget before sampling.
7. Expand each accepted segment in alternating directions. Measure the actual commands, including repeats. Statistics contain stitch_count, single_stitch_count, movement_length_mm, path_length_mm, minimum_length_mm, maximum_length_mm, average_length_mm, detected_corners, preserved_corners, short_stitch_warnings, bounds, initial_position, final_position and deviation_bound_mm. The box includes the initial position. Movement length measures needle travel only. No thread consumption or production time is inferred.

## Diagnostics and integration

Diagnostics have a stable code, severity, message and optional source_object_id, zero-based stitch_index, measured_mm and constraint_mm.

| Codes | Meaning |
| --- | --- |
| SEAM_PROJECTED | Information about actual displacement to the selected seam |
| SHORT_STITCH | Quality warning for each movement below the preferred minimum |
| INVALID_GEOMETRY, EMPTY_PATH, ZERO_LENGTH_PATH | Unsupported geometry, missing positions or a collapsed raw path |
| INVALID_PARAMETERS | Missing, inconsistent or incompatible intent |
| INVALID_ENTRY_POINT, INVALID_EXIT_POINT, AMBIGUOUS_ENTRY | Incompatible placement or unresolved tie |
| CURVE_TOLERANCE_CONFLICT | Required chord accuracy could not be achieved under the selected policy |
| GENERATION_LIMIT_EXCEEDED, NUMERICAL_PRECISION_LIMIT | Work budget or position resolution exhausted |
| MINIMUM_LENGTH_CONFLICT, MAXIMUM_LENGTH_EXCEEDED, DUPLICATE_POSITION | Movement failed final checks |

The [sequence engine](STITCH_SEQUENCE_ENGINE.md) validates object freshness and thread references, arranges arrival at initial_position, appends the accepted commands and tracks final_position. A draft StitchPlan can accept these commands directly given valid design, thread and position fields. Finalization still requires one trailing END supplied by the plan owner. Running generation never inserts jumps, trims, color changes, stops, END, tie-in or tie-off.

## Executable examples

Run in backend with the project interpreter. These four examples all start at (0, 0). The lists below contain only command targets.

```python
from app.domain.geometry import LineSegment, Point2D, Polyline, QuadraticBezierSegment
from app.domain.parameters import RunningStitchParameters, TripleRunningParameters
from app.engines.running_stitch import RunningOptions, Status, generate

def p(x, y=0):
    return Point2D(x=x, y=y)

short = RunningStitchParameters(stitch_length_mm=2)
line = LineSegment(start=p(0), end=p(10))
rect = Polyline(points=(p(0), p(4), p(4, 2), p(0, 2)), closed=True)
arc = QuadraticBezierSegment(start=p(0), control=p(2, 2), end=p(4))
span = LineSegment(start=p(0), end=p(4))

examples = (
    generate(line, RunningStitchParameters(stitch_length_mm=3),
             options=RunningOptions(maximum_stitch_length_mm=3)),
    generate(rect, short),
    generate(arc, short),
    generate(span, TripleRunningParameters(stitch_length_mm=2, repeat_count=3)),
)
for result in examples:
    assert result.status == Status.SUCCESS and result.initial_position == p(0)
    print([(c.target.x, c.target.y) for c in result.commands])
assert [len(r.commands) for r in examples] == [4, 6, 6, 6]
```

```text
[(2.5, 0.0), (5.0, 0.0), (7.5, 0.0), (10.0, 0.0)]
[(2.0, 0.0), (4.0, 0.0), (4.0, 2.0), (2.0, 2.0), (0.0, 2.0), (0.0, 0.0)]
[(0.625, 0.52734375), (1.2519088597980321, 0.8600609964899179), (2.0, 1.0), (2.7480911402019674, 0.8600609964899179), (3.375, 0.52734375), (4.0, 0.0)]
[(2.0, 0.0), (0.0, 0.0), (2.0, 0.0), (4.0, 0.0), (2.0, 0.0), (4.0, 0.0)]
```

## Measured accuracy

For the cubic (0,0), (0,10), (10,−10), (10,0) with target and maximum 2.5 mm, independent Bernstein evaluation at 2,001 parameter values gave the following distances to the nearest generated chord. The finite sample is a cross-check. The analytical bound uses the complete linearized path.

| Budget mm | Commands | Sample peak mm | Reported bound mm | Longest mm |
| ---: | ---: | ---: | ---: | ---: |
| 0.10 | 15 | 0.048169 | 0.058169 | 2.369859 |
| 0.05 | 17 | 0.037553 | 0.047467 | 2.369859 |
| 0.01 | 49 | 0.007221 | 0.009591 | 2.369843 |

## Benchmarks

Run `.\.venv\Scripts\python.exe -m benchmarks.running_stitch` from backend. Windows 10 x64 build 19045, Intel64 Family 6 Model 78 Stepping 3, CPython 3.11.0 and Pydantic 2.14.4. Each case uses default options and a 2.5 mm target. The script constructs inputs before timing and warms up once. It measures three runs with perf_counter and a separate run with tracemalloc. Peak figures describe traced Python allocations, excluding prebuilt inputs and native process overhead. No timing assertions run in the test suite.

| Input | STITCH count | Median ms | Range ms | Peak MiB |
| --- | ---: | ---: | ---: | ---: |
| Straight 2,500 mm | 1,000 | 52.515 | 43.837–71.163 | 1.36 |
| Straight 25,000 mm | 10,000 | 575.825 | 436.619–873.078 | 13.76 |
| Straight 250,000 mm | 100,000 | 3273.742 | 2541.372–4499.061 | 137.23 |
| 32 translated copies of the inflected cubic above | 557 | 2438.315 | 2383.189–6647.541 | 29.29 |
| 2,001 vertices alternating y = 0 and 2 every 2 mm | 4,000 | 225.866 | 218.541–229.046 | 5.06 |
| Triple running on 25,000 mm | 30,000 | 666.754 | 610.261–667.081 | 28.87 |

Distance lookup is logarithmic in the measured vertex count. Chord validation scans only intervening vertices at each subdivision level. Requested seam projection takes a linear scan. Memory grows with measured vertices and emitted commands, including individual warnings. Large synthetic paths exercise allocation limits. These results are host-specific, with variable system load. Keep expensive generation off the UI thread in future integrations. Physical machine behavior has not been tested.
