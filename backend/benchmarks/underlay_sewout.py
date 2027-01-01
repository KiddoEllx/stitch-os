"""Write DST files that compare every Satin and Tatami underlay choice for a physical sew-out.

Run from backend with python -m benchmarks.underlay_sewout. Add --help for the settings.
"""

import argparse
import json
from datetime import datetime
from pathlib import Path

import pyembroidery as pe

from app.core.config import ROOT
from app.domain.design import EmbroideryDesign, EmbroideryLayer, EmbroideryObject
from app.domain.geometry import LineSegment, Point2D, PolygonGeometry, Polyline
from app.domain.parameters import (
    RunningStitchParameters,
    SatinStitchParameters,
    TatamiFillParameters,
    Underlay,
    UnderlayLayer,
)
from app.domain.threads import EmbroideryThread, ThreadColor, ThreadPalette
from app.engines.dst import encode
from app.engines.satin_stitch import column_from_rails
from app.preview import build_example
from app.workspace import serialize_workspace

WIDTH_MM = 6.0
LENGTH_MM = 20.0
CHOICES = {
    "None": (),
    "Center run": ("CENTER_RUN",),
    "Edge run": ("EDGE_RUN",),
    "Zigzag": ("ZIGZAG",),
    "Edge run + Zigzag": ("EDGE_RUN", "ZIGZAG"),
}
FILL_MM = 20.0
# Sewn in this order, then outlined in the same order.
FILL_CHOICES = {
    "None": ("top left", ()),
    "Edge run": ("top right", ("EDGE_RUN",)),
    "Fill": ("bottom left", ("TATAMI",)),
    "Edge run + Fill": ("bottom right", ("EDGE_RUN", "TATAMI")),
}


def _layer(kind: str, length: float, spacing: float, inset: float) -> UnderlayLayer:
    return UnderlayLayer(
        kind=kind,
        stitch_length_mm=length,
        inset_mm=inset,
        spacing_mm=spacing if kind in ("ZIGZAG", "TATAMI") else None,
    )


def _underlay(kinds: tuple[str, ...], length: float, spacing: float, inset: float) -> Underlay:
    layers = tuple(_layer(kind, length, spacing, inset) for kind in kinds)
    return Underlay(layers=layers or (UnderlayLayer(kind="NONE"),))


def sample(
    length: float = 2.5, spacing: float = 2.0, inset: float = 0.5, gap: float = 6.0
) -> EmbroideryDesign:
    """Upright columns from left to right in the order of CHOICES, sewn in that order."""
    objects = []
    for i, (name, kinds) in enumerate(CHOICES.items()):
        x = i * (WIDTH_MM + gap)
        rails = [
            LineSegment(start=Point2D(x=a, y=0.0), end=Point2D(x=a, y=LENGTH_MM))
            for a in (x, x + WIDTH_MM)
        ]
        objects.append(
            EmbroideryObject(
                id=f"column-{i + 1}",
                name=name,
                thread_id="A",
                source_geometry=column_from_rails(*rails),
                parameters=SatinStitchParameters(
                    spacing_mm=0.25,
                    maximum_stitch_length_mm=7.0,
                    pull_compensation_mm=0.0,
                    underlay=_underlay(kinds, length, spacing, inset),
                ),
            )
        )
    return EmbroideryDesign(
        id="underlay-sewout",
        name="Underlay test",
        revision=1,
        palette=ThreadPalette(
            threads=(
                EmbroideryThread(
                    id="A", name="Test thread", color=ThreadColor.from_hex("#1F5FBF")
                ),
            )
        ),
        layers=(EmbroideryLayer(id="columns", name="Columns", objects=tuple(objects)),),
    )


def fill_sample(
    length: float = 3.0, spacing: float = 3.0, inset: float = 0.5, gap: float = 6.0
) -> EmbroideryDesign:
    """Squares in two rows in the order of FILL_CHOICES. Outlines follow in a second color."""
    fills = []
    outlines = []
    for i, (name, (_, kinds)) in enumerate(FILL_CHOICES.items()):
        x = (i % 2) * (FILL_MM + gap)
        y = (1 - i // 2) * (FILL_MM + gap)
        corners = ((0, 0), (FILL_MM, 0), (FILL_MM, FILL_MM), (0, FILL_MM))
        square = Polyline(
            points=tuple(Point2D(x=x + a, y=y + b) for a, b in corners), closed=True
        )
        fills.append(
            EmbroideryObject(
                id=f"fill-{i + 1}",
                name=name,
                thread_id="A",
                source_geometry=PolygonGeometry(exterior=square),
                parameters=TatamiFillParameters(
                    row_spacing_mm=0.4,
                    stitch_length_mm=4.0,
                    angle_deg=0.0,
                    pull_compensation_mm=0.0,
                    underlay=_underlay(kinds, length, spacing, inset),
                ),
            )
        )
        outlines.append(
            EmbroideryObject(
                id=f"outline-{i + 1}",
                name=f"{name} outline",
                thread_id="B",
                source_geometry=square,
                parameters=RunningStitchParameters(stitch_length_mm=2.5),
            )
        )
    threads = (("A", "Fill thread", "#1F5FBF"), ("B", "Outline thread", "#D1242F"))
    return EmbroideryDesign(
        id="fill-underlay-sewout",
        name="Fill underlay",
        revision=1,
        palette=ThreadPalette(
            threads=tuple(
                EmbroideryThread(id=key, name=name, color=ThreadColor.from_hex(color))
                for key, name, color in threads
            )
        ),
        layers=(
            EmbroideryLayer(id="fills", name="Fills", objects=tuple(fills)),
            EmbroideryLayer(id="outlines", name="Outlines", objects=tuple(outlines)),
        ),
    )


def _save(folder: Path, design: EmbroideryDesign) -> tuple[dict, dict[str, int]]:
    """Write one file set named after the design and count the underlay of each object."""
    view = build_example(design, "workspace-v2")
    result = encode(view)
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / f"{design.id}.dst"
    path.write_bytes(result.data)
    (folder / f"{design.id}.txt").write_bytes(result.sheet.encode())
    (folder / f"{design.id}.stitchos").write_bytes(
        serialize_workspace(view.model_dump_json(exclude_none=True).encode())
    )
    # Read the file back with the independent decoder before anyone sews it.
    decoded = pe.read_dst(str(path), settings={"trim_at": None, "clipping": False}).stitches
    sewn = sum(kind == pe.STITCH for _, _, kind in decoded)
    if sewn != view.plan.statistics.stitches:
        raise RuntimeError("The decoded DST does not match the plan.")
    counts = {obj.id: 0 for obj in design.layers[0].objects}
    for block in view.provenance or ():
        if block["role"] == "UNDERLAY":
            counts[block["source"]["object_id"]] += block["stop"] - block["start"]
    totals = {
        "stitches": sewn,
        "trims": view.plan.statistics.trims,
        "dst_bytes": len(result.data),
        "warnings": [d["message"] for d in view.diagnostics],
        # What the export dialog shows. Generation can succeed while these stay open.
        "operator_checks": list(result.report.warnings),
        "tested_on_fabric": False,
    }
    return totals, counts


def _described(obj: EmbroideryObject, counts: dict[str, int]) -> dict:
    return {
        "underlay": obj.name,
        "underlay_stitches": counts[obj.id],
        "layers": obj.parameters.underlay.model_dump(mode="json")["layers"],
    }


def write(folder: Path, design: EmbroideryDesign) -> dict:
    totals, counts = _save(folder, design)
    report = {
        "columns_left_to_right": [
            {"column": i, **_described(obj, counts)}
            for i, obj in enumerate(design.layers[0].objects, 1)
        ],
        "column_mm": [WIDTH_MM, LENGTH_MM],
        **totals,
    }
    (folder / "columns.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf8")
    return report


def write_fills(folder: Path, design: EmbroideryDesign) -> dict:
    totals, counts = _save(folder, design)
    report = {
        "fills_in_sewing_order": [
            {"fill": i, "position": FILL_CHOICES[obj.name][0], **_described(obj, counts)}
            for i, obj in enumerate(design.layers[0].objects, 1)
        ],
        "outlines": "After every fill, in the same order, in the second color",
        "fill_mm": [FILL_MM, FILL_MM],
        **totals,
    }
    (folder / "fills.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf8")
    return report


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--length", type=float, default=2.5, help="Satin underlay stitch, mm")
    parser.add_argument("--spacing", type=float, default=2.0, help="Satin zigzag spacing, mm")
    parser.add_argument("--inset", type=float, default=0.5, help="Satin inset, mm")
    parser.add_argument(
        "--fill-length", type=float, default=3.0, help="fill underlay stitch, mm"
    )
    parser.add_argument(
        "--fill-spacing", type=float, default=3.0, help="fill underlay rows, mm"
    )
    parser.add_argument("--fill-inset", type=float, default=0.5, help="fill inset, mm")
    args = parser.parse_args()
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S-%f")
    folder = ROOT.parent / ".tools" / f"underlay-sewout-{stamp}"
    satin = write(folder, sample(args.length, args.spacing, args.inset))
    fills = write_fills(
        folder, fill_sample(args.fill_length, args.fill_spacing, args.fill_inset)
    )
    print("Satin columns, left to right")
    for column in satin["columns_left_to_right"]:
        print(
            f"{column['column']}. {column['underlay']} | "
            f"{column['underlay_stitches']} underlay stitches"
        )
    print("Fills, in sewing order. Outlines follow in the second color.")
    for item in fills["fills_in_sewing_order"]:
        print(
            f"{item['fill']}. {item['position']} | {item['underlay']} | "
            f"{item['underlay_stitches']} underlay stitches"
        )
    for warning in (*satin["warnings"], *fills["warnings"]):
        print("Warning:", warning)
    for design, report in (("Satin columns", satin), ("Fills", fills)):
        print(f"{design}, check before sewing:")
        for check in report["operator_checks"]:
            print(f"- {check}")
    print(f"{satin['stitches']} and {fills['stitches']} stitches. Not tested on fabric.")
    print(folder)


if __name__ == "__main__":
    main()
