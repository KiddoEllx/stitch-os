"""Write a DST that compares every Satin underlay choice for a physical sew-out.

Run from backend with python -m benchmarks.underlay_sewout. Add --help for the settings.
"""

import argparse
import json
from datetime import datetime
from pathlib import Path

import pyembroidery as pe

from app.core.config import ROOT
from app.domain.design import EmbroideryDesign, EmbroideryLayer, EmbroideryObject
from app.domain.geometry import LineSegment, Point2D
from app.domain.parameters import SatinStitchParameters, Underlay, UnderlayLayer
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


def _layer(kind: str, length: float, spacing: float, inset: float) -> UnderlayLayer:
    return UnderlayLayer(
        kind=kind,
        stitch_length_mm=length,
        inset_mm=inset,
        spacing_mm=spacing if kind == "ZIGZAG" else None,
    )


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
        layers = tuple(_layer(kind, length, spacing, inset) for kind in kinds)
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
                    underlay=Underlay(layers=layers or (UnderlayLayer(kind="NONE"),)),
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


def write(folder: Path, design: EmbroideryDesign) -> dict:
    view = build_example(design, "workspace-v2")
    result = encode(view)
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / "underlay-sewout.dst"
    path.write_bytes(result.data)
    (folder / "underlay-sewout.txt").write_bytes(result.sheet.encode())
    (folder / "underlay-sewout.stitchos").write_bytes(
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
    report = {
        "columns_left_to_right": [
            {
                "column": i,
                "underlay": obj.name,
                "underlay_stitches": counts[obj.id],
                "layers": obj.parameters.underlay.model_dump(mode="json")["layers"],
            }
            for i, obj in enumerate(design.layers[0].objects, 1)
        ],
        "column_mm": [WIDTH_MM, LENGTH_MM],
        "stitches": sewn,
        "trims": view.plan.statistics.trims,
        "dst_bytes": len(result.data),
        "warnings": [d["message"] for d in view.diagnostics],
        "tested_on_fabric": False,
    }
    (folder / "columns.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf8")
    return report


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--length", type=float, default=2.5, help="underlay stitch length, mm")
    parser.add_argument("--spacing", type=float, default=2.0, help="zigzag spacing, mm")
    parser.add_argument("--inset", type=float, default=0.5, help="inset from each rail, mm")
    args = parser.parse_args()
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S-%f")
    folder = ROOT.parent / ".tools" / f"underlay-sewout-{stamp}"
    report = write(folder, sample(args.length, args.spacing, args.inset))
    for column in report["columns_left_to_right"]:
        print(
            f"{column['column']}. {column['underlay']} | "
            f"{column['underlay_stitches']} underlay stitches"
        )
    for warning in report["warnings"]:
        print("Warning:", warning)
    print(f"{report['stitches']} stitches. Not tested on fabric.\n{folder}")


if __name__ == "__main__":
    main()
