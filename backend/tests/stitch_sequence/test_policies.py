from dataclasses import replace
from math import inf, nan

import pytest
from pydantic import ValidationError

from app.domain.geometry import Point2D
from app.domain.parameters import ZigzagParameters
from app.domain.plan import ColorChange, End, Jump, Stitch, Stop, Trim
from app.engines import running_stitch
from app.engines.stitch_sequence import BoundResult, SequenceOptions, engine, replay, sequence
from tests.tatami_fill import box, holed, pt

from . import design, fill, generated, layer, run, satin
from .test_reference import rejected


@pytest.mark.parametrize(
    "kwargs",
    [
        {"trim_threshold_mm": 0},
        {"trim_threshold_mm": nan},
        {"maximum_jump_length_mm": -1},
        {"maximum_source_stitches": 0},
        {"maximum_total_commands": True},
        {"tie_length_mm": inf},
        {"maximum_tie_stitch_length_mm": 0},
        {"tie_in": 1},
        {"stop_after": ["a", "a"]},
        {"initial_position": {"x": nan, "y": 0}},
        {"initial_thread_id": " "},
    ],
)
def test_settings(kwargs: dict[str, object]) -> None:
    with pytest.raises(ValidationError):
        SequenceOptions(**kwargs)


def test_supplied_start_and_control_order() -> None:
    a, b = run(), run("b", 10, 12, "B")
    d = design(a, b)
    policy = SequenceOptions(
        initial_position=pt(-6),
        initial_thread_id="B",
        trim_threshold_mm=1,
        tie_in=True,
        tie_off=True,
        final_trim=True,
        stop_after=("b",),
    )
    r = sequence(d, generated(a, b), options=policy)
    assert r.plan.commands == (
        ColorChange(thread_id="A"),
        Jump(target=pt(-2)),
        Stitch(target=pt(-1.5)),
        Stitch(target=pt(-2)),
        Stitch(target=pt(0)),
        Stitch(target=pt(-0.5)),
        Stitch(target=pt(0)),
        Trim(),
        ColorChange(thread_id="B"),
        Jump(target=pt(10)),
        Stitch(target=pt(10.5)),
        Stitch(target=pt(10)),
        Stitch(target=pt(12)),
        Stop(),
        Stitch(target=pt(11.5)),
        Stitch(target=pt(12)),
        Trim(),
        End(),
    )
    s = r.statistics
    assert s.stitched_bounds.min_x == -2 and s.movement_bounds.min_x == -6
    assert s.initial_position == pt(-6) and s.final_position == pt(12)
    assert s.original_stitches == 2 and s.tie_stitches == 8
    assert s.final_thread_id == "B" and s.trims == 2 and s.travel_mm == 14
    assert [i for b in r.provenance for i in range(b.start, b.stop)] == list(
        range(s.total_commands)
    )
    assert replay(r.plan, d, generated(a, b), options=policy) == r
    rejected(
        sequence(d, generated(a, b), options=SequenceOptions(initial_thread_id="Z")),
        "UNKNOWN_THREAD",
    )


def test_short_anchor_and_precision() -> None:
    a = run()
    d = design(a)
    raw = generated(a)[0]
    # A hand-authored one-command source exercises the sub-schema tie policy.
    tiny = replace(raw, initial_position=pt(-5e-10))
    r = sequence(d, [tiny], options=SequenceOptions(tie_off=True, tie_in=True))
    assert r.plan.commands == (Stitch(target=pt(0)), End())
    assert r.statistics.warning_count == 2 and all(
        i.code == "TIE_OMITTED" for i in r.diagnostics
    )
    rejected(
        sequence(d, [tiny], options=SequenceOptions(tie_in=True, strict_ties=True)),
        "INSUFFICIENT_TIE_SPACE",
    )
    bounded = sequence(
        d, [replace(raw, initial_position=pt(-0.01))], options=SequenceOptions(tie_off=True)
    )
    assert bounded.statistics.tie_length_mm == 0.02
    rejected(
        sequence(d, [raw], options=SequenceOptions(initial_position=pt(-2 + 1e-10))),
        "PRECISION_CONFLICT",
    )
    gap = sequence(d, [raw], options=SequenceOptions(initial_position=pt(-2 + 2e-9)))
    assert gap.statistics.jumps == 1 and gap.statistics.trims == 0


def test_hidden_locked_and_unsupported() -> None:
    a = run().model_copy(update={"locked": True})
    b = run("b", 0, 1).model_copy(update={"visible": False})
    hidden = layer("off", satin()).model_copy(update={"visible": False})
    active = layer("on", a, b).model_copy(update={"locked": True})
    d = design().model_copy(update={"layers": (hidden, active)})
    assert sequence(d, generated(a)).statistics.original_stitches == 1
    rejected(sequence(d, generated(a, b)), "UNKNOWN_SOURCE")
    zig = run().model_copy(update={"parameters": ZigzagParameters(width_mm=2, spacing_mm=0.2)})
    rejected(sequence(design(zig), []), "UNSUPPORTED_OBJECT")
    rejected(
        sequence(d, generated(a), options=SequenceOptions(stop_after=("b",))), "INVALID_STOP"
    )


def test_explicit_binding() -> None:
    obj = run()
    d = design(obj)
    source = running_stitch.generate(obj.geometry, obj.parameters)
    rejected(sequence(d, [source]), "UNBOUND_RESULT")
    assert sequence(d, [BoundResult(source, "run", 7, "A")]) == sequence(d, generated(obj))
    rejected(sequence(d, [BoundResult(source, "run", 7, "B")]), "THREAD_MISMATCH")
    a = generated(obj)[0]
    rejected(
        sequence(d, [BoundResult(replace(a, source_object_id="other"), "run", 7, "A")]),
        "SOURCE_MISMATCH",
    )
    rejected(
        sequence(d, [replace(a, parameters=run(triple=True).parameters)]), "SOURCE_MISMATCH"
    )
    rejected(
        sequence(d, [replace(generated(satin())[0], source_object_id="run", thread_id="A")]),
        "SOURCE_MISMATCH",
    )
    rejected(sequence(d, [replace(a, source_revision=True)]), "UNBOUND_RESULT")


def test_same_position_diagnostic_and_unknown_coverage() -> None:
    a, b = run(), run("b", 0, 1, "B")
    r = sequence(design(a, b), generated(a, b), options=SequenceOptions.diagnostic())
    assert r.plan.commands == (
        Stitch(target=pt(0)),
        ColorChange(thread_id="B"),
        Stitch(target=pt(1)),
        End(),
    )
    assert r.diagnostics[-1].code == "UNCUT_COLOR_CHANGE"
    c = run("c", 3, 5)
    assert sequence(design(a, c), generated(a, c)).statistics.trims == 1
    r = sequence(design(a, c), generated(a, c), options=SequenceOptions.diagnostic())
    assert r.statistics.trims == 0 and r.statistics.warning_count == 1
    assert r.diagnostics[0].code == "THREAD_FLOAT" and r.diagnostics[0].source_object_id == "c"


def test_stop_single_boundary_and_budget() -> None:
    a = fill()
    d = design(a)
    items = generated(a)
    for options in (
        SequenceOptions(maximum_source_stitches=49),
        SequenceOptions(maximum_total_commands=59),
        SequenceOptions(maximum_total_commands=60, stop_after=("fill",)),
        SequenceOptions(maximum_total_commands=51, stop_after=("fill",)),
        SequenceOptions(maximum_jump_length_mm=1e-300),
        SequenceOptions(maximum_total_commands=60, tie_in=True),
    ):
        rejected(sequence(d, items, options=options), "SEQUENCE_LIMIT_EXCEEDED")
    limited = sequence(
        d, items, options=SequenceOptions(maximum_total_commands=61, stop_after=("fill",))
    )
    assert limited.plan.commands[-2:] == (Stop(), End()) and limited.statistics.stops == 1


def test_protected_boundary_and_split_jumps() -> None:
    a = fill(holed())
    d = design(a)
    items = generated(a)
    r = sequence(d, items, options=SequenceOptions(maximum_jump_length_mm=1))
    assert (r.statistics.logical_jumps, r.statistics.jumps, r.statistics.trims) == (13, 25, 4)
    loose = sequence(d, items, options=SequenceOptions.diagnostic())
    warnings = [i for i in loose.diagnostics if i.code == "THREAD_FLOAT"]
    assert [i.row_id for i in warnings] == [3, 4, 5, 6]
    for w in warnings:
        assert w.region_id == 0 and w.fragment_ordinal is not None
        assert isinstance(loose.plan.commands[w.command_index], Jump)
    a = fill(box(h=1))
    r = sequence(design(a), generated(a), options=SequenceOptions(tie_in=True))
    assert r.statistics.tie_stitches == 2 and r.statistics.warning_count == 0


def test_bad_source_commands() -> None:
    a = run()
    d = design(a)
    raw = generated(a)[0]
    invalid = Point2D.model_construct(x=nan, y=0)
    for bad in (
        Jump(target=pt(0)),
        Trim(),
        End(),
        Stitch(target=pt(-2)),
        Stitch.model_construct(target=invalid),
    ):
        r = sequence(d, [replace(raw, commands=(bad,))])
        rejected(r, "INVALID_SOURCE_COMMAND")
        assert r.diagnostics[-1].stitch_index == 0
    rejected(sequence(d, [replace(raw, commands=())]), "INVALID_FRAGMENT")
    rejected(
        sequence(d, [replace(raw, commands=(Stitch(target=pt(-1)), *raw.commands))]),
        "SOURCE_MISMATCH",
    )


def test_malformed_tatami() -> None:
    a = fill(holed())
    d = design(a)
    raw = generated(a)[0]
    row = raw.rows[3]
    f, g = row.fragments
    for invalid in (
        replace(f, region_id=11),
        replace(f, interval_id=g.interval_id),
        replace(f, commands=(Stitch(target=pt(8, 3.5)),)),
        replace(f, commands=()),
    ):
        altered = replace(row, fragments=(invalid, g))
        r = sequence(d, [replace(raw, rows=(*raw.rows[:3], altered, *raw.rows[4:]))])
        rejected(r, "INVALID_FILL_FRAGMENT")
    rejected(sequence(d, [replace(raw, rows=raw.rows[::-1])]), "INVALID_FILL_ROW")
    rejected(sequence(d, [replace(raw, rows=())]), "INVALID_RESULT")


def test_corrupt_persisted_plan() -> None:
    a = fill(holed())
    d = design(a)
    items = generated(a)
    plan = sequence(d, items).plan
    commands = plan.commands
    for fields in (
        {"commands": (*commands, End())},
        {"commands": commands[:-1]},
        {"commands": (Jump.model_construct(target=None), *commands[1:])},
        {"commands": (End(), *commands[1:])},
    ):
        rejected(replay(plan.model_copy(update=fields), d, items), "INVALID_INPUT")
    rejected(replay(plan.model_copy(update={"source_revision": 8}), d, items), "INVALID_PLAN")
    rejected(
        replay(plan.model_copy(update={"initial_thread_id": "B"}), d, items), "INVALID_PLAN"
    )
    for i, cmd, code in (
        (0, Stitch(target=pt(1, 0.5)), "SOURCE_MISMATCH"),
        (5, Stitch(target=pt(20, 1.5)), "REPLAY_MISMATCH"),
        (5, ColorChange(thread_id="B"), "REPLAY_MISMATCH"),
        (commands.index(Trim()), Stop(), "REPLAY_MISMATCH"),
    ):
        changed = plan.model_copy(update={"commands": (*commands[:i], cmd, *commands[i + 1 :])})
        r = replay(changed, d, items)
        rejected(r, code)
        assert r.diagnostics[-1].command_index == i


@pytest.mark.parametrize("fault", ["missing_cut", "sewn_gap", "wrong_arrival", "double_cut"])
def test_replay_rejects_faulty_assembly(monkeypatch: pytest.MonkeyPatch, fault: str) -> None:
    obj = fill(holed())
    d = design(obj)
    inputs = generated(obj)
    baseline = sequence(
        d, inputs, options=SequenceOptions(trim_excluded=fault != "missing_cut")
    )
    commands = list(baseline.plan.commands)
    code = "MISSING_TRIM"
    if fault == "sewn_gap":
        commands[5] = Stitch(target=pt(20, 1.5))
        code = "REPLAY_MISMATCH"
    if fault == "wrong_arrival":
        commands[5] = Jump(target=pt(20, 1.4))
        code = "SOURCE_STATE_MISMATCH"
    if fault == "double_cut":
        # Simulate two adjacent trim ranges before the first protected crossing.
        commands[21] = Trim()
        code = "INVALID_TRIM"
    spans = [
        replace(b, role="TRIM") if b.start == 21 and fault == "double_cut" else b
        for b in baseline.provenance
    ]
    monkeypatch.setattr(engine, "assemble", lambda *_: (commands, spans))
    rejected(sequence(d, inputs), code)


def test_hand_authored_commands_and_payloads() -> None:
    a = run()
    d = design(a)
    source = replace(
        generated(a)[0],
        statistics=None,
        commands=(Stitch(target=pt(-1)), Stitch(target=pt(-2)), Stitch(target=pt(0))),
    )
    r = sequence(d, [source])
    assert r.plan.commands == (*source.commands, End()) and r.statistics.original_length_mm == 4
    bad = End().model_copy(update={"target": pt(7)})
    rejected(
        replay(r.plan.model_copy(update={"commands": (*source.commands, bad)}), d, [source]),
        "INVALID_INPUT",
    )
