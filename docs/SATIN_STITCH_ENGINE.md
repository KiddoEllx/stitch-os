# Satin stitch engine | Phase 01, Step 1.5

The [satin package](../backend/app/engines/satin_stitch) converts one editable dual-rail column into an immutable fragment of absolute STITCH commands. It uses the [schema 1 models](EMBROIDERY_DATA_MODEL.md), [geometry engine](GEOMETRY_ENGINE.md), and [running engine](RUNNING_STITCH_ENGINE.md) status and diagnostic conventions. It runs without the UI, database, HTTP server or a machine encoder.

## API and architecture

- `column_from_rails(left, right, guides=())` accepts two paths or individual line, quadratic or cubic segments. A segment becomes an open one-segment VectorPath. Use Polyline or VectorPath for closed rails.
- `prepare(column, options=SatinOptions())` returns a Correspondence. Distances along the centerline start at the authored left seam in the natural direction. Use `at(s)` for a Section with left, right, left_mm, right_mm, midpoint, width_mm and unit direction from left to right. Direction is None at a tip. Use tangent(s) for the outgoing centerline direction, incoming at the end, and turn_deg(s) for the unsigned direction change at a knot. guide_distances follows the authored guide order. Invalid preparation raises ValueError subclasses.
- `generate(source, parameters=None, *, options=SatinOptions(), entry=None, exit_point=None, source_revision=None)` accepts a SatinColumn and SatinStitchParameters, or a SATIN EmbroideryObject carrying its own parameters and placement hints. Other object types, polygons and conflicting arguments are rejected. The caller selects the object and supplies its nonnegative revision when available.
- SatinStitchResult includes status, parameters, options, source_object_id, thread_id, source_revision, initial_position, final_position, commands, correspondence, diagnostics and statistics. Initial position must be established separately. SUCCESS can include information. WARNING contains a usable fragment requiring quality review. ERROR returns no partial commands, statistics or positions. Invalid domain and options constructors raise validation errors.

models.py defines request and result types. column.py handles orientation, guides, paired stations and geometric checks. sampling.py selects penetration positions and adjusts crowded turns. engine.py checks actual traversals, expands splits, produces diagnostics and measures the result. Public types contain no third-party geometry objects.

## Spacing and settings

All lengths use finite binary64 millimeters, with +X right and +Y up. **Schema 1 defines spacing_mm as advance per pass.** The default PASS convention preserves that contract. SAME_SIDE interprets the value as the desired pitch between two successive hits on one rail. For the 20 by 4 mm reference, 0.4 mm SAME_SIDE and 0.2 mm PASS both request 100 crossings. A 0.4 mm PASS request gives 50.

The diagonal movement on parallel rails separated by width w with advance d is sqrt(w² + d²). Neither d nor the centerline same-side pitch 2d equals the actual movement length. On turns the corresponding distances on the inner and outer rails generally differ.

The schema fields remain the only source of spacing_mm, maximum_stitch_length_mm, pull_compensation_mm, split and underlay. SplitSettings.maximum_piece_length_mm must be positive and at most the movement maximum. Omit split to disable splitting. [Underlay](#underlay) becomes a separate pass before the top stitches. Options are transient. Store them alongside external generation requests for reproducibility. No project or plan schema migration is required.

| SatinOptions field | Default | Meaning |
| --- | --- | --- |
| spacing_convention | PASS | PASS or SAME_SIDE |
| minimum_preferred_stitch_length_mm | 0 | Nonnegative warning threshold no greater than the effective movement limit |
| maximum_curve_deviation_mm | 0.01 | Positive rail flattening tolerance, independent of needle pitch |
| guide_projection_tolerance_mm | 0.01 | Nonnegative permitted distance to a measured rail |
| rail_alignment_mode | AUTO | AUTO, AS_AUTHORED or REVERSE_RIGHT |
| allow_tapered_ends | False | Allow exact common endpoints on open columns |
| starting_rail | LEFT | LEFT or RIGHT, preserving the rail identities |
| reverse_direction | False | Reverse the traversal on both aligned rails |
| closed_column_seam | 0 | Fraction in [0, 1) of natural centerline length. Nonzero requires a closed column |
| adaptive_density_enabled | False | Adjust advance to local rail progression |
| minimum_pitch_ratio | 0.75 | Lower quality limit for same-side pitch, in (0, 1] |
| maximum_pitch_ratio | 1.25 | Upper quality limit for same-side pitch, at least 1 |
| short_stitch_control_enabled | False | Allow selected interior penetrations on the compressed edge |
| short_stitch_threshold_mm | None | Positive local spacing threshold with control enabled. Otherwise use the lower pitch limit |
| retraction_fraction | 0.25 | Fraction of local width toward the opposite rail, strictly between 0 and 0.5 |
| split_strategy | UNIFORM | UNIFORM or STAGGERED. Staggering requires split settings |
| maximum_generated_stitches | 100000 | Integer 1 through 1000000 including all split movements |

These are configurable numerical and quality policies. No settings have been certified for a particular machine or fabric.

## Rail correspondence

1. Revalidate immutable inputs. Polyline closure is implicit and closed vector paths have an explicit final segment. Schema 1 rejects adjacent coincident vertices within 1e-9 mm per axis. For raw repeated inputs, callers can explicitly use geometry.cleanup.deduplicate before constructing a rail. PathMeasure uses adaptive De Casteljau subdivision, the requested rail deviation and a separate 0.001 mm length error budget. Every authored junction remains a measured vertex.
2. Reject self-intersections, overlaps, interior contacts and crossings. Closed rails must be strictly nested. A permitted open taper may meet at the first or last station. Compensation of a zero-width tip fails because there is no cross-column direction there.
3. AUTO compares direct and reversed endpoint distance sums. Unambiguous ordered guide constraints take precedence. Unresolved equal costs fail. Closed rails use matching winding. Without guides AUTO projects the outer start onto the inner rail to establish relative phase. Ambiguous projections require a guide. Manual alignment still passes the geometric checks.
4. Each LineSegment guide runs from left to right. Project endpoints onto the measured rails within the configured tolerance, accepting schema-coincident endpoints. Reject ambiguous projections, mismatched cap guides, crossing guides and repeated or out-of-order anchors. Closed guides must progress in one cycle. Unwrap at the first guide and restore the left seam. No guide or vertex index matching is inferred from rail lengths.
5. With no interior constraints use the same normalized arc fraction on the aligned rails. Between guide pairs (a,b) and (c,d), the rail distances are a+t(c−a) and b+t(d−b), for t in [0,1]. Combine the breakpoints from **both** rails in this interval. Each rail position and their midpoint then vary linearly within each resulting cell. The midpoint polyline therefore represents the complete mapped centerline of the linearized rails. It is a sampling reference, independent of the medial axis.
6. Test the signed cross product of each boundary advance with both bounding rungs. A consistent nonzero sign throughout the cells prevents local folds, with the explicit tip exception. The minimum width within a cell is the distance from zero to the segment between its two width vectors. Reject an interior collapse, a non-simple midpoint path or an invalid ribbon. The centerline prefix table supports binary-search lookups. Guide knots control cross-section direction without requiring consecutive hits at the same longitudinal position.

The calculation uses units in the last place (ULPs) to distinguish floating-point roundoff from a physical tolerance. Preparation rejects a requested curve tolerance below 16 ULPs of the largest coordinate or rail length. Within each guide interval, interior breakpoints indistinguishable in left arc distance at 16 ULPs of the longer rail length are coalesced. Pitch warnings allow 32 ULPs of rail length. Maximum movement checks apply to each represented piece without that allowance.

## Density, turning and traversal

Uniform mode balances the entire length using ceil(length / target advance), treating ratios within eight ULPs of an integer as exact. An open column has at least one movement and reaches the last cross-section. Each new pass alternates sides. There is no additional end cap. Entry and exit hints are hard constraints on final needle coordinates within schema coincidence. For an open exit on the other side, one extra interval is permitted if the nominal advance ratio remains above the configured lower limit. Otherwise adjust the starting rail, direction or pitch.

Closed columns start at the requested centerline fraction, wrap exactly once in the chosen direction and use an even count of at least four. The last crossing ends on the starting rail at the seam. The seam return is included once in commands, and cyclic spacing uses the seam as a single station. No connecting travel crosses the hole.

Adaptive mode forms a second cumulative index. For local centerline, inner and outer advances C, I and O, feasible sampling weight W lies between O / maximum_pitch_ratio and I / minimum_pitch_ratio. Choose the outer advance capped by the upper bound. If infeasible, retain C and flag a density conflict. Balance the total weighted distance, then invert it back to centerline distances. This prioritizes outer-edge coverage until inner-edge crowding limits it. Discrete interval counts and turn geometry can still violate preferred ratios. Actual results are measured and reported.

Abrupt turns retain their rail vertices and guide knots. The result records maximum rail and centerline direction changes. The engine validates the entire alternating polyline for self-crossing and containment using GEOS, including the interior hole. A second check permits boundary roundoff using a mitered buffer distance of at most 32 coordinate ULPs capped at 1e-9 mm. Unsupported folds and shortcuts require additional guides, closer spacing or separate columns. No artistic corner layout is invented.

## Short stitches, compensation and splitting

Short physical movements and narrow cross-sections produce separate preference warnings. Retraction applies only to local same-side compression. Inspect alternate interior candidates on each rail. Require both neighboring gaps below threshold, less rail travel than the corresponding centerline interval and sufficient remaining width. Leave the seam, end positions, mandatory guide locations and intervening full-edge hits intact. Move selected hits inward by the configured fraction. Recheck the traversal. Count nominal and retained full-edge gaps separately, including the cyclic return. This strategy can leave unresolved warnings.

Signed compensation is **per side**. At a valid rung with unit direction u, move the left position by −c u and the right by +c u. Width becomes w + 2c. Validate the original traversal first. Build separate adjusted boundaries at mapped knots and sampled positions, check cell orientation, collapse and polygon topology, then check all adjusted movements against that ribbon. Between these stations the compensated boundary is piecewise linear. This is an explicit geometric adjustment with no fabric prediction.

Split only after compensation and retraction. With no split settings any diagonal above the hard maximum fails. Otherwise for movement length L and piece limit M use N = ceil(L / M) pieces. UNIFORM places interior hits at j/N. STAGGERED shifts each interior fraction to (j+δ)/N, with δ limited to the lesser of 0.2 and half the available relative piece slack. Alternating traversal reverses the physical shift. With zero slack it becomes uniform. Keep the exact original endpoint and validate every represented piece against the limit. Zero-length or unrepresentable movements fail atomically.

## Underlay

`object.stitch.underlay` lists the layers in sewing order. CENTER_RUN, EDGE_RUN and ZIGZAG are generated. TATAMI on Satin fails with UNSUPPORTED_UNDERLAY. NONE generates nothing and leaves every other output unchanged. The result returns `underlay_start` and `underlay`, separate from `initial_position` and `commands`. Statistics describe the top stitches only.

| Layer | Path |
| --- | --- |
| CENTER_RUN | Along the center and back through the same holes |
| EDGE_RUN | Out along the far rail, across, and back along the near rail |
| ZIGZAG | Out and back between both insets. `spacing_mm` is the advance per crossing. The second pass takes the opposite sides |

- Every layer covers the column twice, so it starts and ends beside the first top penetration. On a closed column it goes around twice. The last stitch of the last layer lands exactly on that penetration.
- Paths follow the same guided sections as the top stitches, on the **uncompensated** column. Every other penetration stays at least the inset from both rails, measured perpendicular to the rail. Open columns are inset at both ends too. A straight stitch on a curve may cut at most 0.05 mm, or half the inset if smaller, into the inset, so stitches get shorter on tight curves.
- With positive pull compensation the first top penetration lies outside the uncompensated column. Only the arriving stitch leaves the column, by at most the compensation.
- No stitch exceeds the layer's `stitch_length_mm`, the split piece or the maximum stitch length, whichever is smallest. Zigzag crossings are split to fit. Underlay counts against `maximum_generated_stitches`.
- Center run and Edge run keep stitches along their lanes at 0.15 mm or longer, because DST cannot hold shorter ones. Where curves or uneven rails put lane points closer together, the points are merged. If that cannot stay inside the inset, the layer is skipped with an UNDERLAY_SKIPPED warning.
- `inset_mm` is optional per layer. Without it the engine uses 0.5 mm. That default is part of every saved plan and must never change. A different starting value belongs in the Properties panel.
- Edge run and Zigzag need more than 0.1 mm between the two insets. Center run needs the inset on both sides. If a layer does not fit everywhere, the whole layer is skipped with an UNDERLAY_SKIPPED warning and the other layers still sew. A 1 mm column with the 0.5 mm inset keeps Center run and skips the other two.

The starting values of 2.5 mm length, 2 mm zigzag spacing and 0.5 mm inset are guesses. **Nothing here has been tested on fabric.** For a later sew-out, run this from backend:

```powershell
.\.venv\Scripts\python.exe -m benchmarks.underlay_sewout
```

It writes a DST, a thread sheet and an editable project into a new `.tools\underlay-sewout-*` folder. Five 6 × 20 mm columns stand 6 mm apart. From left to right, and in sewing order: **None, Center run, Edge run, Zigzag, Edge run + Zigzag**. `--length`, `--spacing` and `--inset` change the values. The same folder receives the [fill comparison](TATAMI_FILL_ENGINE.md#underlay).

## Measurements and diagnostics

Statistics distinguish traversal_count, stitch_count and additional_split_count. The box includes the initial needle and all underlying endpoints. Collinear split pieces remain within those bounds. Length statistics use every emitted movement. Width extrema refer to the original mapped sections, with the mean approximated by centerline-weighted Simpson integration per cell. Rail lengths and midpoint length are measured on the original linearization.

reference_advances summarizes consecutive centerline distances. reference_pitch_mm is twice their average. left_pitch and right_pitch measure same-side arc distances on the original rails, including nominal stations later retracted. left_edge_pitch and right_edge_pitch exclude retracted hits. Each spacing summary contains count, minimum_mm, maximum_mm and average_mm. With no gaps it is None. Split points never count as edge hits. shortened_penetrations counts retractions. compensated_positions includes the initial position and any final seam return. quality_warnings counts emitted warnings. Total needle movement is neither physical thread consumption nor a production time estimate.

Diagnostics carry severity, code, a message, source object when available, and applicable rail, longitudinal coordinate, zero-based stitch index, measurement and constraint.

| Severity | Codes and response |
| --- | --- |
| Information | RIGHT_RAIL_REVERSED records an alignment decision |
| Warning | INNER_RAIL_CONGESTION, OUTER_RAIL_SPACING_EXCEEDED and DENSITY_CONFLICT identify spacing tradeoffs. Review guides, pitch ratios and retraction |
| Warning | NARROW_COLUMN and SHORT_STITCH flag geometric width and actual movements separately |
| Warning | UNDERLAY_SKIPPED names an underlay layer that does not fit the column |
| Error | UNSUPPORTED_UNDERLAY requires a different underlay for Satin |
| Error | INVALID_PARAMETERS, INVALID_SATIN_GEOMETRY, RAIL_SELF_INTERSECTION and RAIL_CROSSING require corrected source data |
| Error | AMBIGUOUS_RAIL_ALIGNMENT, INVALID_DIRECTION_GUIDE, CROSSING_DIRECTION_GUIDES and NON_MONOTONIC_CORRESPONDENCE require corrected orientation or ordered guides |
| Error | COLLAPSED_CROSS_SECTION, UNSUPPORTED_CORNER and STITCH_OUTSIDE_COLUMN require adjusted rails, guides or pitch |
| Error | INVALID_SEAM, ENTRY_EXIT_CONFLICT and INVALID_COMPENSATION require compatible placement or compensation |
| Error | SPLIT_SATIN_REQUIRED, MAXIMUM_LENGTH_EXCEEDED, GENERATION_LIMIT_EXCEEDED and NUMERICAL_PRECISION_LIMIT require reviewed limits or geometry |

All outputs use absolute positions. The [sequencer](STITCH_SEQUENCE_ENGINE.md) validates source freshness, palette and entry positioning before appending the fragment. A draft StitchPlan can consume the commands. Finalization still requires one trailing END from the plan owner. Satin generation inserts no jumps, trims, tie stitches, color changes, stops or END. Underlay is returned apart from the top commands.

## Executable examples

Run these examples from backend with the project interpreter. The five rows show straight, guided cubic, variable-width, uniform split and compensated satin. Each row prints command count, initial position and the first three targets. Only the display is rounded.

```python
from app.domain.geometry import CubicBezierSegment, LineSegment, Point2D
from app.domain.parameters import SatinStitchParameters, SplitSettings, Underlay, UnderlayLayer
from app.engines.satin_stitch import SatinOptions, Status, column_from_rails, generate

def point(x, y=0):
    return Point2D(x=x, y=y)

def line(y0, y1):
    return LineSegment(start=point(0, y0), end=point(20, y1))

def curve(y):
    return CubicBezierSegment(start=point(0, y), control1=point(6, y+6),
                              control2=point(14, y-6), end=point(20, y))

def settings(comp=0, split=False):
    return SatinStitchParameters(
        spacing_mm=0.4, maximum_stitch_length_mm=3 if split else 10,
        pull_compensation_mm=comp,
        underlay=Underlay(layers=(UnderlayLayer(kind="NONE"),)),
        split=SplitSettings(maximum_piece_length_mm=3) if split else None,
    )

options = SatinOptions(spacing_convention="SAME_SIDE")
straight = column_from_rails(line(0, 0), line(4, 4))
guide = LineSegment(start=point(10), end=point(10, 4))
examples = [
    (straight, settings()),
    (column_from_rails(curve(0), curve(4), (guide,)), settings()),
    (column_from_rails(line(0, 0), line(2, 6)), settings()),
    (column_from_rails(line(0, 0), line(8, 8)), settings(split=True)),
    (straight, settings(comp=0.2)),
]
for column, parameters in examples:
    result = generate(column, parameters, options=options)
    assert result.status == Status.SUCCESS, result.diagnostics
    start = result.initial_position
    print(len(result.commands), (start.x, start.y),
          [(round(c.target.x, 6), round(c.target.y, 6)) for c in result.commands[:3]])
```

```text
100 (0.0, 0.0) [(0.2, 4.0), (0.4, 0.0), (0.6, 4.0)]
108 (0.0, 0.0) [(0.142888, 4.139123), (0.289542, 0.274268), (0.44001, 4.40515)]
101 (0.0, 0.0) [(0.19802, 2.039604), (0.39604, 0.0), (0.594059, 2.118812)]
300 (0.0, 0.0) [(0.066667, 2.666667), (0.133333, 5.333333), (0.2, 8.0)]
100 (0.0, -0.2) [(0.2, 4.2), (0.4, -0.2), (0.6, 4.2)]
```


## Reproducible benchmarks

From backend run `.\.venv\Scripts\python.exe -m benchmarks.satin_stitch`. The script uses the repository fixtures. On Windows 10 x64 build 19045, Intel Family 6 Model 78 Stepping 3, CPython 3.11.0, Pydantic 2.14.4, Shapely 2.1.2 and GEOS 3.13.1, the following run used one warm-up and three perf_counter measurements of generation. A separate tracemalloc run measured peak Python allocations, excluding prebuilt inputs and native GEOS memory. Other checks ran on this host. These timings vary with load and are excluded from test assertions.

All cases use 0.4 mm SAME_SIDE. The straight cases have 4 mm width. The translated cubic pair above has three guides at x = 4.8125, 10 and 15.1875 mm in this benchmark.

| Input | Traversals | Commands | Median ms | Range ms | Peak MiB |
| --- | ---: | ---: | ---: | ---: | ---: |
| Straight 200 mm | 1000 | 1000 | 93.589 | 90.160–104.169 | 1.48 |
| Straight 2000 mm | 10000 | 10000 | 1742.878 | 1330.609–1917.619 | 14.14 |
| Straight 20000 mm | 100000 | 100000 | 14306.334 | 10312.158–15476.289 | 141.15 |
| Guided cubic, 20 mm span | 108 | 108 | 227.596 | 194.460–356.474 | 0.40 |
| Width 2 to 6 mm over 200 mm | 1001 | 1001 | 195.506 | 145.365–412.275 | 1.48 |
| 256 vertices per rail, radii 20 and 25 mm | 708 | 708 | 404.202 | 321.335–505.147 | 1.26 |
| Width 8 mm over 200 mm, 3 mm pieces | 1000 | 3000 | 202.994 | 152.275–218.230 | 3.49 |
| Straight 200 mm, +0.2 mm per side | 1000 | 1000 | 619.857 | 461.877–855.372 | 2.27 |

### Cost of underlay

The table above predates underlay. On 2026-12-31 the previous and the new code ran alternately in one session, with underlay off. Median ms, previous / new: straight 1000 45.8 / 39.0, guided cubic 69.0 / 66.0, variable width 45.2 / 48.0, 256-vertex ring 79.2 / 86.8, split 70.7 / 66.9, compensated 134.5 / 134.6. The differences go both ways and are within the noise of a busy host. With underlay on, the same ring took 84 ms with None, 94 ms with Center run and 194 ms with Edge run + Zigzag (best of three).

## Limits and verification

The main costs are preparation of paired cells and constrained guide projections, validation of entire polylines and compensated boundaries, and allocation of validated commands and statistics. Lookup takes logarithmic time in the number of mapped knots. Guides require a search on each measured rail. The projection budget is 5 million guide and vertex pairs. Station and command limits bound Python allocations, with an absolute ceiling of one million each. Extra split commands count against the configured limit. Prepared knots, samples and output occupy memory proportional to their counts. Native allocations and worst-case topology costs depend on GEOS.

The [tests](../backend/tests/satin_stitch) check reference coordinates, mapped sections, full traversal containment, density, seam closure, limits, diagnostics and schema round-trips. Accuracy for curved inputs is relative to their linearization. Tiny details, extremely large coordinates and geometry close to contact may exceed the available precision. Use explicit guides or subdivide the artwork when correspondence is ambiguous. Arbitrary polygons, branches, self-crossing rails and folded ribbons are unsupported. This engine cannot determine ideal thread coverage, tension, stabilization, fabric distortion or needle safety. No machine sew-out or fabric test has been performed.
