"""Classic Tajima DST. Design axes are +X right and +Y up throughout."""

import re
from dataclasses import dataclass
from decimal import ROUND_HALF_UP, Context, Decimal, localcontext
from math import hypot

from app.domain.plan import ColorChange, End, Jump, Stitch, Stop, Trim
from app.domain.threads import EmbroideryThread
from app.engines.plan_review import PlanSnapshot, check_plan
from app.geometry import _geos as geo

END = bytes.fromhex("00 00 f3")
CHANGE = bytes.fromhex("00 00 c3")
MARKER = ((2, 2), (-4, -4), (2, 2))
MAX_RECORDS = 500_000
Pair = tuple[int, int]


@dataclass(frozen=True, slots=True)
class Report:
    label: str
    commands: int
    stitches: int
    logical_jumps: int
    trims: int
    changes: int
    emitted_jumps: int
    records: int
    file_bytes: int
    start_mm: tuple[float, float]
    placement_offset_mm: tuple[float, float]
    final_units: Pair
    size_mm: tuple[float, float]
    max_error_mm: tuple[float, float]
    max_displacement_mm: float
    thread_ids: tuple[str, ...]
    warnings: tuple[str, ...]
    hoop_checked: bool


@dataclass(frozen=True, slots=True)
class Export:
    data: bytes
    report: Report
    # Zero-based half-open record range for each original command, including END.
    ranges: tuple[Pair, ...]
    sheet: str


def _axis(value: int, positions: tuple[int, ...]) -> int:
    bits = 0
    for bit in positions:
        value, digit = divmod(value + 1, 3)
        if digit != 1:
            bits |= 1 << (bit if digit == 2 else bit ^ 1)
    return bits


_X = {n: _axis(n, (0, 8, 2, 10, 18)) for n in range(-121, 122)}
_Y = {n: _axis(n, (7, 15, 5, 13, 21)) for n in range(-121, 122)}
_DX = {v: k for k, v in _X.items()}
_DY = {v: k for k, v in _Y.items()}


def record(dx: int, dy: int, *, jump: bool = False) -> bytes:
    if abs(dx) > 121 or abs(dy) > 121:
        raise ValueError("DST axis exceeds 121 units.")
    return (_X[dx] | _Y[dy] | (0x830000 if jump else 0x030000)).to_bytes(3, "little")


def _header(label: str, count: int, changes: int, bounds: list[int], final: Pair) -> bytes:
    if count > 9_999_999 or changes > 999 or max(*bounds, abs(final[0]), abs(final[1])) > 99999:
        raise ValueError("DST header overflow. Reduce the design span or change count.")
    fields = [f"LA:{label:<16}", f"ST:{count:7}", f"CO:{changes:3}"]
    fields.extend(
        f"{field}:{v:5}" for field, v in zip(("+X", "-X", "+Y", "-Y"), bounds, strict=True)
    )
    fields.extend(
        f"{field}:{'+' if v >= 0 else '-'}{abs(v):5}"
        for field, v in zip(("AX", "AY", "MX", "MY"), (*final, 0, 0), strict=True)
    )
    fields.append("PD:******")
    return ("\r".join(fields) + "\r\x1a").encode("ascii").ljust(512, b" ")


def validate(data: bytes) -> None:
    """Check the exact output profile before releasing bytes to the save dialog."""
    if (
        len(data) < 518
        or (len(data) - 512) % 3
        or not data.endswith(END)
        or len(data) > 512 + 3 * MAX_RECORDS
        or not re.fullmatch(rb"[ -~]{16}", data[3:19])
    ):
        raise ValueError("Invalid DST length, label or terminal END.")
    label = data[3:19].decode().rstrip()
    x = y = changes = sewn = 0
    bounds = [0] * 4
    for offset in range(512, len(data) - 3, 3):
        raw = data[offset : offset + 3]
        if raw == CHANGE:
            changes += 1
            continue
        word = int.from_bytes(raw, "little")
        dx = _DX.get(word & 0x0C0F0F)
        dy = _DY.get(word & 0x30F0F0)
        if raw[2] & 0xC3 not in (3, 131) or dx is None or dy is None or (dx == dy == 0):
            raise ValueError("Malformed movement or control record.")
        sewn += int(not raw[2] & 128)
        x += dx
        y += dy
        bounds = [max(bounds[0], x), max(bounds[1], -x), max(bounds[2], y), max(bounds[3], -y)]
    if (
        not label
        or not sewn
        or data[:512] != _header(label, (len(data) - 515) // 3, changes, bounds, (x, y))
    ):
        raise ValueError("DST header and payload disagree.")


def _units(value: float, origin: Decimal) -> int:
    return int(((Decimal(str(value)) - origin) * 10).to_integral_value(rounding=ROUND_HALF_UP))


def _sheet(name: str, threads: list[EmbroideryThread]) -> str:
    lines = [name, "Classic DST · Load threads in this order"]
    budget = 1_000_000 - len(name)
    for i, t in enumerate(threads, 1):
        fields = [
            t.id,
            t.name,
            t.color.hex,
            t.manufacturer,
            t.catalog_number,
            t.material,
            t.weight,
        ]
        budget -= sum(len(v) for v in fields if v)
        if budget < 0:
            raise ValueError("Thread sheet is too large. Shorten names and catalog details.")
        lines.append(f"{i}. " + " | ".join(v for v in fields if v))
    return "\r\n".join(" ".join(line.splitlines()) for line in lines) + "\r\n"


@geo.guarded
def encode(snapshot: PlanSnapshot, *, reject_trims: bool = False) -> Export:
    # Shortest binary64 spellings span decimal places +308 through -324.
    # Preserve the exact difference until grid rounding, even near half steps.
    with localcontext(Context(prec=650)):
        return _encode(snapshot, reject_trims=reject_trims)


def _encode(snapshot: PlanSnapshot, *, reject_trims: bool) -> Export:
    view = PlanSnapshot.model_validate(snapshot)
    check_plan(view)
    plan = view.plan
    origin = plan.initial_position
    ox, oy = Decimal(str(origin.x)), Decimal(str(origin.y))
    palette = {t.id: t for t in view.palette.threads}
    order = [palette[plan.initial_thread_id]]
    name = view.project_name or view.name
    label = re.sub(r"[^ -~]", " ", name).strip()[:16].rstrip() or "STITCH OS"
    warnings = [
        "Classic DST omits thread colors. Load the listed threads in order.",
        "Verify machine stitch limits, starting position and clearances before sewing.",
    ]
    if label != name:
        warnings.append(
            "Header label shortened or converted to ASCII. The sheet keeps the name."
        )
    if not view.provenance:
        warnings.append(
            "Source ranges and settings unavailable. Ties and protected gaps cannot be audited."
        )
    boundary = view.hoop.usable_boundary if view.hoop else None
    if boundary:
        region = geo.polygon(boundary, 0.001)
        geo.sh.prepare(region)
        warnings.append(
            "Usable hoop checked at the original placement with 0.001 mm curve flattening."
        )
    else:
        warnings.append("Hoop fit unverified. No usable boundary was supplied.")

    body = bytearray()
    ranges: list[Pair] = []
    x = y = sewn = jumps = trims = emitted = run = longest = 0
    err_x = err_y = max_distance = 0.0
    bounds = [0] * 4
    collapsed = []
    for i, c in enumerate(plan.commands, 1):
        start = len(body) // 3
        if isinstance(c, Stop):
            raise ValueError(
                f"Command {i} STOP is ambiguous in DST. Supply a plan without STOP."
            )
        if isinstance(c, (Stitch, Jump, Trim)):
            if isinstance(c, Trim):
                if reject_trims:
                    raise ValueError(
                        f"Command {i} TRIM blocked by strict mode. Check machine settings."
                    )
                trims += 1
                run = 0
                steps = 3
            else:
                tx, ty = _units(c.target.x, ox), _units(c.target.y, oy)
                ex = abs(float(Decimal(str(c.target.x)) - ox - Decimal(tx) / 10))
                ey = abs(float(Decimal(str(c.target.y)) - oy - Decimal(ty) / 10))
                err_x, err_y = max(err_x, ex), max(err_y, ey)
                max_distance = max(max_distance, hypot(ex, ey))
                dx, dy = tx - x, ty - y
                steps = (max(abs(dx), abs(dy)) + 120) // 121
                if isinstance(c, Stitch):
                    if not steps:
                        raise ValueError(
                            f"Command {i} STITCH collapses at 0.1 mm. Increase spacing."
                        )
                    if steps > 1:
                        raise ValueError(
                            f"Command {i} STITCH exceeds 121 units per axis. Shorten it."
                        )
                    sewn += 1
                    run = 0
                else:
                    jumps += 1
                    if not steps:
                        collapsed.append(i)
                    run += steps
                    longest = max(longest, run)
            if start + steps >= MAX_RECORDS:
                raise ValueError(f"Command {i} exceeds the expanded DST record budget.")
            ax, ay = x, y
            for j in range(1, steps + 1):
                if isinstance(c, Trim):
                    mx, my = MARKER[j - 1]
                    nx, ny = x + mx, y + my
                else:
                    # Round integer interpolation points, never accumulate rounded steps.
                    nx = ax + (dx * j + steps // 2) // steps
                    ny = ay + (dy * j + steps // 2) // steps
                if max(abs(nx), abs(ny)) > 99999:
                    raise ValueError(f"Command {i} exceeds the five-digit header extent.")
                if boundary and not region.covers(
                    geo.sh.LineString(
                        [
                            (origin.x + x / 10, origin.y + y / 10),
                            (origin.x + nx / 10, origin.y + ny / 10),
                        ]
                    )
                ):
                    raise ValueError(
                        f"Command {i} {c.kind} exceeds the usable hoop. Check placement."
                    )
                travel = not isinstance(c, Stitch)
                body.extend(record(nx - x, ny - y, jump=travel))
                emitted += travel
                x, y = nx, ny
                bounds = [
                    max(bounds[0], x),
                    max(bounds[1], -x),
                    max(bounds[2], y),
                    max(bounds[3], -y),
                ]
        elif isinstance(c, ColorChange):
            if len(order) >= 1000:
                raise ValueError(f"Command {i} exceeds 999 DST thread changes.")
            order.append(palette[c.thread_id])
            run = 0
            body.extend(CHANGE)
        elif isinstance(c, End):
            body.extend(END)
        if len(body) > MAX_RECORDS * 3:
            raise ValueError("Expanded DST record budget exceeded.")
        ranges.append((start, len(body) // 3))

    if trims:
        warnings.append(
            "Match the three-jump TRIM to the machine setting. A cut is not guaranteed."
        )
    if longest >= 3:
        warnings.append(
            f"Up to {longest} consecutive ordinary jumps may trigger an unintended cut."
        )
    if collapsed:
        warnings.append(
            f"Omitted {len(collapsed)} collapsed jumps. First at command {collapsed[0]}."
        )
    if max_distance:
        warnings.append("Targets rounded to 0.1 mm. Inspect short stitches and gap clearances.")
    count = len(body) // 3
    data = _header(label, count - 1, len(order) - 1, bounds, (x, y)) + bytes(body)
    validate(data)
    report = Report(
        label=label,
        commands=len(ranges),
        stitches=sewn,
        logical_jumps=jumps,
        trims=trims,
        changes=len(order) - 1,
        emitted_jumps=emitted,
        records=count,
        file_bytes=len(data),
        start_mm=(origin.x, origin.y),
        placement_offset_mm=(-origin.x, -origin.y),
        final_units=(x, y),
        size_mm=((bounds[0] + bounds[1]) / 10, (bounds[2] + bounds[3]) / 10),
        max_error_mm=(err_x, err_y),
        max_displacement_mm=max_distance,
        thread_ids=tuple(t.id for t in order),
        warnings=tuple(warnings),
        hoop_checked=bool(boundary),
    )
    return Export(data, report, tuple(ranges), _sheet(name, order))
