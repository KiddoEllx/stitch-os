"""Local travel and anchoring policies. No source resampling or object reordering."""

from math import ceil, isfinite

from app.domain.geometry import Point2D
from app.domain.plan import ColorChange, Command, End, Jump, Stitch, Stop, Trim
from app.geometry import _geos as geo
from app.geometry.primitives import distance, lerp

from .models import CommandRange, Role, SequenceOptions
from .sources import Fragment, Report


def _travel(
    start: Point2D, end: Point2D, limit: float | None, available: int, report: Report
) -> list[Jump]:
    if start == end:
        return []
    if start.coincides(end):
        report.fail(
            "PRECISION_CONFLICT", "Distinct starts within schema tolerance require review"
        )
    ratio = distance(start, end) / limit if limit else 1.0
    if not isfinite(ratio) or ratio > available:
        report.fail(
            "SEQUENCE_LIMIT_EXCEEDED", "Jump expansion exceeds remaining command budget"
        )
    count = max(1, ceil(ratio))
    for n in (count, count + 1):
        if n > available:
            report.fail("SEQUENCE_LIMIT_EXCEEDED", "No room for a representable jump split")
        jumps = []
        last = start
        for i in range(1, n + 1):
            target = end if i == n else lerp(start, end, i / n)
            if last == target or (limit and distance(last, target) > limit):
                break
            jumps.append(Jump(target=target))
            last = target
        else:
            return jumps
    report.fail("PRECISION_CONFLICT", "Cannot represent jump segments within the maximum")


def _tie(
    f: Fragment, entering: bool, opts: SequenceOptions, report: Report
) -> tuple[Stitch, ...]:
    if entering:
        anchor, other = f.start, f.commands[0].target
    else:
        anchor = f.end
        other = f.commands[-2].target if len(f.commands) > 1 else f.start
    length = distance(anchor, other)
    cap = min(opts.tie_length_mm, opts.maximum_tie_stitch_length_mm or length, length)
    tip = lerp(anchor, other, cap / length)
    # Roundoff must not extend an anchor past its hard limit.
    if distance(anchor, tip) > cap:
        tip = lerp(anchor, other, 0.5 * (cap / length))
    if (
        tip.coincides(anchor)
        or distance(anchor, tip) > cap
        or (
            f.region is not None
            and not f.region.covers(geo.sh.LineString([geo.xy(anchor), geo.xy(tip)]))
        )
    ):
        message = "No representable tie fits this source segment"
        if opts.strict_ties:
            report.fail("INSUFFICIENT_TIE_SPACE", message)
        report.record("TIE_OMITTED", message)
        return ()
    return Stitch(target=tip), Stitch(target=anchor)


def disconnected(previous: Fragment, f: Fragment) -> bool:
    """Whether two fragments of one fill lie in separate components."""
    if previous.role == f.role:
        return previous.source.region_id != f.source.region_id
    # Underlay regions precede compensation, so their numbers do not match the rows.
    return previous.region is None or not f.region.intersects(previous.region)


def _risk(
    previous: Fragment, f: Fragment, jumps: list[Jump], opts: SequenceOptions
) -> tuple[str, bool]:
    if previous.source.object_id != f.source.object_id or f.region is None:
        return "unknown common coverage", opts.trim_unknown
    if disconnected(previous, f):
        return "disconnected components", opts.trim_disconnected
    direct = geo.sh.LineString([geo.xy(previous.end), geo.xy(f.start)])
    if not f.region.covers(direct) or (
        len(jumps) > 1
        and not f.region.covers(
            geo.sh.LineString([geo.xy(previous.end), *(geo.xy(c.target) for c in jumps)])
        )
    ):
        return "excluded space", opts.trim_excluded
    return "covered travel", False


@geo.guarded
def assemble(
    fragments: list[Fragment],
    start: Point2D,
    thread: str,
    opts: SequenceOptions,
    report: Report,
) -> tuple[list[Command], list[CommandRange]]:
    commands: list[Command] = []
    ranges = []
    stops = set(opts.stop_after)
    reserved = sum(len(f.commands) for f in fragments) + len(stops) + 1
    if reserved > opts.maximum_total_commands:
        report.fail("SEQUENCE_LIMIT_EXCEEDED", "No room for required sources, stops and END")
    previous = None
    position = start

    def emit(f: Fragment, role: Role, block: tuple[Command, ...] | list[Jump]) -> None:
        if not block:
            return
        first = len(commands)
        if first + len(block) > opts.maximum_total_commands:
            report.fail("SEQUENCE_LIMIT_EXCEEDED", "Total command budget exhausted")
        ranges.append(CommandRange(first, first + len(block), role, f.source))
        commands.extend(block)
        report.index = len(commands)

    for i, f in enumerate(fragments):
        report.source = f.source
        report.index = len(commands)
        change = thread != f.source.thread_id
        jumps = _travel(
            position,
            f.start,
            opts.maximum_jump_length_mm,
            opts.maximum_total_commands - len(commands) - reserved,
            report,
        )
        trim = change and opts.trim_color_change
        if previous:
            if jumps:
                reason, protected = _risk(previous, f, jumps, opts)
                trim = (
                    trim
                    or protected
                    or (
                        opts.trim_threshold_mm is not None
                        and distance(position, f.start) >= opts.trim_threshold_mm
                    )
                )
                if not trim and reason != "covered travel":
                    report.record(
                        "THREAD_FLOAT", f"Untrimmed jump over {reason} may leave a float"
                    )
            report.source = previous.source
            if opts.tie_off and (trim or change):
                emit(previous, "TIE_OFF", _tie(previous, False, opts, report))
            if trim:
                emit(previous, "TRIM", (Trim(),))
            elif change:
                report.record(
                    "UNCUT_COLOR_CHANGE", "Old thread may remain attached at color change"
                )
        report.source = f.source
        if change:
            thread = f.source.thread_id
            emit(f, "COLOR_CHANGE", (ColorChange(thread_id=thread),))
        emit(f, "JUMP", jumps)
        if opts.tie_in and (not previous or trim or change):
            emit(f, "TIE_IN", _tie(f, True, opts, report))
        emit(f, f.role, f.commands)
        reserved -= len(f.commands)
        position = f.end
        previous = f
        if f.source.object_id in stops and (
            i + 1 == len(fragments) or fragments[i + 1].source.object_id != f.source.object_id
        ):
            emit(f, "STOP", (Stop(),))
            reserved -= 1
    assert previous is not None
    if opts.tie_off:
        emit(previous, "TIE_OFF", _tie(previous, False, opts, report))
    if opts.final_trim:
        emit(previous, "TRIM", (Trim(),))
    emit(previous, "END", (End(),))
    return commands, ranges
