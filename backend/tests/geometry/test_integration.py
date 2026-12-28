import json

from app.domain.geometry import PolygonGeometry
from app.domain.serialization import deserialize_project, serialize_project
from app.geometry.polygons import area, boolean
from app.geometry.transforms import Affine

from . import box


def test_schema_one_integration(rectangle: PolygonGeometry) -> None:
    result = boolean("DIFFERENCE", [rectangle, box(10, 10, 10, 10)])
    shape = Affine.translation(-50, -25).apply(result[0])
    data = {
        "schema_version": 1,
        "id": "demo",
        "name": "Test",
        "created_at": "2026-12-27T00:00:00Z",
        "updated_at": "2026-12-27T00:00:00Z",
        "design": {
            "id": "a",
            "name": "Design",
            "hoop": {
                "id": "h",
                "name": "Sample",
                "shape": "RECTANGULAR",
                "width_mm": 110,
                "height_mm": 60,
                "usable_boundary": shape.model_dump(mode="json"),
            },
        },
    }
    original = deserialize_project(json.dumps(data))
    restored = deserialize_project(serialize_project(original))
    assert original == restored
    assert restored.design.hoop.usable_boundary == shape
    assert area(restored.design.hoop.usable_boundary) == 4900
    assert restored.stitch_plan is None
