"""Independent raw layout checks and pyembroidery interoperability."""

import json
import secrets
from decimal import localcontext
from fractions import Fraction
from math import floor
from pathlib import Path

import pyembroidery as pe
import pytest
from fastapi.testclient import TestClient
from pyembroidery.DstReader import decode_dx, decode_dy

from app.core.config import Settings
from app.domain.design import EmbroideryHoop
from app.domain.geometry import Point2D
from app.domain.plan import ColorChange, Command, End, Jump, Stitch, StitchPlan, Stop, Trim
from app.engines.dst import Export, encode, record, validate
from app.engines.plan_review import PlanSnapshot
from app.engines.stitch_sequence import SequenceOptions, sequence
from app.main import create_app
from app.preview import build_example, example, preview, reference
from tests.stitch_sequence import design, fill, generated, run, satin
from tests.tatami_fill import box, pt

ORIGIN = pt(0)


def sample(*commands: Command, start: Point2D = ORIGIN, name: str = "Test") -> PlanSnapshot:
    d = design()
    plan = StitchPlan(
        schema_version=1,
        id="spec",
        source_design_id=d.id,
        source_revision=7,
        initial_position=start,
        initial_thread_id="A",
        finalized=True,
        commands=(*commands, End()),
    )
    return preview(d, plan, project_name=name)


def mixed() -> PlanSnapshot:
    items = run(triple=True), satin(), fill(box(h=1))
    d = design(*items)
    result = sequence(d, generated(*items), options=SequenceOptions(tie_in=True, tie_off=True))
    return preview(d, result.plan, result)


def check_saved(path: Path, view: PlanSnapshot, result: Export) -> list[tuple[int, int, int]]:
    raw = path.read_bytes()
    assert raw == result.data
    assert len(raw) == 512 + result.report.records * 3
    assert raw[-3:] == b"\0\0\xf3"
    assert raw[124:] == b"\x1a" + b" " * 387 + raw[512:]
    fields = raw[:124].decode("ascii").split("\r")
    assert list(map(len, fields)) == [19, 10, 6, 8, 8, 8, 8, 9, 9, 9, 9, 9, 0]
    assert [f[:3] for f in fields[:-1]] == [
        "LA:",
        "ST:",
        "CO:",
        "+X:",
        "-X:",
        "+Y:",
        "-Y:",
        "AX:",
        "AY:",
        "MX:",
        "MY:",
        "PD:",
    ]
    reader = pe.read_dst(str(path), settings={"trim_at": None, "clipping": False})
    records = [(x, -y, code) for x, y, code in reader.stitches]
    assert int(fields[1][3:]) == len(records) - 1
    assert int(fields[2][3:]) == sum(c == pe.COLOR_CHANGE for _, _, c in records)
    xs = [0] + [x for x, _, _ in records]
    ys = [0] + [y for _, y, _ in records]
    assert [int(f[3:].replace(" ", "")) for f in fields[3:11]] == [
        max(xs),
        -min(xs),
        max(ys),
        -min(ys),
        xs[-1],
        ys[-1],
        0,
        0,
    ]
    assert fields[11] == "PD:******"

    def target(n: float, o: float) -> int:
        q = (Fraction(str(n)) - Fraction(str(o))) * 10
        return (1 if q >= 0 else -1) * floor(abs(q) + Fraction(1, 2))

    origin = view.plan.initial_position
    x = y = cursor = 0
    for c, (a, b) in zip(view.plan.commands, result.ranges, strict=True):
        assert a == cursor
        cursor = b
        block = records[a:b]
        if isinstance(c, Trim):
            assert block == [(x + 2, y + 2, pe.JUMP), (x - 2, y - 2, pe.JUMP), (x, y, pe.JUMP)]
        elif isinstance(c, ColorChange):
            assert block == [(x, y, pe.COLOR_CHANGE)]
            assert raw[512 + a * 3 : 515 + a * 3] == b"\0\0\xc3"
        elif isinstance(c, End):
            assert block == [(x, y, pe.END)]
        else:
            assert isinstance(c, (Stitch, Jump))
            tx = target(c.target.x, origin.x)
            ty = target(c.target.y, origin.y)
            if isinstance(c, Stitch):
                assert block == [(tx, ty, pe.STITCH)]
            else:
                n = (max(abs(tx - x), abs(ty - y)) + 120) // 121
                assert len(block) == n
                for j, (u, v, kind) in enumerate(block, 1):
                    assert kind == pe.JUMP
                    assert abs((u - x) * n - (tx - x) * j) <= n / 2
                    assert abs((v - y) * n - (ty - y) * j) <= n / 2
                if block:
                    assert block[-1] == (tx, ty, pe.JUMP)
            assert abs(origin.x + tx / 10 - c.target.x) <= 0.050000001
            assert abs(origin.y + ty / 10 - c.target.y) <= 0.050000001
            x, y = tx, ty
    assert cursor == len(records)
    return records


@pytest.mark.parametrize("jump", [False, True])
def test_every_movement(jump: bool) -> None:
    for x in range(-121, 122):
        for y in range(-121, 122):
            r = record(x, y, jump=jump)
            assert r[2] & 0xC3 == (0x83 if jump else 3)
            assert decode_dx(*r) == x and -decode_dy(*r) == y


@pytest.mark.parametrize("case", ["solid", "hole", "motif", "mixed"])
def test_generated(tmp_path: Path, case: str) -> None:
    views = {
        "solid": lambda: build_example(reference(False)),
        "hole": lambda: example("hole"),
        "motif": lambda: example("motif"),
        "mixed": mixed,
    }
    view = views[case]()
    original = view.model_dump_json()
    result = encode(view)
    assert encode(view) == result and view.model_dump_json() == original
    saved = view.model_copy(update={"provenance": None, "diagnostics": []})
    assert encode(saved).data == result.data
    assert any("unavailable" in s for s in encode(saved).report.warnings)
    path = tmp_path / "مطرز.dst"
    path.write_bytes(result.data)
    records = check_saved(path, view, result)
    r = result.report
    if case in ("solid", "hole"):
        assert r.start_mm == (0, 0.5) and r.final_units == (0, 90) and r.size_mm == (20, 9)
        assert r.max_error_mm == (0, 0)
        assert (
            r.commands,
            r.stitches,
            r.logical_jumps,
            r.trims,
            r.emitted_jumps,
            r.records,
            r.file_bytes,
        ) == ((60, 50, 9, 0, 9, 60, 692) if case == "solid" else (64, 46, 13, 4, 25, 72, 728))
    if case == "hole":
        for i, k in enumerate([21, 28, 35, 42]):
            a, b = result.ranges[k - 1]
            y = 30 + 10 * i
            x0, x1, x2 = (80, 120, 160) if i % 2 else (120, 80, 40)
            assert records[a - 1] == (x0, y, pe.STITCH)
            assert records[b - 1 : b + 2] == [
                (x0, y, pe.JUMP),
                (x1, y, pe.JUMP),
                (x2, y, pe.STITCH),
            ]
        for (x, y, _), (u, v, kind) in zip([(0, 0, 0), *records[:-1]], records, strict=True):
            if kind == pe.STITCH and 25 < y < 65:
                assert y == v and (max(x, u) <= 80 or min(x, u) >= 120)
    if case == "motif":
        assert r.thread_ids == ("G1", "T2", "I3") and r.changes == 2
        assert r.stitches == 1964 and r.max_displacement_mm < 0.071
    if case == "mixed":
        assert r.thread_ids == ("A", "B", "A") and r.stitches == 50
        assert result.sheet.count("#0011FF") == 3


def test_asymmetric_start_unicode_and_stationary_change(tmp_path: Path) -> None:
    v = sample(
        Stitch(target=pt(-4.9, -3)),
        Stitch(target=pt(-4.9, -2.9)),
        ColorChange(thread_id="B"),
        Stitch(target=pt(-4.9, -2.6)),
        start=pt(-5, -3),
        name="نجمة",
    )
    r = encode(v)
    assert r.data[512:521] == bytes.fromhex("01 00 03 80 00 03 00 00 C3")
    assert r.report.label == "STITCH OS" and r.sheet.startswith("نجمة")
    assert r.report.final_units == (1, 4) and r.report.placement_offset_mm == (5, 3)
    path = tmp_path / "س.dst"
    path.write_bytes(r.data)
    check_saved(path, v, r)
    label = encode(v.model_copy(update={"project_name": "ABC\r\nXYZ\x1a0123456789"}))
    assert label.data[:20] == b"LA:ABC  XYZ 0123456\r"


@pytest.mark.parametrize("sign", [-1, 1])
def test_extremes_splitting_and_rounding(sign: int, tmp_path: Path) -> None:
    a = sample(
        Stitch(target=pt(12.1 * sign, -12.1 * sign)),
        Jump(target=pt(24.3 * sign, -24.3 * sign)),
        Jump(target=pt(0.05 * sign, -0.05 * sign)),
    )
    r = encode(a)
    assert r.report.final_units == (sign, -sign)
    assert r.report.max_error_mm == (0.05, 0.05)
    assert r.ranges[1] == (1, 3) and r.ranges[2] == (3, 5)
    assert any("ordinary jumps" in s for s in r.report.warnings)
    path = tmp_path / "move.dst"
    path.write_bytes(r.data)
    check_saved(path, a, r)
    with pytest.raises(ValueError, match="Command 1 STITCH exceeds"):
        encode(sample(Stitch(target=pt(12.2 * sign))))
    with pytest.raises(ValueError):
        record(0, 122 * sign)


@pytest.mark.parametrize(
    ("origin", "target", "precision"),
    [(1e-30, 0.15, 28), (0.0, 1.2499, 3)],
)
def test_export_rounds_only_after_exact_origin_subtraction(
    origin: float, target: float, precision: int, tmp_path: Path
) -> None:
    view = sample(Stitch(target=pt(target, -target)), start=pt(origin, -origin))
    with localcontext(prec=precision):
        result = encode(view)
    path = tmp_path / "rounding.dst"
    path.write_bytes(result.data)
    check_saved(path, view, result)


def test_collapsed_moves_and_trims() -> None:
    v = sample(
        Stitch(target=pt(0.1)), Trim(), Jump(target=pt(0.11)), Stitch(target=pt(0.2)), Trim()
    )
    r = encode(v)
    assert r.ranges[2] == (4, 4) and r.report.emitted_jumps == 6
    assert r.report.size_mm == (0.5, 0.4) and r.report.final_units == (2, 0)
    assert any("collapsed" in w for w in r.report.warnings)
    with pytest.raises(ValueError, match="strict"):
        encode(v, reject_trims=True)
    with pytest.raises(ValueError, match="Command 2 STITCH collapses"):
        encode(sample(Stitch(target=pt(0.1)), Stitch(target=pt(0.11))))


def test_hoop_checks_marker_and_chords() -> None:
    def hoop(width: float) -> EmbroideryHoop:
        return EmbroideryHoop(
            id="H",
            name="Test hoop",
            shape="RECTANGULAR",
            width_mm=10,
            height_mm=10,
            usable_boundary=box(-1, -1, width, 2),
        )

    v = sample(Stitch(target=pt(1)), Trim())
    assert encode(v.model_copy(update={"hoop": hoop(3)})).report.hoop_checked
    with pytest.raises(ValueError, match="TRIM exceeds"):
        encode(v.model_copy(update={"hoop": hoop(2.1)}))
    cutout = box(-1, -1, 3, 2, holes=(box(0.25, -0.1, 0.2, 0.2).exterior,))
    with pytest.raises(ValueError, match="STITCH exceeds"):
        encode(
            v.model_copy(
                update={"hoop": hoop(3).model_copy(update={"usable_boundary": cutout})}
            )
        )


def test_reject_invalid_sources_and_limits() -> None:
    v = sample(Stitch(target=pt(1)))
    for update in [
        {"revision": 6},
        {"revision": -1},
        {"design_id": "wrong"},
        {"plan": None},
        {"plan": v.plan.model_copy(update={"initial_thread_id": "absent"})},
        {"plan": v.plan.model_copy(update={"commands": [End(), End()]})},
        {"plan": v.plan.model_copy(update={"commands": [Stitch(target=pt(1))]})},
        {
            "plan": v.plan.model_copy(
                update={"initial_position": Point2D.model_construct(x=float("nan"), y=0)}
            )
        },
    ]:
        with pytest.raises(ValueError):
            encode(v.model_copy(update=update))
    for commands, reason in [
        ([Stop()], "STOP"),
        ([Trim(), Trim()], "TRIM"),
        ([Jump(target=pt(10000))], "header"),
        ([Jump(target=pt(1e8))], "budget"),
        ([ColorChange(thread_id="B"), ColorChange(thread_id="A")] * 500, "999"),
    ]:
        with pytest.raises(ValueError, match=reason):
            encode(sample(Stitch(target=pt(1)), *commands))


def test_corruption() -> None:
    b = encode(example("hole")).data
    for bad in (
        b[:-1],
        b[:-3],
        b + b"\x1a",
        b + b[-3:],
        b.replace(b"  71", b"  72", 1),
        b[:512] + b"\x03\x00\x03" + b[515:],
        b[:512] + b"\x01\x00\xc3" + b[515:],
        b[:125] + b"X" + b[126:],
    ):
        with pytest.raises(ValueError):
            validate(bad)


def test_authenticated_prepare(tmp_path: Path) -> None:
    token = secrets.token_urlsafe()
    settings = Settings.from_environment(token).model_copy(update={"database": tmp_path / "db"})
    with TestClient(create_app(settings)) as client:
        url = "/api/v1/preview/dst"
        assert client.post(url).status_code == 401
        client.headers.update({"Authorization": f"Bearer {token}"})
        src = client.post("/api/v1/preview/hole").content
        response = client.post(url, content=src)
        header, data = response.content.split(b"\n", 1)
        assert json.loads(header)["report"]["file_bytes"] == 728
        assert data == encode(example("hole")).data
        assert client.post(url + "-strict", content=src).status_code == 422
        assert client.post(url, json={"path": "elsewhere"}).status_code == 422
        assert client.post(url, json={**json.loads(src), "revision": 3}).status_code == 422
