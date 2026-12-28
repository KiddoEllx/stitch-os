"""Schema 1 fixtures. A and B deliberately use identical colors."""

from app.domain.design import EmbroideryDesign, EmbroideryLayer, EmbroideryObject
from app.domain.geometry import PolygonGeometry, Polyline
from app.domain.parameters import RunningStitchParameters, TripleRunningParameters
from app.domain.threads import EmbroideryThread, ThreadColor, ThreadPalette
from app.engines import running_stitch, satin_stitch, tatami_fill
from app.engines.stitch_sequence.models import Generated
from tests.satin_stitch import params as satin_params
from tests.satin_stitch import straight
from tests.tatami_fill import box, opts, params, pt


def layer(name: str, *objects: EmbroideryObject) -> EmbroideryLayer:
    return EmbroideryLayer(id=name, name=name, objects=objects)


def design(*objects: EmbroideryObject) -> EmbroideryDesign:
    palette = ThreadPalette(
        threads=tuple(
            EmbroideryThread(id=t, name=t, color=ThreadColor.from_hex("#0011ff"))
            for t in ("A", "B")
        )
    )
    return EmbroideryDesign(
        id="design",
        name="Sample",
        revision=7,
        palette=palette,
        layers=(layer("one", *objects),),
    )


def fill(
    area: PolygonGeometry | None = None, key: str = "fill", thread: str = "A", comp: float = 0
) -> EmbroideryObject:
    return EmbroideryObject(
        id=key,
        name=key,
        source_geometry=area or box(),
        thread_id=thread,
        parameters=params(comp=comp),
    )


def run(
    key: str = "run", x: float = -2, end: float = 0, thread: str = "A", triple: bool = False
) -> EmbroideryObject:
    p = (
        TripleRunningParameters(stitch_length_mm=2, repeat_count=3)
        if triple
        else RunningStitchParameters(stitch_length_mm=2)
    )
    return EmbroideryObject(
        id=key,
        name=key,
        source_geometry=Polyline(points=(pt(x), pt(end)), closed=False),
        thread_id=thread,
        parameters=p,
    )


def satin() -> EmbroideryObject:
    return EmbroideryObject(
        id="satin",
        name="Split",
        thread_id="B",
        source_geometry=straight(8, 2),
        parameters=satin_params(maximum=3, split=3),
    )


def generated(*objects: EmbroideryObject) -> list[Generated]:
    items = []
    for obj in objects:
        if obj.stitch_type == "TATAMI_FILL":
            items.append(tatami_fill.generate(obj, options=opts(), source_revision=7))
        elif obj.stitch_type == "SATIN":
            items.append(
                satin_stitch.generate(
                    obj,
                    options=satin_stitch.SatinOptions(spacing_convention="SAME_SIDE"),
                    source_revision=7,
                )
            )
        else:
            items.append(running_stitch.generate(obj, source_revision=7))
    return items
