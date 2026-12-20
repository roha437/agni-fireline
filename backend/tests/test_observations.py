import csv
import json
import pytest
from backend.data.observations import observations

ROW = dict(row=1, column=2, cell_id="A", elevation_m=200, slope_degrees=5,
           vegetation_type="grass", vegetation_density=.5, temperature_c=21,
           humidity_pct=23, wind_speed_kmh=12, bearing=340, fuel_moisture=.25,
           timestamp="2024-02-05T13:00:00+05:30", fire_state="unburned")
MAP = {"wind_direction_deg": "bearing"}


def test_csv_without_labels(tmp_path):
    p = tmp_path / "test.csv"
    with p.open("w", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=ROW)
        writer.writeheader()
        writer.writerow(ROW)
    rows, report = observations(p, "fixture", MAP)
    assert rows[0]["wind_direction_deg"] == 340
    assert not report["labelled"] and report["positives"] is None
    assert "initial_ignition" not in rows[0]


def test_json_labels_and_errors(tmp_path):
    p = tmp_path / "test.json"
    row = dict(ROW, initial_ignition=1)
    p.write_text(json.dumps([row]))
    rows, info = observations(p, "fixture", MAP)
    assert info["positives"] == 1 and rows[0]["timestamp"].endswith("07:30:00+00:00")
    for change in [{}, {"humidity_pct": 200}, {"initial_ignition": None}, {"fire_state": "burned"},
                   {"bearing": 360}, {"row": 1.5}, {"timestamp": "bad"}]:
        p.write_text(json.dumps([row, dict(row, **change)]))
        with pytest.raises(ValueError, match="Record 2"):
            observations(p, "fixture", MAP)
