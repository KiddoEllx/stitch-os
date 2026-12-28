import math

import pytest
from pydantic import ValidationError

from app.domain.design import EmbroideryDesign, EmbroideryLayer, EmbroideryObject
from app.domain.parameters import (
    RunningStitchParameters,
    SatinStitchParameters,
    Stagger,
    StitchType,
    TatamiFillParameters,
    TripleRunningParameters,
    Underlay,
    UnderlayLayer,
    ZigzagParameters,
)
from app.domain.threads import EmbroideryThread, ThreadColor, ThreadPalette


def test_color_and_identity() -> None:
    rgb = ThreadColor.from_hex("#ff0A00")
    assert rgb.hex == "#FF0A00"
    assert rgb.model_dump() == {"red": 255, "green": 10, "blue": 0}
    a = EmbroideryThread(
        id="a", name="One", color=rgb, manufacturer="Example A", catalog_number="1"
    )
    b = EmbroideryThread(
        id="b", name="Two", color=rgb, manufacturer="Example B", catalog_number="2"
    )
    assert ThreadPalette(threads=(a, b)).ids == {"a", "b"}
    with pytest.raises(ValidationError, match="duplicate thread"):
        ThreadPalette(threads=(a, a))


@pytest.mark.parametrize("bad", [-1, 256, True, 1.5, "23"])
def test_rgb(bad: object) -> None:
    for channel in ("red", "green", "blue"):
        with pytest.raises(ValidationError, match=channel):
            ThreadColor.model_validate({"red": 0, "green": 0, "blue": 0, channel: bad})


@pytest.mark.parametrize("bad", ["#000", "FF0000", "#FF00FG", "#FFFFFFFF", "#FF0011 "])
def test_hex(bad: str) -> None:
    with pytest.raises(ValueError, match="RRGGBB"):
        ThreadColor.from_hex(bad)


@pytest.mark.parametrize("key", ["", " ", "a b", None, 1])
def test_required_identifier(key: object) -> None:
    with pytest.raises(ValidationError):
        EmbroideryDesign(id=key, name="Valid")


@pytest.mark.parametrize("bad", [0, -1, math.nan, math.inf, True, "2"])
def test_lengths_and_spacing(bad: object) -> None:
    with pytest.raises(ValidationError):
        RunningStitchParameters(stitch_length_mm=bad)
    with pytest.raises(ValidationError):
        ZigzagParameters(width_mm=1, spacing_mm=bad)


@pytest.mark.parametrize("count", [True, 1, 2, 3.0, 4, "3"])
def test_repeats(count: object) -> None:
    with pytest.raises(ValidationError):
        TripleRunningParameters(stitch_length_mm=1, repeat_count=count)


def test_underlay(satin: EmbroideryObject) -> None:
    assert [layer.kind for layer in satin.parameters.underlay.layers] == [
        "CENTER_RUN",
        "ZIGZAG",
    ]
    edge = UnderlayLayer(kind="EDGE_RUN", stitch_length_mm=2)
    tatami = UnderlayLayer(kind="TATAMI", stitch_length_mm=2, spacing_mm=1)
    assert Underlay(layers=(edge, tatami)).layers[1] == tatami
    with pytest.raises(ValidationError):
        Underlay(layers=())
    with pytest.raises(ValidationError, match="only"):
        Underlay(layers=(UnderlayLayer(kind="NONE"), edge))
    for layer in [
        {"kind": "NONE", "stitch_length_mm": 1},
        {"kind": "TATAMI"},
        {"kind": "EDGE_RUN", "spacing_mm": 1, "stitch_length_mm": 2},
        {"kind": "ZIGZAG", "stitch_length_mm": 1},
    ]:
        with pytest.raises(ValidationError):
            UnderlayLayer.model_validate(layer)


def test_satin_and_tatami(satin: EmbroideryObject, fill: EmbroideryObject) -> None:
    with pytest.raises(ValidationError, match="split"):
        SatinStitchParameters.model_validate(
            {**vars(satin.parameters), "maximum_stitch_length_mm": 2}
        )
    for values in [{"pull_compensation_mm": math.inf}, {"spacing_mm": 0}, {"density": 3}]:
        with pytest.raises(ValidationError):
            SatinStitchParameters.model_validate({**vars(satin.parameters), **values})
    for values in [
        {"angle_deg": -1},
        {"angle_deg": 360},
        {"angle_deg": math.nan},
        {"row_spacing_mm": 0},
        {"pull_compensation_mm": math.nan},
    ]:
        with pytest.raises(ValidationError):
            TatamiFillParameters.model_validate({**vars(fill.parameters), **values})
    for fraction, cycle in [(0, 2), (1, 3), (0.25, 1), (0.5, 2.5)]:
        with pytest.raises(ValidationError):
            Stagger(offset_fraction=fraction, cycle_rows=cycle)


def test_object_type_and_order(design: EmbroideryDesign) -> None:
    base, top = design.layers
    assert [base.id, top.id] == ["base", "top"]
    assert [obj.id for obj in base.objects] == ["fill", "outline"]
    assert {obj.stitch_type for layer in design.layers for obj in layer.objects} == set(
        StitchType
    )
    manual = top.objects[1]
    assert manual.geometry == manual.parameters.path
    for obj in (base.objects[0], top.objects[0], manual):
        with pytest.raises(ValidationError, match=obj.id):
            EmbroideryObject.model_validate(
                {**vars(obj), "source_geometry": base.objects[1].geometry}
            )
    with pytest.raises(ValidationError, match="requires"):
        EmbroideryObject.model_validate({**vars(base.objects[1]), "source_geometry": None})
    with pytest.raises(ValidationError):
        EmbroideryObject.model_validate(
            {**vars(manual), "parameters": {"stitch_type": "RUNNING", "spacing_mm": 2}}
        )


def test_invalid_design_references(design: EmbroideryDesign, outline: EmbroideryObject) -> None:
    with pytest.raises(ValidationError, match="unknown thread"):
        design.revised(palette=ThreadPalette())
    with pytest.raises(ValidationError, match="duplicate layer"):
        design.revised(layers=(design.layers[0], design.layers[0]))
    with pytest.raises(ValidationError, match="duplicate object"):
        EmbroideryLayer(id="bad", name="Layer", objects=(outline, outline))
    extra = EmbroideryLayer(id="another", name="Layer", objects=(outline,))
    with pytest.raises(ValidationError, match="duplicate object"):
        design.revised(layers=(*design.layers, extra))


def test_revisions_and_immutable_data(design: EmbroideryDesign) -> None:
    revised = design.revised(layers=tuple(reversed(design.layers)))
    assert revised.revision == 3 and design.revision == 2 and revised.id == design.id
    assert revised.layers[0] == design.layers[1]
    with pytest.raises(ValueError):
        design.revised(id="different")
    with pytest.raises(ValidationError):
        design.name = "edited"
    with pytest.raises(TypeError):
        design.metadata["draft"] = False
    with pytest.raises(ValidationError):
        design.revised(metadata={"value": math.nan})
