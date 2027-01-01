"""Sequence once, then replay the actual schema 1 commands against their sources."""

from collections import Counter
from itertools import chain
from math import fsum

from pydantic import ValidationError

from app.domain.design import EmbroideryDesign
from app.domain.geometry import Point2D
from app.domain.plan import ColorChange, Command, End, Jump, Stitch, StitchPlan, Stop, Trim
from app.engines.running_stitch import Severity, Status
from app.geometry import GeometryError
from app.geometry import _geos as geo
from app.geometry.bounds import from_points
from app.geometry.precision import finite
from app.geometry.primitives import distance

from .models import (
    DEFAULTS,
    CommandRange,
    SequenceDiagnostic,
    SequenceOptions,
    SequenceResult,
    SequenceStatistics,
)
from .sources import Fragment, Inputs, Rejected, Report, normalize
from .transitions import assemble, disconnected


@geo.guarded
def _verify(
    plan: StitchPlan,
    fragments: list[Fragment],
    ranges: list[CommandRange],
    expected: list[Command],
    opts: SequenceOptions,
    report: Report,
) -> SequenceStatistics:
    position = plan.initial_position
    thread = plan.initial_thread_id
    attached = False
    counts: Counter[str] = Counter()
    lengths: dict[str, list[float]] = {"UNDERLAY": [], "SOURCE": [], "TIE": [], "JUMP": []}
    sewn = []
    travel = [position]
    logical = 0
    next_source = 0
    cursor = 0
    covering: str | None = None
    topped: str | None = None
    spread = False
    for block in ranges:
        report.source = block.source
        report.index = cursor
        role = block.role
        if cursor != block.start or block.stop > len(plan.commands):
            report.fail("REPLAY_MISMATCH", "Missing command or invalid provenance range")
        begin = position
        copied = role in ("SOURCE", "UNDERLAY")
        required_kind = "STITCH" if copied or role in ("TIE_IN", "TIE_OFF") else role
        if covering is not None:
            # Separate runs of a fill may travel. A Satin pass ends at the top start.
            travel_roles = ("UNDERLAY", "TIE_OFF", "TRIM", "JUMP", "TIE_IN")
            if block.source.object_id != covering or not (
                role == "SOURCE" or (spread and role in travel_roles)
            ):
                report.fail("UNDERLAY_MISMATCH", "Underlay must lead to its own top stitches")
        if role == "SOURCE":
            covering = None
            topped = block.source.object_id
        elif role == "UNDERLAY":
            if block.source.object_id == topped:
                report.fail("UNDERLAY_MISMATCH", "Underlay must precede its top stitches")
            covering = block.source.object_id
            spread = block.source.region_id is not None
        if copied:
            f = fragments[next_source]
            if (
                f.role != role
                or f.source != block.source
                or f.start != position
                or thread != f.source.thread_id
                or block.stop - cursor != len(f.commands)
            ):
                report.fail(
                    "SOURCE_STATE_MISMATCH", "Incorrect position, thread or source order"
                )
            next_source += 1
        elif role == "JUMP":
            logical += 1
            if thread != block.source.thread_id:
                report.fail("THREAD_MISMATCH", "Wrong travel thread")
            destination = fragments[next_source]
            if (
                attached
                and opts.trim_threshold_mm
                and distance(position, destination.start) >= opts.trim_threshold_mm
            ):
                report.fail(
                    "MISSING_TRIM", "Attached thread exceeds the logical jump threshold"
                )
        elif role == "TIE_OFF" and not attached:
            report.fail("INVALID_TIE", "Tie-off without an attached thread")
        elif role == "TIE_IN" and attached:
            report.fail("INVALID_TIE", "Repeated tie-in on an attached run")
        for j in range(block.start, block.stop):
            report.index = j
            cmd = plan.commands[j]
            if copied:
                if cmd != f.commands[j - block.start] or not isinstance(cmd, Stitch):
                    report.fail(
                        "SOURCE_MISMATCH",
                        "Source stitch changed during replay",
                        j - block.start,
                    )
            elif cmd.kind != required_kind or cmd != expected[j]:
                report.fail("REPLAY_MISMATCH", "Unexpected control, travel or tie command")
            counts[cmd.kind] += 1
            if isinstance(cmd, Stitch):
                if thread != block.source.thread_id:
                    report.fail("THREAD_MISMATCH", "Incorrect thread at stitch")
                length = distance(position, cmd.target)
                if not length:
                    report.fail("REPLAY_MISMATCH", "Zero-length stitch")
                if not copied and (
                    length > opts.tie_length_mm
                    or (
                        opts.maximum_tie_stitch_length_mm
                        and length > opts.maximum_tie_stitch_length_mm
                    )
                ):
                    report.fail("INVALID_TIE", "Tie exceeds the configured length")
                lengths[role if copied else "TIE"].append(length)
                sewn.extend((position, cmd.target))
                position = cmd.target
                attached = True
            elif isinstance(cmd, Jump):
                if attached:
                    prior = fragments[next_source - 1]
                    if (
                        prior.source.object_id != destination.source.object_id
                        or destination.region is None
                    ):
                        unsafe = opts.trim_unknown
                    elif disconnected(prior, destination):
                        unsafe = opts.trim_disconnected
                    else:
                        unsafe = opts.trim_excluded and not destination.region.covers(
                            geo.sh.LineString((geo.xy(position), geo.xy(cmd.target)))
                        )
                    if unsafe:
                        report.fail("MISSING_TRIM", "Attached thread crossed a protected gap")
                length = distance(position, cmd.target)
                if not length or (
                    opts.maximum_jump_length_mm and length > opts.maximum_jump_length_mm
                ):
                    report.fail("INVALID_JUMP", "Jump violates movement constraints")
                lengths["JUMP"].append(length)
                position = cmd.target
                travel.append(position)
            elif isinstance(cmd, Trim):
                if not attached:
                    report.fail("INVALID_TRIM", "Thread is already cut")
                attached = False
            elif isinstance(cmd, ColorChange):
                if cmd.thread_id == thread or (attached and opts.trim_color_change):
                    report.fail("INVALID_COLOR_CHANGE", "Invalid thread transition")
                thread = cmd.thread_id
                attached = False
            elif isinstance(cmd, End):
                if j != len(plan.commands) - 1:
                    report.fail("INVALID_END", "END must occur last")
            elif not isinstance(cmd, Stop):
                report.fail("INVALID_COMMAND", "Unknown control")
            cursor += 1
        if role in ("TIE_IN", "TIE_OFF") and begin != position:
            report.fail("INVALID_TIE", "Anchor failed to return")
        if copied and position != f.end:
            report.fail("ENDPOINT_MISMATCH", "Source endpoint changed")
    if (
        cursor != len(plan.commands)
        or counts["END"] != 1
        or next_source != len(fragments)
        or position != fragments[-1].end
        or thread != fragments[-1].source.thread_id
        or attached == opts.final_trim
    ):
        report.fail("REPLAY_MISMATCH", "Final plan state does not match the sources")
    stitched = from_points(sewn)
    return SequenceStatistics(
        fragment_count=next_source,
        original_stitches=len(lengths["SOURCE"]),
        tie_stitches=len(lengths["TIE"]),
        original_length_mm=finite(fsum(lengths["SOURCE"])),
        tie_length_mm=finite(fsum(lengths["TIE"])),
        travel_mm=finite(fsum(lengths["JUMP"])),
        logical_jumps=logical,
        jumps=counts["JUMP"],
        trims=counts["TRIM"],
        color_changes=counts["COLOR_CHANGE"],
        stops=counts["STOP"],
        ends=counts["END"],
        total_commands=cursor,
        initial_position=plan.initial_position,
        final_position=position,
        final_thread_id=thread,
        thread_attached=attached,
        stitched_bounds=stitched,
        movement_bounds=from_points(chain(travel, sewn)),
        warning_count=sum(d.severity == Severity.WARNING for d in report.issues),
        underlay_stitches=len(lengths["UNDERLAY"]),
        underlay_length_mm=finite(fsum(lengths["UNDERLAY"])),
    )


def _origin(fragments: list[Fragment]) -> Point2D:
    """Start where the top stitches do, so fill underlay never moves the DST grid."""
    first = fragments[0]
    if first.role == "UNDERLAY" and first.source.region_id is not None:
        return next((f.start for f in fragments if f.role == "SOURCE"), first.start)
    return first.start


def _run(
    design: EmbroideryDesign,
    results: Inputs,
    options: SequenceOptions,
    supplied: StitchPlan | None,
) -> SequenceResult:
    report = Report()
    try:
        options = SequenceOptions.model_validate(options)
        design = EmbroideryDesign.model_validate(design)
        fragments = normalize(design, results, options, report)
        start = options.initial_position or _origin(fragments)
        thread = options.initial_thread_id or fragments[0].source.thread_id
        if thread not in design.palette.ids:
            report.fail("UNKNOWN_THREAD", "Initial thread is missing from the palette")
        commands, ranges = assemble(fragments, start, thread, options, report)
        report.source = None
        report.index = None
        if supplied is None:
            plan = StitchPlan(
                schema_version=1,
                id=f"sequence-{design.id}-r{design.revision}",
                source_design_id=design.id,
                source_revision=design.revision,
                initial_position=start,
                initial_thread_id=thread,
                commands=tuple(commands),
                finalized=True,
            )
        else:
            if (
                not isinstance(supplied, StitchPlan)
                or len(supplied.commands) > options.maximum_total_commands
            ):
                report.fail("INVALID_PLAN", "Expected a bounded finalized StitchPlan")
            plan = StitchPlan.model_validate(supplied)
        if (
            not plan.finalized
            or plan.is_outdated(design)
            or plan.initial_position != start
            or plan.initial_thread_id != thread
        ):
            report.fail("INVALID_PLAN", "Check revision, initial state and finalization")
        plan.validate_threads(design.palette)
        stats = _verify(plan, fragments, ranges, commands, options, report)
        return SequenceResult(
            Status.WARNING if stats.warning_count else Status.SUCCESS,
            options,
            tuple(report.issues),
            plan,
            tuple(ranges),
            stats,
        )
    except Rejected:
        pass
    except (GeometryError, ArithmeticError) as exc:
        report.record("PRECISION_CONFLICT", str(exc), Severity.ERROR)
    except (ValidationError, ValueError, TypeError, AttributeError) as exc:
        report.record("INVALID_INPUT", str(exc), Severity.ERROR)
    return SequenceResult(Status.ERROR, options, tuple(report.issues))


def sequence(
    design: EmbroideryDesign, results: Inputs, *, options: SequenceOptions = DEFAULTS
) -> SequenceResult:
    """Finalize supplied results in visible layer and object order."""
    return _run(design, results, options, None)


def replay(
    plan: StitchPlan,
    design: EmbroideryDesign,
    results: Inputs,
    *,
    options: SequenceOptions = DEFAULTS,
) -> SequenceResult:
    """Audit a persisted plan against the same source results and policy."""
    if plan is None:
        return SequenceResult(
            Status.ERROR,
            options,
            (SequenceDiagnostic("INVALID_PLAN", Severity.ERROR, "Missing plan"),),
        )
    return _run(design, results, options, plan)
