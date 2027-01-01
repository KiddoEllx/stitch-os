# Tatami fill engine | Phase 01, Step 1.6

The [Python package](../backend/app/engines/tatami_fill) creates **independent STITCH fragments** for the intervals of a parallel row fill. Never concatenate commands from different fragments without positioning at each required start. That would add movement through holes or outside the artwork.

## Public contract

`generate(source, parameters=None, *, options=TatamiOptions(), source_revision=None)` returns a frozen TatamiFillResult. It uses [schema 1](EMBROIDERY_DATA_MODEL.md) and the [geometry engine](GEOMETRY_ENGINE.md) without desktop, server, database or encoding services.

- Supply PolygonGeometry, a closed Polyline or VectorPath, or a nonempty list or tuple of disjoint PolygonGeometry values. Supply TatamiFillParameters separately. Open paths, images, unsupported collections and incompatible geometry fail.
- Alternatively supply one TATAMI_FILL EmbroideryObject with its own parameters. The caller selects the object regardless of lock and visibility. The engine carries source_object_id, thread_id and optional nonnegative source_revision. It leaves entry and exit hints with the object for later positioning.
- models.py contains TatamiOptions, StaggerMode, stagger_pattern, FillDiagnostic, FillFragment, FillRow, FillStatistics and TatamiFillResult. Status and Severity are shared with running stitches. preparation.py handles linearization, topology, offsets, clipping, containment and edge proximity. sampling.py generates positions. underlay.py generates the [underlay](#underlay) runs. engine.py publishes complete results and measures command lengths.
- A result contains validated parameters, resolved options, references, status, diagnostics, effective_regions, rows, statistics, underlay and underlay_regions. Its fragments property iterates through rows into a tuple of independent fragments in preferred order. There is no aggregate command stream.
- FillRow contains row_id, perpendicular offset_mm, longitudinal stagger_mm, reversed and fragments. FillFragment contains region_id, row_id, interval_id, the original directed clipped interval, required initial_position, commands and final_position. The final position is the last target. Every target is an absolute schema 1 Stitch. Initial positioning is external.
- region_id indexes effective_regions. With zero compensation, this follows source order. With compensation, this follows canonical offset output order. interval_id is the zero-based rank on the entire row in increasing longitudinal order. Identity survives traversal reversal. Treat these as local identifiers for a particular generation request.

## Editable parameters and transient options

The source supplies positive row_spacing_mm and stitch_length_mm, angle_deg in [0, 360), optional Stagger, finite signed pull_compensation_mm and ordered Underlay. The underlay layers on the object generate separate runs, see [Underlay](#underlay). Nonzero compensation selects UNIFORM_OFFSET. Zero selects NONE. A positive edge inset explicitly replaces the default exact endpoint policy. No separate enable flags can contradict these choices.

| TatamiOptions | Default | Meaning |
| --- | --- | --- |
| origin | (0, 0) | Design-space Point2D shared by both grids |
| row_phase_mm | None | Half the row spacing when omitted, otherwise a signed normal offset |
| distribution_mode | None | GLOBAL_STAGGER_GRID with Stagger, otherwise BALANCED. Explicit FIXED_INTERVAL also supported |
| maximum_stitch_length_mm | None | Optional strict ceiling on every represented movement, at least the target |
| minimum_preferred_stitch_length_mm | 0 | Nonnegative preference up to the target, also used to check close boundary hits |
| maximum_curve_deviation_mm | 0.01 | Positive geometric approximation tolerance |
| alternate_row_direction | True | Reverse odd signed grid rows |
| reverse_start | False | Invert every row preference, including row zero |
| edge_inset_mm | 0 | Nonnegative distance from each end along a clipped interval |
| short_stitch_control_enabled | True | Permit local adjustments for a positive minimum |
| maximum_preferred_row_spacing_mm | None | Optional positive warning threshold |
| maximum_generated_rows | 100000 | Positive integer, at most 100000 |
| maximum_generated_fragments | 100000 | Positive integer, at most 500000 |
| maximum_generated_stitches | 100000 | Positive integer, at most 1000000 |

These are computational settings. None represents a machine recommendation. Model constructors reject malformed settings including non-finite values. Generation revalidates inputs, checks combinations and reports failures. Existing schema 1 projects and plans need no migration. Stagger remains serializable on the object. Retain transient options, the source revision and implementation version separately for regeneration.

## Geometry preparation and compensation

Validate structural closure and finite coordinates. Closed polylines omit the repeated start. Vector paths include their closing segment. Adaptive De Casteljau flattening preserves explicit joins, removes exact consecutive subdivision duplicates and reserves the path join error from the requested tolerance. Schema 1 rejects adjacent vertices coincident within 1e-9 mm per axis. Raw inputs needing deduplication can use explicit geometry cleanup before construction.

Validate the complete shell and holes with GEOS. Reject invalid rings, self-intersections and misplaced holes. A spatial index detects touching or overlapping source components. If the desired artwork is their union, request `boolean(Operation.UNION, polygons)` from app.geometry.polygons explicitly before generation. No invalid input is repaired automatically.

Compute original area excluding holes and axis-aligned bounds on the linearized geometry. Uniform compensation calls the existing polygon offset engine on the combined region with MITER joins and miter limit 5. Positive distances expand exteriors and shrink holes. Negative distances do the reverse. Recompute bounds, area and rows on the resulting components. Check for vanished components, splitting, merging and hole changes. A change exceeding 10% of source area produces a review warning, a geometric heuristic only. Complete erosion produces no commands. Original editable paths stay unchanged. Directional or fabric-dependent distortion models are outside this implementation.

## Fill coordinates and clipping

All design coordinates and lengths use binary64 millimeters with +X right, +Y up and counterclockwise degrees from +X. For angle θ, the unit row direction D is (cos θ, sin θ) and its left normal N is (−sin θ, cos θ). The physical position is O + u D + v N. A 90° row therefore points up and increasing v moves left.

Row k lies at v = row_phase_mm + k × row_spacing_mm. Signed integer multiplication avoids incremental drift. The default half-step grid gives 0.5 through 9.5 mm for a 10 mm high rectangle starting at y = 0 with 1 mm spacing. The reference is the shared origin. To center the same pattern relative to translated artwork, translate the origin too. Missing rows leave gaps in the identifiers. Setting phase to zero deliberately admits aligned boundary rows.

The shared Step 1.3 clipping loop operates on a prepared polygon per component. It projects the bounds, tightens the normal range for oblique single polygons and limits candidate rows before allocation. It intersects each probe with the complete region. Boundary segments, including hole edges, are permitted. Isolated tangent points are excluded. Edges meeting at vertices can yield separate touching fragments. Never bridge a missing interval. The clipper checks entire segments with GEOS covers, including the existing inward retry of up to 512 coordinate ULPs for roundoff at slanted boundaries. Positive intervals below schema resolution can fail explicitly.

Group the resulting intervals by signed row index across components. Sort by increasing u, sample in that order, then reverse the sampled positions and fragment order for a reversed row. Even and odd parity depend on k, including negative k. The first visible row may have a negative or odd index. Reversal changes traversal only. The geometric angle and grid are unchanged. A final covers check on the actual polyline of each fragment validates every represented chord against its own effective component. No exterior buffer is used.

## Penetration patterns and boundary behavior

Apply the requested inset symmetrically along each interval. If it consumes an interval the whole request fails. For usable length L and longitudinal target T, sample as follows.

1. **BALANCED** uses max(1, ceil(L / T)) equal movements, treating near-integral ratios within eight ULPs as integral. With an explicit larger maximum, one fewer movement can improve a short balanced grid.
2. **FIXED_INTERVAL** starts at the positive-direction interval start, takes whole steps T and retains the positive final residual. Reversal moves that residual to the first traversal movement.
3. **GLOBAL_STAGGER_GRID** takes interior positions u = m T + phase(k) for integer m. Each interval clips the same grid. It never restarts at a hole or island. An authored Stagger requires this distribution.

Use `stagger_pattern(StaggerMode.HALF_STAGGER)` to create schema 1 Stagger. For offset fraction f and repeat count R, phase(k) = T × fractional_part((k mod R) × f). Compute the modular product with the stored binary64 fraction's integer ratio. The offset per row in mm is T × f. The cycle resets explicitly. A custom pattern can use `Stagger(offset_fraction=0.375, cycle_rows=5)` directly or via CUSTOM_REPEAT with the custom keyword.

| Pattern | First cycle at 4 mm target |
| --- | --- |
| NONE | 0 |
| HALF_STAGGER | 0, 2 |
| THIRD_STAGGER | 0, 4/3, 8/3 |
| QUARTER_STAGGER | 0, 1, 2, 3 |
| CUSTOM_REPEAT example | 0, 1.5, 3, 0.5, 2 |

The grid keeps exact endpoints and excludes interior samples within eight longitudinal ULPs of them. For a short residual, optionally remove a sample when the combined length fits the ceiling, or rebalance the two adjacent movements. With no explicit maximum, use the target for these merging decisions. Mandatory endpoints stay in place. Very short intervals still produce a movement and warnings. When a represented distance exceeds a strict maximum through roundoff, use available residual slack to reduce the grid step by eight coordinate ULPs. If there is insufficient slack, retry with one extra balanced movement. This can locally override staggering even when optional redistribution is disabled. Every emitted length must be positive and within the exact configured maximum.

## Underlay

`object.stitch.underlay` lists the layers in sewing order. EDGE_RUN and TATAMI are generated. CENTER_RUN and ZIGZAG on a fill fail with UNSUPPORTED_UNDERLAY. NONE generates nothing and leaves every other output unchanged. The result returns the runs in `underlay` and the regions they belong to in `underlay_regions`, separate from `rows`. Each UnderlayFragment is one continuous run with its own region_id, kind, initial_position and commands. Statistics describe the top rows only.

| Layer | Path |
| --- | --- |
| EDGE_RUN | Once around the outer boundary and every hole, each as its own run |
| TATAMI | Rows at the top angle plus 90°, exactly `spacing_mm` apart and centered in the area. Neighboring rows are joined by a sewn stitch where that stitch stays inside the inset. Otherwise a new run starts |

- Every layer is inset from the **uncompensated** boundary. `region_id` in the underlay indexes those source regions, not effective_regions. Needles stay at least the inset away from the edge. A chord along a curve may cut at most 0.05 mm, or half the inset if smaller, into it. Merged close points may too.
- No stitch crosses a hole or passes between regions. Separate runs are reached by the ordinary travel and trim rules of the [sequencer](STITCH_SEQUENCE_ENGINE.md#underlay).
- All underlay of all regions sews before the first top row. The rows keep their order, because they already alternate between regions. Within a region the layers sew in object order.
- `stitch_length_mm` may not exceed `maximum_stitch_length_mm`, which is 4 mm in the app. Longer values fail with INVALID_STITCH_LENGTH. Underlay counts against `maximum_generated_stitches`. Stitches keep the 0.15 mm minimum of [decision 049](DECISIONS.md#049--merge-underlay-lane-points-that-are-too-close-to-sew).
- A region without top rows gets no underlay. A layer that does not fit a region is skipped there with UNDERLAY_SKIPPED, and the other layers still sew. The same happens if its geometry cannot be computed. UNDERLAY_PARTIAL says that a layer sews but leaves out a narrow part, for example a neck narrower than twice the inset.
- UNDERLAY_PARTIAL also reports a part that Fill rows miss, for example a 2 mm arm that lies between two rows 3 mm apart. It appears when more than 1 mm² of the area inside the inset is farther than `spacing_mm` from everything sewn there, measured within the area and not across a gap. Every layer counts, so Edge run + Fill normally has no such part. `constraint_mm` is the row spacing. The check never changes a stitch. See [decision 053](DECISIONS.md#053--report-fill-parts-that-no-underlay-row-reaches).
- With negative pull compensation beyond the inset, underlay can reach outside the smaller top fill.
- `inset_mm` is optional per layer. Without it the engine uses 0.5 mm. That default is part of every saved plan and must never change. A different starting value belongs in the Properties panel.

The starting values of 3 mm length, 3 mm row spacing and 0.5 mm inset are guesses. **Nothing here has been tested on fabric.**

On the 20 × 10 mm example with a 4 × 4 mm hole, without ties:

| Underlay | Stitches | Trims | Jumps | DST bytes |
| --- | ---: | ---: | ---: | ---: |
| None | 46 | 4 | 13 | 728 |
| Edge run | 74 | 4 | 16 | 821 |
| Fill | 73 | 4 | 16 | 818 |
| Edge run + Fill | 101 | 4 | 18 | 908 |

These settings add no trim. Others can. With 2 mm fill rows, Edge run + Fill needs 6 trims because more rows end at the hole.

For a later sew-out, run this from backend:

```powershell
.\.venv\Scripts\python.exe -m benchmarks.underlay_sewout
```

Beside the [Satin columns](SATIN_STITCH_ENGINE.md#underlay) it writes `fill-underlay-sewout` as a DST, a thread sheet and an editable project, and `fills.json`, into the new `.tools\underlay-sewout-*` folder. Four 20 × 20 mm fills with 0.4 mm rows stand 6 mm apart in two rows. The sewing order is:

1. **Top left: None**
2. **Top right: Edge run**
3. **Bottom left: Fill**
4. **Bottom right: Edge run + Fill**
5. After one color change, the outlines of the four fills in the same order

The outlines follow the drawn edge, so a gap or overlap against the fill shows how far the fabric moved. `--fill-length`, `--fill-spacing` and `--fill-inset` change the underlay of the fills.

## Coverage, diagnostics and sequencing

The engine counts rows with intervals, fragments, intervals, represented and unrepresented effective components, and actual STITCH commands. Statistics include input and effective bounds and areas, needle bounds including initial positions, shortest, longest and average movement, summed within-fragment distance, commands per stitched mm, target, angle, stagger, short movements, adjusted movements and warning count. Adjustments count affected output movements. An interval redistributed as a whole counts all of its movements.

Average and maximum row gaps use differences of successive nonempty row offsets and include gaps across empty space. Fewer than two rows gives no gap statistic. Zero output gives no needle bounds or length extrema and no longitudinal density. A spatial index checks boundary hits on different fragments against the minimum preference and reports the first close pair. A represented component can still have unsampled narrow branches. Row presence and length metrics cannot establish physical thread coverage, consumption or production time.

| Status | Diagnostic codes and action |
| --- | --- |
| SUCCESS | An optional PLACEMENT_DEFERRED reminder leaves object hints for sequencing |
| WARNING | UNREPRESENTED_REGION and EMPTY_FILL_REGION suggest revising phase, spacing or compensation |
| WARNING | COMPENSATION_COLLAPSE, COMPENSATION_TOPOLOGY_CHANGE and COMPENSATION_AREA_CHANGE require review of the adjusted geometry. Collapse locations refer to source components |
| WARNING | SHORT_STITCH, SHORT_FILL_INTERVAL, EXCESSIVE_DENSITY and EXCESSIVE_ROW_SPACING identify residual or coverage preferences |
| WARNING | UNDERLAY_SKIPPED and UNDERLAY_PARTIAL name an underlay layer that does not fit a region or part of it |
| ERROR | UNSUPPORTED_UNDERLAY requires a different underlay for Tatami |
| ERROR | INVALID_PARAMETERS, INVALID_STITCH_LENGTH and INVALID_STAGGER_CONFIGURATION require consistent parameters |
| ERROR | INVALID_FILL_GEOMETRY and INVALID_HOLE require corrected boundaries or explicit separation |
| ERROR | SHORT_FILL_INTERVAL can also reject an impossible inset. ZERO_LENGTH_INTERVAL, MAXIMUM_LENGTH_EXCEEDED and STITCH_OUTSIDE_REGION reject unsafe movement |
| ERROR | GENERATION_LIMIT_EXCEEDED and NUMERICAL_PRECISION_LIMIT call for reviewed budgets, spacing, scale or reference origin |

Diagnostics include severity, code, message and available object, component, row, interval, zero-based local stitch index, measurement and constraint. An error returns no partial rows, commands or statistics. Warnings may accompany empty output. Inspect status, warnings and represented regions before consumption.

The [Stitch Sequence Engine](STITCH_SEQUENCE_ENGINE.md) checks source freshness, resolves the thread against the palette and arranges arrival at each initial_position. It preserves the supplied row order and does not route by object hints. A single fragment can supply commands to a draft StitchPlan with that start. The fill engine generates no inter-fragment travel, tie stitches, color operations, trimming or termination commands.

## Executable examples

Run from backend using the project interpreter. Each header prints name, rows, fragments, stitches and stitched millimeters. Each following line prints the effective region ID and one fragment on the selected row. The first coordinate is the required starting position. Rounding applies only to the display.

```python
from app.domain.geometry import Point2D, PolygonGeometry, Polyline
from app.domain.parameters import TatamiFillParameters, Underlay, UnderlayLayer
from app.engines.tatami_fill import (
    StaggerMode, Status, TatamiOptions, generate, stagger_pattern,
)

def rectangle(x, y, w, h):
    corners = [(x, y), (x+w, y), (x+w, y+h), (x, y+h)]
    return Polyline(points=tuple(Point2D(x=a, y=b) for a, b in corners), closed=True)

def settings(angle=0, mode=StaggerMode.NONE):
    return TatamiFillParameters(
        angle_deg=angle, row_spacing_mm=1, stitch_length_mm=4,
        stagger=stagger_pattern(mode), pull_compensation_mm=0,
        underlay=Underlay(layers=(UnderlayLayer(kind="NONE"),)),
    )

box = PolygonGeometry(exterior=rectangle(0, 0, 20, 10))
hole = PolygonGeometry(exterior=box.exterior, holes=(rectangle(8, 3, 4, 4),))
island = PolygonGeometry(exterior=rectangle(30, 0, 8, 10))
options = TatamiOptions(row_phase_mm=0.5, maximum_stitch_length_mm=4)
cases = [
    ("rectangle", box, settings(), 0),
    ("hole", hole, settings(), 3),
    ("half", box, settings(mode=StaggerMode.HALF_STAGGER), 1),
    ("rotated", box, settings(45), 0),
    ("islands", [box, island], settings(), 0),
]
for name, source, parameters, row_id in cases:
    result = generate(source, parameters, options=options)
    assert result.status == Status.SUCCESS, result.diagnostics
    stats = result.statistics
    print(name, stats.row_count, stats.fragment_count, stats.stitch_count,
          round(stats.movement_length_mm, 6))
    row = next(row for row in result.rows if row.row_id == row_id)
    for fragment in row.fragments:
        positions = [fragment.initial_position, *(c.target for c in fragment.commands)]
        print(fragment.region_id, [(round(q.x, 6), round(q.y, 6)) for q in positions])
```

```text
rectangle 10 10 50 200.0
0 [(0.0, 0.5), (4.0, 0.5), (8.0, 0.5), (12.0, 0.5), (16.0, 0.5), (20.0, 0.5)]
hole 10 14 46 184.0
0 [(20.0, 3.5), (16.0, 3.5), (12.0, 3.5)]
0 [(8.0, 3.5), (4.0, 3.5), (0.0, 3.5)]
half 10 10 55 200.0
0 [(20.0, 1.5), (18.0, 1.5), (14.0, 1.5), (10.0, 1.5), (6.0, 1.5), (2.0, 1.5), (0.0, 1.5)]
rotated 21 21 60 199.979797
0 [(0.0, 0.707107), (2.323223, 3.03033), (4.646447, 5.353553), (6.96967, 7.676777), (9.292893, 10.0)]
islands 10 20 70 280.0
0 [(0.0, 0.5), (4.0, 0.5), (8.0, 0.5), (12.0, 0.5), (16.0, 0.5), (20.0, 0.5)]
1 [(30.0, 0.5), (34.0, 0.5), (38.0, 0.5)]
```

## Reproducible measurements

Run `.\.venv\Scripts\python.exe -m benchmarks.tatami_fill` from backend. The [benchmark](../backend/benchmarks/tatami_fill.py) uses the repository fixtures. It runs generation once to warm up, three times with perf_counter and once separately with tracemalloc. It checks repeated statistics. Peak allocations exclude prebuilt inputs, native GEOS memory and other process overhead. No timing assertions run in the test suite.

Measured on Windows 10 x64 build 19045, Intel64 Family 6 Model 78 Stepping 3, CPython 3.11.0, Pydantic 2.14.4, Shapely 2.1.2 and GEOS 3.13.1. All inputs use a 4 mm target and hard maximum, 0.5 mm row phase, 1 mm row spacing unless noted, alternating directions and horizontal balanced distribution unless noted.

| Geometry in mm | Rows | Fragments | Stitches | Median ms | Range ms | Peak MiB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 400 × 10 | 10 | 10 | 1000 | 24.520 | 23.825–25.047 | 1.06 |
| 400 × 100 | 100 | 100 | 10000 | 292.533 | 286.346–297.253 | 10.23 |
| 400 × 1000 | 1000 | 1000 | 100000 | 5246.344 | 4266.297–5530.685 | 101.78 |
| 100 × 100 with 100 square holes of side 4 | 100 | 500 | 2300 | 705.294 | 583.548–783.700 | 3.22 |
| 100 islands of 20 × 10 on 24 × 12 grid | 100 | 1000 | 5000 | 864.662 | 844.445–909.458 | 6.68 |
| 200 × 100 at 45°, half stagger | 212 | 212 | 5200 | 366.585 | 314.238–608.415 | 5.60 |
| Four cubic arcs approximating radius 10, spacing 0.2 | 100 | 100 | 430 | 102.283 | 100.120–107.988 | 0.70 |
| 200 × 100 with +0.2 offset | 100 | 100 | 5100 | 189.888 | 187.673–191.806 | 5.31 |

### Cost of underlay

The table above predates underlay. On 2027-01-01 the previous and the new code ran alternately on one Linux host with underlay off. Best of eight in ms, previous / new, over three rounds: 10,000 stitches 53.1 / 52.9, islands 139.9 / 137.7, offset 33.5 / 33.0. The full benchmark shows the same within the noise of the host. With Edge run + Fill at the starting values, the same code took, None / both, best of three:

| Geometry | None | Edge run + Fill |
| --- | ---: | ---: |
| 400 × 10 | 6.4 | 25.0 |
| 400 × 100 | 51.6 | 108.9 |
| 100 holes | 94.0 | 192.2 |
| 100 islands | 150.0 | 404.4 |
| 45°, half stagger | 72.6 | 110.8 |
| Cubic arcs | 16.4 | 22.2 |
| +0.2 offset | 33.2 | 52.5 |

The check for missed parts came later and runs only with Fill. Edge run + Fill without / with it, in ms, best of three over two alternating rounds on one Linux host:

| Geometry | Without | With |
| --- | ---: | ---: |
| 100 holes | 157.9 | 224.7 |
| 900 holes | 1,862.9 | 2,537.3 |
| 100 islands | 302.0 | 398.7 |
| 45°, half stagger | 69.2 | 92.5 |
| Cubic arcs | 19.2 | 20.9 |
| +0.2 offset | 46.5 | 52.8 |

## Limits and verification

Command allocation dominates memory on dense simple rectangles. Hole clipping, spatial queries and full line checks add cost on complex geometry. Components are prepared once for clipping. Interval sorting is local to a row. The combined linearized vertex ceiling is one million. Each component allows at most 100,000 scanline candidates, subject to the configured row and remaining interval budgets plus two possible tangent probes. Emitted row and fragment caps apply to the full request. The geometry engine bounds curve subdivision depth at 32. Native topology operations can consume additional memory. Keep large jobs off the UI thread.

The [test suite](../backend/tests/tatami_fill) checks A–M, rigid transformations, analytic lengths, boundary exclusion, reversal, hard limits and serialization. The 20 × 10 reference with a central 4 × 4 hole produced 184 mm², 14 independent fragments, 46 commands and 184 mm of stitched movement. The numerical equality of area and length here depends on the 1 mm aligned grid. At 45° the unperforated 200 mm² rectangle produced 199.979797 mm of movement.

Approximated curves, near-tangent boundaries and extreme coordinate scales have finite resolution. A strict maximum may change a movement count after rotation or translation at exact limits. Move the reference origin closer to the geometry if grid indices approach 2⁵². Recheck delicate artwork at tighter tolerances. No machine sew-out, fabric distortion, needle safety or stabilization testing has been performed.
