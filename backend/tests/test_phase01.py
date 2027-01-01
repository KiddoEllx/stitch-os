"""Phase 01 acceptance cases shared by Pytest and the native run."""

import json
import os
from pathlib import Path
from time import perf_counter

import pyembroidery as pe
import pytest
from shapely import LinearRing, LineString, Polygon

from app.domain.design import EmbroideryDesign
from app.domain.geometry import Polyline
from app.domain.plan import StitchPlan
from app.domain.project import EmbroideryProject
from app.domain.serialization import deserialize_project, serialize_project
from app.engines import running_stitch, satin_stitch, tatami_fill
from app.engines.dst import encode
from app.engines.plan_review import states
from app.engines.stitch_sequence import SequenceOptions, replay, sequence
from app.engines.stitch_sequence.models import Generated
from app.preview import example, motif, open_project, preview, reference
from tests.stitch_sequence import design, fill, layer, run, satin
from tests.tatami_fill import box, pt
from tests.test_dst import check_saved

REFERENCES = {
    "solid": [10, 50, 9, 0, 60, 200, 9, 9, 60, 692],
    "hole": [14, 46, 13, 4, 64, 184, 25, 25, 72, 728],
}
CASES = (*REFERENCES, "star", "mixed", "holes", "1k", "10k", "100k")
STAMP = "2026-01-01T00:00:00Z"


def fixture(key: str) -> EmbroideryDesign:
    if key in REFERENCES:
        return reference(key == "hole")
    if key == "star":
        return motif()
    if key == "mixed":
        outline = run("elbow").model_copy(
            update={
                "source_geometry": Polyline(
                    points=(pt(-41.25, -3.15), pt(-37.85, -3.15), pt(-37.85, 2.05)),
                    closed=False,
                )
            }
        )
        return design().model_copy(
            update={
                "name": "ورد A B A",
                "layers": (
                    layer("paths", outline, run(triple=True)),
                    layer("bands", satin(), fill(box(h=2))),
                ),
            }
        )
    if key == "holes":
        holes = tuple(box(x, 5, 8, 10).exterior for x in (8, 24, 40, 56))
        return design(fill(box(w=80, h=20, holes=holes)))
    return design(fill(box(w=400, h=int(key[:-1]) * 10)))


def generate(d: EmbroideryDesign) -> list[Generated]:
    results: list[Generated] = []
    for group in d.layers:
        for obj in group.objects:
            if obj.stitch_type == "TATAMI_FILL":
                result = tatami_fill.generate(
                    obj,
                    source_revision=d.revision,
                    options=tatami_fill.TatamiOptions(
                        distribution_mode="BALANCED",
                        maximum_stitch_length_mm=4,
                        row_phase_mm=obj.parameters.row_spacing_mm / 2,
                    ),
                )
            elif obj.stitch_type == "SATIN":
                result = satin_stitch.generate(
                    obj,
                    source_revision=d.revision,
                    options=satin_stitch.SatinOptions(
                        spacing_convention="SAME_SIDE" if obj.id == "satin" else "PASS"
                    ),
                )
            else:
                result = running_stitch.generate(
                    obj,
                    source_revision=d.revision,
                    options=running_stitch.RunningOptions(preserve_corners=True),
                )
            results.append(result)
    return results


def write_truth(folder: Path, key: str, plan: StitchPlan) -> None:
    with (folder / f"{key}.states.json").open("x", encoding="utf8") as f:
        json.dump(
            [
                [p.x, p.y, t, attached, sewn, moves]
                for p, t, attached, sewn, moves in states(plan)
            ],
            f,
        )


def check_motif(d: EmbroideryDesign) -> None:
    objects = d.layers[0].objects
    assert [o.id for o in objects] == [
        "star",
        "border",
        *(f"{part}-{i}" for i in range(8) for part in ("kite", "tile", "spoke")),
        *(f"satin-{i}" for i in range(8)),
        "tatami",
    ]
    center = objects[-1].source_geometry
    for path in [*(o.source_geometry for o in objects[:26]), center.exterior, *center.holes]:
        ring = LinearRing([(p.x, p.y) for p in path.points])
        assert path.closed and ring.is_simple and ring.is_ccw
    for obj in objects[26:-1]:
        column = obj.source_geometry
        for rail in (column.left_rail, column.right_rail):
            a, _, b = rail.points
            assert not rail.closed and a.x * b.y > a.y * b.x


def build(folder: Path, key: str) -> dict:
    d = fixture(key)
    ties = key == "mixed"
    options = SequenceOptions(
        tie_in=ties,
        tie_off=ties,
        trim_excluded=True,
        maximum_source_stitches=100_000,
        maximum_total_commands=150_000,
    )
    t = perf_counter()
    results = generate(d)
    gen = perf_counter()
    result = sequence(d, results, options=options)
    seq = perf_counter()
    plan = result.plan
    assert plan and result.statistics, result.diagnostics
    stats = result.statistics
    assert (
        plan.source_revision == d.revision
        and stats.ends == 1
        and plan.commands[-1].kind == "END"
    )
    assert (
        plan.initial_position == results[0].initial_position
        if key in ("star", "mixed")
        else plan.initial_position == results[0].fragments[0].initial_position
    )
    sources = [b for b in result.provenance if b.role == "SOURCE"]
    fragments = [
        (g.source_object_id, f)
        for g in results
        for f in (g.fragments if isinstance(g, tatami_fill.TatamiFillResult) else [g])
    ]
    for block, (object_id, fragment) in zip(sources, fragments, strict=True):
        assert block.source.object_id == object_id
        assert plan.commands[block.start : block.stop] == fragment.commands
    project = EmbroideryProject(
        id=key,
        name=d.name,
        design=d,
        stitch_plan=plan,
        schema_version=1,
        created_at=STAMP,
        updated_at=STAMP,
    )
    data = serialize_project(project).encode()
    path = folder / f"{key}.json"
    with path.open("xb") as f:
        f.write(data)
    saved = path.read_bytes()
    start = perf_counter()
    restored = deserialize_project(saved)
    loaded = perf_counter()
    assert restored == project and restored.stitch_plan == plan
    audit = replay(restored.stitch_plan, restored.design, results, options=options)
    assert audit.statistics == stats and audit.provenance == result.provenance
    before = encode(preview(d, plan, result))
    view = open_project(saved)
    assert view.plan == plan and view.provenance is None
    start_encode = perf_counter()
    encoded = encode(view)
    end_encode = perf_counter()
    assert before.data == encoded.data and before.ranges == encoded.ranges
    report = encoded.report
    changes = [i for i, c in enumerate(plan.commands, 1) if c.kind == "COLOR_CHANGE"]
    if key in REFERENCES:
        assert plan.initial_position == pt(0, 0.5) and stats.final_position == pt(0, 9.5)
        assert report.final_units == (0, 90) and report.size_mm == (20, 9)
    if key == "mixed":
        assert changes == [20, 56]
        assert report.thread_ids == ("A", "B", "A") and stats.tie_stitches > 0
        assert len({t.color for t in d.palette.threads}) == 1
        assert any(
            command.kind == "JUMP" and b - a > 1
            for command, (a, b) in zip(plan.commands, encoded.ranges, strict=True)
        )
        triple = next(b for b in sources if b.source.object_id == "run")
        assert [c.target.x for c in plan.commands[triple.start : triple.stop]] == [0, -2, 0]
        assert sum(b.stop - b.start for b in sources if b.source.object_id == "satin") == 30
    if key == "star":
        check_motif(d)
        assert changes == [788, 1749]
        assert example("motif").plan == plan and report.thread_ids == ("G1", "T2", "I3")
        assert plan.initial_position == pt(43) and report.final_units == (-432, 148)
        assert stats.movement_bounds.min_x == -43 and stats.movement_bounds.max_y == 43
        assert stats.movement_bounds.max_x == 43 and stats.movement_bounds.min_y == -43
    if key.endswith("k"):
        assert stats.original_stitches == 1000 * int(key[:-1])
    if key == "holes":
        assert report.trims == 40
    actual = [
        stats.fragment_count,
        stats.original_stitches,
        stats.logical_jumps,
        stats.trims,
        stats.total_commands,
        stats.original_length_mm,
        stats.travel_mm,
        report.emitted_jumps,
        report.records,
        report.file_bytes,
    ]
    if key in REFERENCES:
        assert actual == REFERENCES[key], (key, actual)
    write_truth(folder, key, plan)
    # Separate reference I/O from the native Save As files and timings.
    start_disk = perf_counter()
    with (folder / f"{key}.expected.dst").open("xb") as f:
        f.write(before.data)
        f.flush()
        os.fsync(f.fileno())
    end_disk = perf_counter()
    return dict(
        actual=actual,
        expected=REFERENCES.get(key, "exact plan, order and byte equality"),
        threads=report.thread_ids,
        change_commands=changes,
        ties=stats.tie_stitches,
        max_error_mm=report.max_error_mm,
        generation_s=gen - t,
        sequence_s=seq - gen,
        json_load_s=loaded - start,
        encode_s=end_encode - start_encode,
        disk_s=end_disk - start_disk,
    )


def raw_records(data: bytes) -> list[tuple[int, int, int]]:
    """Read the profile bit weights directly, without calling the writer or reader."""
    assert data[:3] == b"LA:" and len(data) % 3 == 2 and data[-3:] == bytes.fromhex("0000f3")
    x = y = 0
    out = []
    for i in range(512, len(data), 3):
        a, b, c = data[i : i + 3]
        if c in (195, 243):
            assert a == b == 0 and (c == 243) == (i == len(data) - 3)
            kind = pe.END if c == 243 else pe.COLOR_CHANGE
        else:
            assert c & 195 in (3, 131)
            kind = pe.JUMP if c & 128 else pe.STITCH
            for byte, shift, weight in (
                (a, 0, 1),
                (b, 0, 3),
                (a, 2, 9),
                (b, 2, 27),
                (c, 2, 81),
            ):
                horiz = (byte >> shift) & 3
                vert = (byte >> (6 - shift)) & 3
                assert horiz != 3 and vert != 3
                x += (0, 1, -1)[horiz] * weight
                y += (0, -1, 1)[vert] * weight
        out.append((x, y, kind))
    return out


def verify(folder: Path, key: str, native: bool = True) -> dict:
    path = folder / (key + (".dst" if native else ".expected.dst"))
    data = path.read_bytes()
    assert data == (folder / f"{key}.expected.dst").read_bytes()
    saved = (folder / f"{key}.json").read_bytes()
    view = open_project(saved)
    result = encode(view)
    start = perf_counter()
    records = raw_records(data)
    decoded = perf_counter()
    assert records == check_saved(path, view, result)
    compared = perf_counter()
    origin = view.plan.initial_position
    dx = dy = 0.0
    for command, (_, stop) in zip(view.plan.commands, result.ranges, strict=True):
        if command.kind in ("STITCH", "JUMP"):
            x, y, _ = records[stop - 1] if stop else (0, 0, None)
            dx = max(dx, abs(origin.x + x / 10 - command.target.x))
            dy = max(dy, abs(origin.y + y / 10 - command.target.y))
    assert (dx, dy) == pytest.approx(result.report.max_error_mm, abs=1e-9, rel=0)
    assert max(dx, dy) <= 0.050000001
    if key == "hole":
        opening = Polygon([(80, 25), (120, 25), (120, 65), (80, 65)])
        for (x, y, _), (u, v, kind) in zip([(0, 0, 0), *records[:-1]], records, strict=True):
            if kind == pe.STITCH:
                assert LineString([(x, y), (u, v)]).relate_pattern(opening, "F**F*****")
        for row, k in enumerate((21, 28, 35, 42)):
            end = result.ranges[k - 1][1]
            y = 30 + 10 * row
            a, b, c = (80, 120, 160) if row % 2 else (120, 80, 40)
            assert records[end - 1 : end + 2] == [
                (a, y, pe.JUMP),
                (b, y, pe.JUMP),
                (c, y, pe.STITCH),
            ]
    if native and key in ("solid", "hole", "star", "mixed"):
        sheet = (folder / f"{key}.txt").read_bytes()
        assert sheet == result.sheet.encode()
        ids = [
            line.split(". ", 1)[1].split(" | ")[0] for line in sheet.decode().splitlines()[2:]
        ]
        assert ids == [view.plan.initial_thread_id] + [
            c.thread_id for c in view.plan.commands if c.kind == "COLOR_CHANGE"
        ]
    return dict(
        expected=result.report.records,
        actual=len(records),
        decoded_error_mm=(dx, dy),
        change_records=[
            i for i, (_, _, kind) in enumerate(records, 1) if kind == pe.COLOR_CHANGE
        ],
        raw_s=decoded - start,
        reader_and_comparison_s=compared - decoded,
        bytes=len(data),
        path=path.name,
    )


@pytest.mark.parametrize("key", ["solid", "hole", "star", "mixed", "holes"])
def test_phase_chain(key: str, tmp_path: Path) -> None:
    build(tmp_path, key)
    verify(tmp_path, key, False)


def test_legacy_and_malformed() -> None:
    data = (Path(__file__).parent / "fixtures/legacy_step18.json").read_bytes()
    view = open_project(data)
    assert not view.provenance and view.plan == deserialize_project(data).stitch_plan
    assert view.plan.commands[5].kind == "STOP" and len(view.plan.commands) == 57
    with pytest.raises(ValueError, match="STOP"):
        encode(view)
    raw = encode(example("hole")).data
    for bad in (raw[:-3], raw + b"x", raw[:512] + bytes.fromhex("030003") + raw[515:]):
        with pytest.raises(AssertionError):
            raw_records(bad)
