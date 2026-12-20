"""Read-only intake check for externally observed cell histories."""
import argparse
import csv
import hashlib
import io
import json
from datetime import datetime, timezone
from pathlib import Path

from .validation import BOUNDS

NUMERIC = "row column elevation_m slope_degrees vegetation_density temperature_c humidity_pct wind_speed_kmh wind_direction_deg fuel_moisture".split()
REQUIRED = NUMERIC + ["timestamp", "cell_id", "vegetation_type", "fire_state"]
LABEL = "initial_ignition"
STATES = {"unburned", "burning", "burned", "suppressed", "non_burnable"}


def observations(path: Path, source: str, mapping=None):
    """Return normalized rows and provenance. Mapping points from canonical to supplied fields."""
    if not source.strip():
        raise ValueError("Supply the dataset provider and release")
    if mapping is None:
        mapping = {}
    if not isinstance(mapping, dict) or set(mapping) - set(REQUIRED + [LABEL]):
        raise ValueError("Mapping must use canonical field names")
    names = {key: mapping.get(key, key) for key in REQUIRED + [LABEL]}
    if any(not isinstance(v, str) or not v.strip() for v in names.values()) or len(set(names.values())) != len(names):
        raise ValueError("Each field needs a distinct source column")
    raw = path.read_bytes()
    text = raw.decode("utf-8-sig")
    if path.suffix.lower() == ".csv":
        reader = csv.DictReader(io.StringIO(text), strict=True)
        headers = reader.fieldnames or []
        if len(headers) != len(set(headers)):
            raise ValueError("Duplicate CSV column")
        records = list(reader)
    elif path.suffix.lower() == ".json":
        records = json.loads(text)
    else:
        raise ValueError("Expected CSV or JSON")
    if not isinstance(records, list) or not records or not all(isinstance(r, dict) for r in records):
        raise ValueError("Expected at least one record in a CSV or JSON array")
    labelled = any(names[LABEL] in r for r in records)
    if LABEL in mapping and not labelled:
        raise ValueError("Missing mapped initial_ignition column")
    fields = REQUIRED + ([LABEL] if labelled else [])
    seen, coords, ids, rows = set(), {}, {}, []
    for i, r in enumerate(records, 1):
        def fail(reason):
            raise ValueError(f"Record {i} - {reason}")

        if None in r:
            fail("unexpected extra CSV values")
        item = {}
        for key in fields:
            v = r.get(names[key])
            if not isinstance(v, (str, int, float)) or isinstance(v, bool) or not str(v).strip():
                fail(f"missing or invalid {names[key]}")
            item[key] = str(v).strip()
        for key in NUMERIC:
            try:
                v = float(item[key])
            except ValueError:
                fail(f"expected number in {key}")
            lo, hi = BOUNDS[key]
            if not lo <= v <= hi or (key in ("wind_direction_deg", "slope_degrees") and v == hi):
                fail(f"{key} out of range")
            if key in ("row", "column") and not v.is_integer():
                fail(f"{key} must be an integer")
            item[key] = int(v) if key in ("row", "column") else v
        try:
            dt = datetime.fromisoformat(item["timestamp"])
        except ValueError:
            fail("timestamp must be ISO 8601")
        if dt.tzinfo is None:
            fail("include a timestamp timezone")
        item["timestamp"] = dt.astimezone(timezone.utc).isoformat()
        cell = item["cell_id"]
        xy = (item["row"], item["column"])
        if coords.setdefault(cell, xy) != xy or ids.setdefault(xy, cell) != cell:
            fail("inconsistent cell identifier and coordinates")
        pair = (cell, item["timestamp"])
        if pair in seen:
            fail("duplicate cell and time")
        seen.add(pair)
        if item["fire_state"] not in STATES:
            fail("unknown fire_state")
        if labelled:
            if item[LABEL] not in ("0", "1") or (item[LABEL] == "1" and item["fire_state"] != "unburned"):
                fail("initial_ignition must be 0 or 1 with positives on unburned cells")
            item[LABEL] = int(item[LABEL])
        rows.append(item)
    return rows, dict(source=source, file=path.name, sha256=hashlib.sha256(raw).hexdigest(),
                      mapping={k: names[k] for k in fields}, records=len(rows), cells=len(ids),
                      labelled=labelled, positives=sum(r[LABEL] for r in rows) if labelled else None)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("file", type=Path)
    parser.add_argument("--source", required=True)
    parser.add_argument("--mapping", type=Path)
    args = parser.parse_args()
    try:
        mapping = json.loads(args.mapping.read_text(encoding="utf-8-sig")) if args.mapping else {}
        _, report = observations(args.file, args.source, mapping)
        print(json.dumps(report, indent=2))
    except (ValueError, csv.Error, OSError, OverflowError) as exc:
        parser.error(str(exc))
