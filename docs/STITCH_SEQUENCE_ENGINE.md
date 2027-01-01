# Stitch Sequence Engine | Phase 01, Step 1.7

The [Python package](../backend/app/engines/stitch_sequence) turns previously generated movements into one finalized [schema 1 StitchPlan](EMBROIDERY_DATA_MODEL.md#plans-and-commands). No UI, network, database or encoder participates. A plan is published only after validation and command replay.

## API and input contract

- `sequence(design, results, *, options=SequenceOptions())` returns SequenceResult. Supply an EmbroideryDesign and a list or tuple containing one successful or warning result per visible generated object. The lookup key is the object ID. Results can arrive in any order.
- From Step 2.12, MANUAL objects supply their own fragment. Omit them from the generator results for both sequence and replay. The first position establishes the start. Each subsequent position consumes one source stitch and becomes one STITCH target in order. Consecutive duplicates and paths without a target fail validation. Intentional returns are valid.
- `replay(plan, design, results, *, options=SequenceOptions())` audits a supplied plan against the same inputs and policy. It re-derives transition expectations from the supplied fragments and walks the actual plan. It never calls a stitch generator. The plan ID is opaque on replay. Sequencing assigns `sequence-{design.id}-r{design.revision}` deterministically. Different options on the same revision can share that ID, so compare the commands and initial state for equality.
- For object-based generation, pass source_revision to each generator. If identity is missing, supply `BoundResult(result, source_object_id, source_revision, thread_id)`. Binding is a caller assertion. It cannot overwrite existing identity, revision or thread values. Generator results do not carry a design ID or source geometry fingerprint. Callers must retain the correct snapshot and must not mix divergent designs with recycled IDs and revision numbers.
- A successful result contains plan, resolved options, provenance, statistics, status and diagnostics. WARNING includes an executable plan with review items. ERROR has no plan, provenance or statistics. Invalid options raise a validation error at construction. Upstream diagnostics retain their original codes, measurements and source context. Inspect warnings even on a valid plan.
- Supply only visible objects in visible layers. Locked objects and layers are still sewn in design order. Locking prevents editing. Hidden inputs, duplicates, missing results, unsupported visible types, wrong generator families, changed parameters, stale revisions, failed generators and mismatched thread IDs fail. Palette identity is by ID even when RGB values agree. A skipped empty fill contributes no selection, movement or control. A fully empty request fails.
- [Running and Triple Running](RUNNING_STITCH_ENGINE.md) and [Satin](SATIN_STITCH_ENGINE.md) each provide one fragment. Verify nonempty finite STITCH commands, preserve backtracks and split targets and check the endpoint by replay. [Tatami](TATAMI_FILL_ENGINE.md) provides rows and fragments in their already sampled order. Retain signed row identifiers, region IDs and interval IDs, including reversed rows. Check effective component coverage for complete polylines. Entry and exit hints never override generated starts and ends.

## Sequence policy

The default SequenceOptions is the conservative preset. `SequenceOptions.diagnostic()` disables the four automatic trim flags for controlled comparisons. A jump can leave a float even if the straight line lies over filled space. Diagnostic mode carries float warnings over excluded, disconnected or unknown space. A color change without cutting an attached thread warns separately.

| Field | Default | Rule |
| --- | --- | --- |
| initial_position, initial_thread_id | None | Independently inherit the first usable source values. Supplied coordinates are absolute mm. The selected initial thread must exist in the palette |
| trim_excluded | True | Cut for travel leaving the same effective Tatami component, including a hole interior |
| trim_disconnected | True | Cut between different components within one fill |
| trim_unknown | True | Cut across a nonzero gap without a reliable shared region, including different objects |
| trim_color_change | True | Cut an attached thread before changing selection even at a common position |
| trim_threshold_mm | None | Optional positive inclusive threshold applied to the entire straight gap before splitting |
| maximum_jump_length_mm | None | Optional positive ceiling per physical JUMP |
| final_trim | False | Cut after any final tie-off and before END |
| tie_in, tie_off | False | Independently enable two real anchoring STITCH commands at applicable boundaries |
| tie_length_mm | 0.5 | Positive maximum excursion in mm |
| maximum_tie_stitch_length_mm | None | Optional additional hard ceiling on anchoring movements only |
| strict_ties | False | Warn and omit an unrepresentable tie. True fails the request |
| stop_after | () | Distinct usable object IDs for one explicit STOP after each object's last source stitch |
| skip_empty_fills | False | Explicitly permit a validated zero-row fill with a warning |
| maximum_source_stitches | 100000 | Original movements only. Positive integer up to 1000000 |
| maximum_total_commands | 500000 | Includes all source stitches, anchors, controls, jumps and END. Positive integer up to 2000000 |

No settings are certified for a machine or fabric. The initial thread is selected and detached even with a supplied start. STITCH establishes attachment. JUMP preserves attachment and moves without sewing. TRIM cuts the active thread. COLOR_CHANGE selects a new detached thread. An uncut old thread may remain physically attached. STOP pauses without changing selection or attachment. END terminates the stream without cutting. Only STITCH and JUMP change position.

### Transition table

| Condition | Actions in order |
| --- | --- |
| No supplied start | Inherit position and thread, optional tie-in, original stitches |
| Supplied start | Necessary color selection, necessary JUMP segments, optional tie-in, originals. No initial cut |
| Same thread, exact common endpoint | Copy originals directly |
| Same thread, unprotected gap | JUMP segments then originals. An attached run continues |
| Protected gap or threshold reached | Optional tie-off, one TRIM, JUMP segments, optional tie-in, originals |
| Thread change | Optional tie-off, one TRIM if any applicable trim rule is enabled, COLOR_CHANGE, necessary JUMP segments, optional tie-in, originals |
| Explicit object STOP | STOP after the last source movement and before processing the next boundary |
| Finalization | Optional tie-off, optional final TRIM, exactly one END |

Trim reasons combine into one action. Equality at a distance threshold triggers it. Exact position equality needs no jump. Distinct positions within the domain coincidence threshold of 1e-9 mm per axis fail with PRECISION_CONFLICT so the actual start is never silently changed. Larger gaps always travel. Jump splitting starts with ceil(distance / maximum), interpolates from the original endpoints and retains the exact target. If binary64 subtraction violates the maximum or duplicates a position, retry with one more segment within budget or fail.

A prepared effective polygon is cached per used Tatami component. Both the complete direct gap and any split polyline must be covered for ordinary attached travel. Outer and hole boundaries are permitted. Hole interiors and exterior shortcuts are excluded. Entire source commands are also checked against the supplied effective region. No global routing or sewn connectors are used.

Anchoring travels out and back along the first source segment at entry or the last at exit. The excursion is bounded by available length, requested tie length and any additional ceiling. A rounding overshoot retries with half the excursion. A tip coincident with the anchor at schema resolution or outside the effective fill is insufficient. TIE_OMITTED warns or INSUFFICIENT_TIE_SPACE fails. Backtracking returns to the exact endpoint. Ties occur at run boundaries, never automatically on every uncut row. This computational strategy has no physical sew-out validation.

The engine defaults stay off. The desktop chooses ties through its [workspace profile](STITCH_VISUALIZATION.md#file-format): `workspace-v1` uses `SequenceOptions()` and `workspace-v2` uses `SequenceOptions(tie_in=True, tie_off=True)`. Both leave strict_ties False, so an omitted tie remains a TIE_OMITTED warning in the viewer. A 20 mm line at 2.5 mm pitch has 8 stitches in v1 and 12 in v2.

### Underlay

A Satin result with [underlay](SATIN_STITCH_ENGINE.md#underlay) supplies two fragments. The first has role UNDERLAY and ordinal 0. The top stitches follow with role SOURCE and ordinal 1. The underlay must end exactly where the top stitches start, so nothing is inserted between them. Positioning and tie-in go before the underlay. Without underlay the object keeps its single SOURCE fragment with ordinal 0. SequenceOptions and the workspace profiles are unchanged.

A Tatami result with [underlay](TATAMI_FILL_ENGINE.md#underlay) supplies each run as its own fragment with role UNDERLAY and a region_id, and without row_id and interval_id. The runs take the first ordinals in their given order and the rows continue the count. Travel, trims and ties between runs, and from the last run to the first row, follow the same rules as between rows. Underlay regions are the ones before compensation, so their numbers can differ from those of the rows. An underlay run and a row are disconnected when their regions do not meet. When such a fill comes first and no initial_position is given, the plan still starts at its first top stitch and jumps to the underlay. Underlay therefore never moves the start of the design or the DST grid.

## Replay, provenance and statistics

sources.py binds and checks the source snapshots. transitions.py builds the commands and contiguous half-open ranges. engine.py validates the plan and independently advances a replay cursor over actual commands. It checks starting positions, threads, original targets, role and payload, attachment, jump segments, protected travel, tie returns, final state and termination. Invalid plans and mismatches fail atomically. The [tests](../backend/tests/stitch_sequence) include deliberately faulty assembly as well as corrupted persisted plans.

Each CommandRange covers zero-based indices [start, stop). Its Source carries object_id, revision, thread_id, zero-based fragment ordinal within the object and optional Tatami region_id, row_id and interval_id. SOURCE and UNDERLAY map one-to-one to local stitch indices by subtracting start. Replay fails with UNDERLAY_MISMATCH unless each underlay leads to the top stitches of the same object and none follows them. A Satin pass must do so directly. Only jumps, trims and ties may lie between the runs of a fill. Outgoing ties, cuts and STOP reference the preceding fragment. Selection, travel and tie-in reference the destination. END references the final fragment. Sequence diagnostics can locate a fragment, local stitch and plan command index when available.

Replay reports original_stitches and original_length_mm for the top stitches, underlay_stitches and underlay_length_mm, tie_stitches and tie_length_mm, travel_mm, logical_jumps, jumps, trims, color_changes, stops, ends, total_commands, fragment_count, warning_count, initial_position, final_position, final_thread_id and thread_attached. stitched_bounds includes both endpoints of each sewn movement. movement_bounds includes initial positioning and jump targets too. Lengths measure needle movement only.

A schema 1 project round-trip retains plan order, initial state and source revision. Options, source results, diagnostic context and command ranges are transient. Keep those inputs for an exact replay audit. Call plan.is_outdated(design) after editing. For Step 1.8, consume a current validated snapshot, follow the cursor from initial_position, distinguish jumps from sewn movements, and use the transient ranges for source selection when available. No visualization is implemented here.

## Executable example and exact replay traces

Run from backend with the project interpreter. The first line of each trace shows case, initial thread, x and y. Each following line starts with the zero-based command index. Each SOURCE coordinate represents a separate original STITCH in order. Controls have no coordinates. Both plans end at (0, 9.5) on A with the thread still attached.

```python
from app.domain.design import EmbroideryDesign, EmbroideryLayer, EmbroideryObject
from app.domain.geometry import Point2D, PolygonGeometry, Polyline
from app.domain.parameters import TatamiFillParameters, Underlay, UnderlayLayer
from app.domain.threads import EmbroideryThread, ThreadColor, ThreadPalette
from app.engines.tatami_fill import TatamiOptions, generate
from app.engines.stitch_sequence import SequenceOptions, replay, sequence

def rectangle(x, y, w, h):
    corners = [(x, y), (x+w, y), (x+w, y+h), (x, y+h)]
    return Polyline(points=tuple(Point2D(x=a, y=b) for a, b in corners), closed=True)

thread = EmbroideryThread(id="A", name="Blue", color=ThreadColor.from_hex("#0011ff"))
parameters = TatamiFillParameters(
    row_spacing_mm=1, stitch_length_mm=4, angle_deg=0, pull_compensation_mm=0,
    underlay=Underlay(layers=(UnderlayLayer(kind="NONE"),)),
)
grid = TatamiOptions(distribution_mode="BALANCED", maximum_stitch_length_mm=4,
                     row_phase_mm=0.5, alternate_row_direction=True)
policy = SequenceOptions()
for case, holes in [("A", ()), ("B", (rectangle(8, 3, 4, 4),))]:
    obj = EmbroideryObject(
        id="fill", name="Patch", thread_id=thread.id, parameters=parameters,
        source_geometry=PolygonGeometry(exterior=rectangle(0, 0, 20, 10), holes=holes),
    )
    design = EmbroideryDesign(
        id=case, name=case, revision=7, palette=ThreadPalette(threads=(thread,)),
        layers=(EmbroideryLayer(id="base", name="Base", objects=(obj,)),),
    )
    inputs = [generate(obj, options=grid, source_revision=design.revision)]
    result = sequence(design, inputs, options=policy)
    assert result.plan and result.plan.finalized, result.diagnostics
    assert replay(result.plan, design, inputs, options=policy) == result
    plan = result.plan
    print(case, plan.initial_thread_id, plan.initial_position.x, plan.initial_position.y)
    for span in result.provenance:
        commands = plan.commands[span.start:span.stop]
        print(span.start, span.role, *[
            (c.target.x, c.target.y) for c in commands if hasattr(c, "target")
        ])
```

```text
A A 0.0 0.5
0 SOURCE (4.0, 0.5) (8.0, 0.5) (12.0, 0.5) (16.0, 0.5) (20.0, 0.5)
5 JUMP (20.0, 1.5)
6 SOURCE (16.0, 1.5) (12.0, 1.5) (8.0, 1.5) (4.0, 1.5) (0.0, 1.5)
11 JUMP (0.0, 2.5)
12 SOURCE (4.0, 2.5) (8.0, 2.5) (12.0, 2.5) (16.0, 2.5) (20.0, 2.5)
17 JUMP (20.0, 3.5)
18 SOURCE (16.0, 3.5) (12.0, 3.5) (8.0, 3.5) (4.0, 3.5) (0.0, 3.5)
23 JUMP (0.0, 4.5)
24 SOURCE (4.0, 4.5) (8.0, 4.5) (12.0, 4.5) (16.0, 4.5) (20.0, 4.5)
29 JUMP (20.0, 5.5)
30 SOURCE (16.0, 5.5) (12.0, 5.5) (8.0, 5.5) (4.0, 5.5) (0.0, 5.5)
35 JUMP (0.0, 6.5)
36 SOURCE (4.0, 6.5) (8.0, 6.5) (12.0, 6.5) (16.0, 6.5) (20.0, 6.5)
41 JUMP (20.0, 7.5)
42 SOURCE (16.0, 7.5) (12.0, 7.5) (8.0, 7.5) (4.0, 7.5) (0.0, 7.5)
47 JUMP (0.0, 8.5)
48 SOURCE (4.0, 8.5) (8.0, 8.5) (12.0, 8.5) (16.0, 8.5) (20.0, 8.5)
53 JUMP (20.0, 9.5)
54 SOURCE (16.0, 9.5) (12.0, 9.5) (8.0, 9.5) (4.0, 9.5) (0.0, 9.5)
59 END
B A 0.0 0.5
0 SOURCE (4.0, 0.5) (8.0, 0.5) (12.0, 0.5) (16.0, 0.5) (20.0, 0.5)
5 JUMP (20.0, 1.5)
6 SOURCE (16.0, 1.5) (12.0, 1.5) (8.0, 1.5) (4.0, 1.5) (0.0, 1.5)
11 JUMP (0.0, 2.5)
12 SOURCE (4.0, 2.5) (8.0, 2.5) (12.0, 2.5) (16.0, 2.5) (20.0, 2.5)
17 JUMP (20.0, 3.5)
18 SOURCE (16.0, 3.5) (12.0, 3.5)
20 TRIM
21 JUMP (8.0, 3.5)
22 SOURCE (4.0, 3.5) (0.0, 3.5)
24 JUMP (0.0, 4.5)
25 SOURCE (4.0, 4.5) (8.0, 4.5)
27 TRIM
28 JUMP (12.0, 4.5)
29 SOURCE (16.0, 4.5) (20.0, 4.5)
31 JUMP (20.0, 5.5)
32 SOURCE (16.0, 5.5) (12.0, 5.5)
34 TRIM
35 JUMP (8.0, 5.5)
36 SOURCE (4.0, 5.5) (0.0, 5.5)
38 JUMP (0.0, 6.5)
39 SOURCE (4.0, 6.5) (8.0, 6.5)
41 TRIM
42 JUMP (12.0, 6.5)
43 SOURCE (16.0, 6.5) (20.0, 6.5)
45 JUMP (20.0, 7.5)
46 SOURCE (16.0, 7.5) (12.0, 7.5) (8.0, 7.5) (4.0, 7.5) (0.0, 7.5)
51 JUMP (0.0, 8.5)
52 SOURCE (4.0, 8.5) (8.0, 8.5) (12.0, 8.5) (16.0, 8.5) (20.0, 8.5)
57 JUMP (20.0, 9.5)
58 SOURCE (16.0, 9.5) (12.0, 9.5) (8.0, 9.5) (4.0, 9.5) (0.0, 9.5)
63 END
```

A has 50 source movements totaling 200 mm, nine jumps totaling 9 mm and END. B has 46 source movements totaling 184 mm, 13 jumps totaling 25 mm, four trims and END. B commands 19–22 show the first protected hole crossing. At y = 3.5 mm the needle stitches to x = 12, cuts, jumps to x = 8 and resumes sewing to x = 4. Disabling trim_excluded leaves the original movement sequence intact and reports four excluded-space floats.

## Reproducible measurements

From backend run `.\.venv\Scripts\python.exe -m benchmarks.stitch_sequence`. The [script](../backend/benchmarks/stitch_sequence.py) generates Tatami sources before measurement, then warms the sequencer once, times three calls with perf_counter and performs a separate tracemalloc run. Each call includes binding, geometry preparation, policy checks, schema plan validation and independent replay. Measurements exclude generation, project JSON, prebuilt input allocations, native GEOS memory and other process overhead. There are no timing gates in the test suite.

Windows 10 x64 build 19045, Intel64 Family 6 Model 78 Stepping 3, CPython 3.11.0, Pydantic 2.14.4, Shapely 2.1.2, GEOS 3.13.1. All cases use the reference fill settings and default sequencing. Each plan has one END, no color change, no STOP and no ties.

| Input in mm | Fragments | Source STITCH | JUMP | TRIM | Total | Median ms | Range ms | Peak MiB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 400 × 10 | 10 | 1000 | 9 | 0 | 1010 | 38.421 | 36.174–41.150 | 0.61 |
| 400 × 100 | 100 | 10000 | 99 | 0 | 10100 | 368.950 | 338.085–386.433 | 5.87 |
| 400 × 1000 | 1000 | 100000 | 999 | 0 | 101000 | 3434.346 | 3420.044–3459.897 | 58.24 |
| 100 × 100 with 100 square holes of side 4 | 500 | 2300 | 499 | 400 | 3200 | 273.680 | 197.997–336.419 | 2.68 |

The sequencer indexes results by object ID and walks source and output movements in order. It reserves space for remaining originals, requested stops and END before jump expansion. Costs include Pydantic command validation and geometric coverage queries on fragmented fills. Keep large requests off the UI thread. Resource limits bound command counts, not native topology work or process memory. The resulting file-independent plan has no machine-specific certification or physical fabric validation.
