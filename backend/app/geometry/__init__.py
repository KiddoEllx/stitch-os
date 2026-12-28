"""Core operations that require only the domain model and the standard library."""

from .paths import PathMeasure, flatten, path_length, reverse_path
from .precision import AccuracyError, GeometryError, LimitError
from .transforms import Affine

__all__ = [
    "AccuracyError",
    "Affine",
    "GeometryError",
    "LimitError",
    "PathMeasure",
    "flatten",
    "path_length",
    "reverse_path",
]
