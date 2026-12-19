import json
import subprocess
import numpy as np
import pandas as pd
from .schemas import DATA, FIELDS, ROOT


def simulate(seed, steps=0, research=False):
    rng = np.random.default_rng(seed)
    weather = dict(temperatureC=int(rng.integers(25, 42)), humidityPct=int(rng.integers(12, 51)),
                   windSpeedKmh=int(rng.integers(5, 55)), windFromDeg=int(rng.integers(360)),
                   fuelMoisture=round(rng.uniform(.09, .32), 3), missingMeasurements=False, lastUpdatedMin=0)
    result = subprocess.run(["node", str(ROOT / "backend/export.cjs")], text=True,
                            input=json.dumps(dict(seed=seed, weather=weather, steps=steps, research=research)),
                            capture_output=True, timeout=120)
    if result.returncode:
        raise ValueError(result.stderr[-1200:])
    return json.loads(result.stdout), weather


def generate(seed=42):
    state, w = simulate(seed)
    path = DATA / "synthetic" / str(seed)
    path.mkdir(parents=True, exist_ok=True)
    tables = {k: [] for k in FIELDS}
    sites = []
    for c in state["cells"]:
        kind = c["vegetationType"]
        land = kind if kind in ("rocky", "water") else ("ridge" if c["slopeDeg"] > 15 else "hillside")
        tables["terrain"].append([c["id"], c["row"], c["col"], c["elevationM"], c["slopeDeg"],
                                  c["aspectDeg"] % 360, land, c["accessibility"]])
        tables["vegetation"].append([c["id"], kind, c["vegetationDensity"], c["fuelLoad"],
                                     c["fuelMoisture"], int(c["remainingFuel"] > 0)])
        if c["fireState"] == "burning":
            sites.append([c["row"], c["col"], 0, c["fireIntensity"]])
    for a in state["agents"]:
        tables["resources"].append([a["id"], a["type"], a["position"]["row"], a["position"]["col"],
                                    a["speedCellsPerStep"], a["maxCapacity"], a["consumptionPerStep"],
                                    a["cooldownSteps"], a["suppressionRadiusCells"], int(a["available"])])
    for i, t in enumerate(pd.date_range("2026-01-01", periods=145, freq="10min", tz="UTC")):
        delta = np.sin(i * np.pi / 72)
        tables["weather"].append([t.isoformat(), i*10, w["temperatureC"]+3*delta,
                                  w["humidityPct"]-5*delta, w["windSpeedKmh"], w["windFromDeg"], 0])
    scenarios = {"Normal weather": {}, "Dry conditions": {"humidity_pct": 12, "fuel_moisture": .08},
                 "Strong wind": {"wind_speed_kmh": 60}, "Wind reversal": {"minute": 60, "rotate": 180},
                 "Multiple ignition points": {"count": 3}, "Resource failure": {"minute": 60, "fail": "AG-01"},
                 "Limited resources": {"availableCount": 2},
                 "Wind Shift challenge": {"minute": 60, "action": "startShift", "increase": 12}}
    for name, settings in scenarios.items():
        tables["ignition"].extend([[name, *s] for s in sites[:settings.get("count", 1)]])
    for name, rows in tables.items():
        pd.DataFrame(rows, columns=FIELDS[name]).to_csv(path / f"{name}.csv", index=False)
    (path / "scenarios.json").write_text(json.dumps(dict(synthetic=True, seed=seed, scenarios=scenarios), indent=2))
    return path
