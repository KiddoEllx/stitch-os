from dataclasses import replace
from math import hypot

import pytest

from app.domain.design import EmbroideryDesign
from app.domain.plan import ColorChange, End, Jump, Stitch, Stop, Trim
from app.domain.project import EmbroideryProject
from app.domain.serialization import deserialize_project, serialize_project
from app.engines.stitch_sequence import (
    BoundResult,
    SequenceOptions,
    SequenceResult,
    Status,
    replay,
    sequence,
)
from app.engines.tatami_fill import generate as tatami
from tests.domain.conftest import empty_project
from tests.tatami_fill import box, holed, opts, params, pt

from . import design, fill, generated, layer, run, satin

__all__ = ["empty_project"]


def rejected(r: SequenceResult, code: str) -> None:
    assert (
        r.status == Status.ERROR
        and r.plan is None
        and r.statistics is None
        and not r.provenance
    )
    assert r.diagnostics[-1].code == code, r.diagnostics


@pytest.mark.parametrize("hole", [False, True])
def test_a_b_fill(hole: bool) -> None:
    obj = fill(holed() if hole else box())
    d = design(obj)
    results = generated(obj)
    r = sequence(d, results)
    assert r.plan and r.plan.finalized, r.diagnostics
    s = r.statistics
    assert (
        s.fragment_count,
        s.original_stitches,
        s.jumps,
        s.trims,
        s.total_commands,
        s.original_length_mm,
        s.travel_mm,
    ) == ((14, 46, 13, 4, 64, 184, 25) if hole else (10, 50, 9, 0, 60, 200, 9))
    assert (
        s.ends == 1
        and s.logical_jumps == s.jumps
        and s.tie_stitches == s.color_changes == s.stops == 0
    )
    assert r.plan.initial_thread_id == "A" and r.plan.initial_position == pt(0, 0.5)
    assert s.final_position == pt(0, 9.5) and s.thread_attached
    assert sequence(d, results) == r and replay(r.plan, d, results) == r
    ranges = [b for b in r.provenance if b.role == "SOURCE"]
    for i, (b, f) in enumerate(zip(ranges, results[0].fragments, strict=True)):
        assert (
            b.source.ordinal,
            b.source.row_id,
            b.source.interval_id,
            b.source.region_id,
        ) == (i, f.row_id, f.interval_id, f.region_id)
        assert r.plan.commands[b.start : b.stop] == f.commands
    if hole:
        commands = r.plan.commands
        i = commands.index(Stitch(target=pt(12, 3.5)))
        assert commands[i : i + 4] == (
            Stitch(target=pt(12, 3.5)),
            Trim(),
            Jump(target=pt(8, 3.5)),
            Stitch(target=pt(4, 3.5)),
        )
        check_hole(r)
        loose = sequence(d, results, options=SequenceOptions(trim_excluded=False))
        assert loose.statistics.trims == 0 and loose.status == Status.WARNING
        assert sum("excluded" in issue.message for issue in loose.diagnostics) == 4
        assert [c for c in commands if isinstance(c, Stitch)] == [
            c for c in loose.plan.commands if isinstance(c, Stitch)
        ]
        ties = sequence(d, results, options=SequenceOptions(tie_in=True, tie_off=True))
        assert ties.statistics.tie_stitches == 20
        check_hole(ties)


def check_hole(r: SequenceResult) -> None:
    pos = r.plan.initial_position
    attached = False
    crossings = 0
    for cmd in r.plan.commands:
        if isinstance(cmd, Trim):
            assert attached
            attached = False
        if isinstance(cmd, (Stitch, Jump)):
            q = cmd.target
            if isinstance(cmd, Stitch):
                attached = True
            if 3 < pos.y < 7 and min(q.x, pos.x) < 12 and max(q.x, pos.x) > 8:
                assert not attached and isinstance(cmd, Jump)
                crossings += 1
            pos = q
    assert crossings == 4


@pytest.mark.parametrize(("threshold", "trims"), [(8, 1), (10, 1), (10.01, 0)])
def test_c_threshold(threshold: float, trims: int) -> None:
    objects = run(), run("next", 10, 12)
    policy = SequenceOptions(
        trim_unknown=False, trim_threshold_mm=threshold, maximum_jump_length_mm=3
    )
    r = sequence(design(*objects), generated(*objects), options=policy)
    s = r.statistics
    assert (s.trims, s.jumps, s.logical_jumps, s.travel_mm, s.tie_stitches) == (
        trims,
        4,
        1,
        10,
        0,
    )
    jumps = [cmd.target.x for cmd in r.plan.commands if isinstance(cmd, Jump)]
    assert jumps == [2.5, 5, 7.5, 10] and isinstance(r.plan.commands[1], Trim) == bool(trims)
    assert [c.target.x for c in r.plan.commands if isinstance(c, Stitch)] == [0, 12]


def test_d_color_layers_and_stop() -> None:
    a, b, c = run(), satin(), fill()
    d = design().revised(layers=(layer("L1", a, b), layer("L2", c)))
    d = EmbroideryDesign.model_validate({**vars(d), "revision": 7})
    items = generated(c, b, a)
    r = sequence(d, items, options=SequenceOptions(stop_after=("run",)))
    assert r.plan, r.diagnostics
    assert r.plan.commands[:4] == (
        Stitch(target=pt(0)),
        Stop(),
        Trim(),
        ColorChange(thread_id="B"),
    )
    assert (
        r.statistics.trims == 2 and r.statistics.color_changes == 2 and r.statistics.stops == 1
    )
    assert [c.thread_id for c in r.plan.commands if isinstance(c, ColorChange)] == ["B", "A"]
    active = "A"
    for span in r.provenance:
        for cmd in r.plan.commands[span.start : span.stop]:
            if isinstance(cmd, ColorChange):
                active = cmd.thread_id
            if isinstance(cmd, Stitch):
                assert active == ("B" if span.source.object_id == "satin" else "A")
    blocks = [b for b in r.provenance if b.role == "SOURCE"]
    assert [b.source.object_id for b in blocks] == ["run", "satin", *(["fill"] * 10)]
    assert r.plan.commands[blocks[1].start : blocks[1].stop] == items[1].commands
    assert len(items[1].commands) == 30


def test_e_continuity_triple() -> None:
    a, b = run(triple=True), run("next", 0, 2)
    d = design(a, b)
    items = generated(a, b)
    plain = sequence(d, items)
    assert plain.plan.commands == (*items[0].commands, *items[1].commands, End())
    assert [c.target.x for c in plain.plan.commands[:-1]] == [0, -2, 0, 2]
    tied = sequence(
        d,
        items,
        options=SequenceOptions(
            tie_in=True, tie_off=True, maximum_tie_stitch_length_mm=0.25, final_trim=True
        ),
    )
    assert tied.statistics.tie_stitches == 4 and tied.statistics.tie_length_mm == 1
    assert tied.statistics.original_length_mm == 8 and not tied.statistics.thread_attached
    assert [c.target.x for c in tied.plan.commands[:-2]] == [-1.75, -2, 0, -2, 0, 2, 1.75, 2]
    assert tied.plan.commands[-2:] == (Trim(), End())


def test_e_disconnected_compensated_and_skipped() -> None:
    a = fill(box(-10, 0, 4, 2))
    result = tatami([a.geometry, box(4, 0, 4, 2)], params(), options=opts())
    bound = BoundResult(result, a.id, 7, "A")
    r = sequence(design(a), [bound])
    assert r.statistics.trims == 2 and r.statistics.jumps == 3
    assert [b.source.region_id for b in r.provenance if b.role == "SOURCE"] == [0, 1, 1, 0]
    assert (
        sequence(
            design(a), [bound], options=SequenceOptions(trim_disconnected=False)
        ).statistics.trims
        == 0
    )
    comp = fill(comp=0.2)
    z = fill(box(h=0.1), "tiny", "B")
    d = design(z, comp)
    items = generated(z, comp)
    rejected(sequence(d, items), "EMPTY_FILL")
    r = sequence(d, items, options=SequenceOptions(skip_empty_fills=True))
    assert (
        r.plan.initial_thread_id == "A"
        and r.statistics.color_changes == r.statistics.trims == 0
    )
    assert r.plan.initial_position.x == pytest.approx(-0.2)
    assert {"EMPTY_FILL_SKIPPED", "UNREPRESENTED_REGION"} <= {i.code for i in r.diagnostics}
    rejected(
        sequence(design(z), items[:1], options=SequenceOptions(skip_empty_fills=True)),
        "EMPTY_SEQUENCE",
    )


def test_f_persistence(empty_project: EmbroideryProject) -> None:
    objects = run(), satin(), fill(holed())
    d = design(*objects)
    items = generated(*objects)
    policy = SequenceOptions(tie_in=True, tie_off=True, final_trim=True, stop_after=("satin",))
    r = sequence(d, items, options=policy)
    assert r.plan, r.diagnostics
    project = EmbroideryProject.model_validate(
        {**vars(empty_project), "design": d, "stitch_plan": r.plan}
    )
    restored = deserialize_project(serialize_project(project))
    assert restored == project and restored.stitch_plan.source_revision == 7
    assert replay(restored.stitch_plan, restored.design, items, options=policy) == r
    assert restored.stitch_plan.is_outdated(d.revised())
    assert hypot(r.statistics.final_position.x, r.statistics.final_position.y) == 9.5


def test_f_failures() -> None:
    a = run()
    d = design(a)
    result = generated(a)[0]
    rejected(sequence(d, [replace(result, source_revision=6)]), "STALE_RESULT")
    rejected(sequence(d, [replace(result, final_position=pt(1))]), "ENDPOINT_MISMATCH")
    rejected(sequence(d, [replace(result, thread_id="missing")]), "THREAD_MISMATCH")
    rejected(sequence(d, [result, result]), "DUPLICATE_RESULT")
    rejected(sequence(d, []), "MISSING_RESULT")
    rejected(sequence(design(), []), "EMPTY_SEQUENCE")
    rejected(
        sequence(d, [result], options=SequenceOptions(maximum_total_commands=1)),
        "SEQUENCE_LIMIT_EXCEEDED",
    )
    bad = fill()
    failed = tatami(bad, source_revision=7, options=opts(maximum_generated_stitches=1))
    r = sequence(design(bad), [failed])
    rejected(r, "GENERATION_FAILED")
    assert r.diagnostics[0].code == "GENERATION_LIMIT_EXCEEDED"
