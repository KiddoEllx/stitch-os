"""Numerical checks and bounded work for the geometry engine."""

from math import isfinite
from numbers import Real

# Physical budgets. Independent of schema 1's endpoint coincidence test.
DEFAULT_DEVIATION_MM = 0.01
DEFAULT_LENGTH_ERROR_MM = 0.001
MAX_DEPTH = 32
MAX_POINTS = 1_000_000
MAX_SCANLINES = 100_000


class GeometryError(ValueError):
    """Undefined geometry or a non-representable result."""


class AccuracyError(GeometryError):
    """The requested error bound could not be met."""


class LimitError(GeometryError):
    """A work or output limit would be exceeded."""


def finite(value: float, name: str = "value") -> float:
    if isinstance(value, bool) or not isinstance(value, Real) or not isfinite(value):
        raise GeometryError(f"{name} must be finite")
    return float(value)


def positive(value: float, name: str = "tolerance_mm") -> float:
    if finite(value, name) <= 0:
        raise GeometryError(f"{name} must be positive")
    return float(value)


def limit(value: int, cap: int, name: str) -> int:
    if type(value) is not int or not 1 <= value <= cap:
        raise LimitError(f"{name} must be an integer from 1 to {cap}")
    return value


def parameter(t: float) -> float:
    if not 0 <= finite(t, "parameter") <= 1:
        raise GeometryError("parameter outside [0, 1]")
    return float(t)
