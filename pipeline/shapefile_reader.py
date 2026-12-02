"""
Pure-Python ESRI Shapefile (.shp) + dBASE (.dbf) reader.

Why this exists instead of geopandas/fiona: this machine enforces a Windows
Application Control policy that blocks the compiled extension modules shipped
in the pandas / pyproj wheels (`ImportError: DLL load failed ... blocked by an
Application Control policy`). That is a system security policy and is not ours
to bypass, so the ingest is implemented against the published file-format
specifications using only the standard library.

Supported subset -- exactly what the Aarnya exports contain:
  * .shp shape type 5 (Polygon), single and multi part, with holes
  * .dbf version 3, field types N (numeric), F (float), C (character),
    L (logical), D (date-as-text)

Specs:
  ESRI Shapefile Technical Description, July 1998 (shapefile.pdf)
  dBASE III+ / dBASE IV table file format

The .shx index is not required: records are walked sequentially from the .shp
record headers, which is why the missing .shx alongside the source export is
harmless here.
"""

from __future__ import annotations

import struct
from dataclasses import dataclass
from pathlib import Path
from typing import Any

SHP_FILE_CODE = 9994
SHP_HEADER_LEN = 100

# Shape type codes from the ESRI spec.
SHP_NULL = 0
SHP_POINT = 1
SHP_POLYLINE = 3
SHP_POLYGON = 5

#: dBASE marks a deleted record with '*' in the first byte of the row.
DBF_DELETED = 0x2A
DBF_HEADER_TERMINATOR = 0x0D


class ShapefileError(RuntimeError):
    """Raised when a source file does not match the format specification."""


@dataclass(frozen=True)
class Polygon:
    """
    One polygon record.

    ``rings`` holds every ring as a list of ``(x, y)`` tuples in the file's own
    coordinate system. Per the ESRI spec, clockwise rings are outer rings and
    counter-clockwise rings are holes; ``outer_rings`` and ``holes`` split them
    on signed area so callers do not have to repeat the winding test.
    """

    record_number: int
    rings: list[list[tuple[float, float]]]
    bbox: tuple[float, float, float, float]

    @staticmethod
    def _signed_area(ring: list[tuple[float, float]]) -> float:
        """Shoelace area. Negative for clockwise rings in a Y-up system."""
        total = 0.0
        for i in range(len(ring) - 1):
            x1, y1 = ring[i]
            x2, y2 = ring[i + 1]
            total += x1 * y2 - x2 * y1
        return total / 2.0

    @property
    def outer_rings(self) -> list[list[tuple[float, float]]]:
        return [r for r in self.rings if self._signed_area(r) <= 0]

    @property
    def holes(self) -> list[list[tuple[float, float]]]:
        return [r for r in self.rings if self._signed_area(r) > 0]

    def centroid(self) -> tuple[float, float]:
        """
        Area-weighted centroid of the outer rings, with holes subtracted.

        Falls back to the mean vertex position for a degenerate (zero-area)
        polygon so this never raises on a malformed record.
        """
        cx = cy = area_sum = 0.0
        for ring in self.rings:
            a = self._signed_area(ring)
            if a == 0.0:
                continue
            rx = ry = 0.0
            for i in range(len(ring) - 1):
                x1, y1 = ring[i]
                x2, y2 = ring[i + 1]
                cross = x1 * y2 - x2 * y1
                rx += (x1 + x2) * cross
                ry += (y1 + y2) * cross
            rx /= 6.0 * a
            ry /= 6.0 * a
            # Outer rings have negative signed area here, holes positive;
            # weighting by -a makes outers add and holes subtract.
            weight = -a
            cx += rx * weight
            cy += ry * weight
            area_sum += weight
        if area_sum == 0.0:
            pts = [p for ring in self.rings for p in ring]
            if not pts:
                raise ShapefileError(
                    f"record {self.record_number} has no geometry"
                )
            return (
                sum(p[0] for p in pts) / len(pts),
                sum(p[1] for p in pts) / len(pts),
            )
        return (cx / area_sum, cy / area_sum)


def read_polygons(path: str | Path) -> list[Polygon]:
    """
    Read every Polygon record from ``path``.

    Null shapes are skipped but still consume a record number, so the returned
    list may be shorter than the record count. Any non-polygon, non-null shape
    type raises, because silently reinterpreting geometry would be worse than
    failing the ingest.
    """
    path = Path(path)
    raw = path.read_bytes()
    if len(raw) < SHP_HEADER_LEN:
        raise ShapefileError(f"{path.name}: shorter than a shapefile header")

    (file_code,) = struct.unpack(">i", raw[0:4])
    if file_code != SHP_FILE_CODE:
        raise ShapefileError(
            f"{path.name}: file code {file_code}, expected {SHP_FILE_CODE} "
            "-- this is not a .shp file"
        )

    (length_words,) = struct.unpack(">i", raw[24:28])
    declared = length_words * 2
    if declared != len(raw):
        # Truncation would silently drop cells, so refuse rather than guess.
        raise ShapefileError(
            f"{path.name}: header declares {declared} bytes but the file is "
            f"{len(raw)} bytes -- the file is truncated or corrupt"
        )

    (header_type,) = struct.unpack("<i", raw[32:36])
    if header_type != SHP_POLYGON:
        raise ShapefileError(
            f"{path.name}: shape type {header_type}, expected "
            f"{SHP_POLYGON} (Polygon)"
        )

    polygons: list[Polygon] = []
    offset = SHP_HEADER_LEN
    while offset < len(raw):
        if offset + 8 > len(raw):
            raise ShapefileError(
                f"{path.name}: truncated record header at byte {offset}"
            )
        record_number, content_words = struct.unpack(">ii", raw[offset : offset + 8])
        content_len = content_words * 2
        body = raw[offset + 8 : offset + 8 + content_len]
        if len(body) != content_len:
            raise ShapefileError(
                f"{path.name}: record {record_number} is truncated"
            )

        (shape_type,) = struct.unpack("<i", body[0:4])
        if shape_type == SHP_NULL:
            offset += 8 + content_len
            continue
        if shape_type != SHP_POLYGON:
            raise ShapefileError(
                f"{path.name}: record {record_number} has shape type "
                f"{shape_type}, expected {SHP_POLYGON}"
            )

        bbox = struct.unpack("<4d", body[4:36])
        num_parts, num_points = struct.unpack("<ii", body[36:44])
        if num_parts < 1 or num_points < 1:
            raise ShapefileError(
                f"{path.name}: record {record_number} declares "
                f"{num_parts} parts / {num_points} points"
            )

        parts_end = 44 + num_parts * 4
        part_starts = list(struct.unpack(f"<{num_parts}i", body[44:parts_end]))
        points_end = parts_end + num_points * 16
        flat = struct.unpack(f"<{num_points * 2}d", body[parts_end:points_end])

        rings: list[list[tuple[float, float]]] = []
        bounds = part_starts + [num_points]
        for i in range(num_parts):
            start, end = bounds[i], bounds[i + 1]
            ring = [(flat[j * 2], flat[j * 2 + 1]) for j in range(start, end)]
            # Close the ring if the exporter left it open.
            if len(ring) >= 3 and ring[0] != ring[-1]:
                ring.append(ring[0])
            if len(ring) >= 4:
                rings.append(ring)

        if rings:
            polygons.append(
                Polygon(record_number=record_number, rings=rings, bbox=bbox)
            )
        offset += 8 + content_len

    return polygons


@dataclass(frozen=True)
class DbfField:
    name: str
    type: str
    length: int
    decimals: int


def read_dbf(path: str | Path) -> tuple[list[DbfField], list[dict[str, Any]]]:
    """
    Read a .dbf table.

    Returns the field definitions and one dict per live (non-deleted) record.
    Blank numeric cells become ``None`` -- the Aarnya grid has four cells with no
    NDVI measurement and the brief is explicit that those stay null and are
    never coerced to 0.
    """
    path = Path(path)
    raw = path.read_bytes()
    if len(raw) < 32:
        raise ShapefileError(f"{path.name}: shorter than a dBASE header")

    num_records, header_len, record_len = struct.unpack("<ihh", raw[4:12])
    if header_len <= 32 or record_len <= 0:
        raise ShapefileError(
            f"{path.name}: implausible header (header_len={header_len}, "
            f"record_len={record_len})"
        )

    fields: list[DbfField] = []
    pos = 32
    while pos < len(raw) and raw[pos] != DBF_HEADER_TERMINATOR:
        if pos + 32 > len(raw):
            raise ShapefileError(f"{path.name}: truncated field descriptor")
        name = raw[pos : pos + 11].split(b"\x00")[0].decode("ascii", "replace").strip()
        fields.append(
            DbfField(
                name=name,
                type=chr(raw[pos + 11]),
                length=raw[pos + 16],
                decimals=raw[pos + 17],
            )
        )
        pos += 32

    if not fields:
        raise ShapefileError(f"{path.name}: no field descriptors found")

    expected = sum(f.length for f in fields) + 1  # +1 for the deletion flag
    if expected != record_len:
        raise ShapefileError(
            f"{path.name}: field widths sum to {expected} but the header "
            f"declares a {record_len}-byte record"
        )

    rows: list[dict[str, Any]] = []
    for i in range(num_records):
        start = header_len + i * record_len
        record = raw[start : start + record_len]
        if len(record) != record_len:
            raise ShapefileError(
                f"{path.name}: record {i + 1} of {num_records} is truncated"
            )
        if record[0] == DBF_DELETED:
            continue
        row: dict[str, Any] = {}
        cursor = 1
        for field in fields:
            cell = record[cursor : cursor + field.length]
            cursor += field.length
            row[field.name] = _decode_cell(cell, field)
        rows.append(row)

    return fields, rows


def _decode_cell(cell: bytes, field: DbfField) -> Any:
    text = cell.decode("latin-1").strip()
    if field.type in ("N", "F"):
        if text in ("", ".", "-", "*"):
            return None
        try:
            value = float(text)
        except ValueError:
            return None
        # NaN is how some GIS exporters spell "no data"; normalise it to None
        # so downstream code has exactly one missing-value representation.
        if value != value:
            return None
        if field.decimals == 0 and value.is_integer():
            return int(value)
        return value
    if field.type == "L":
        return {"Y": True, "T": True, "N": False, "F": False}.get(text.upper())
    return text or None
