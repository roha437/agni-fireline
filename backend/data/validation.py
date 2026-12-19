import pandas as pd
from .schemas import FIELDS

COORDS = "row column initial_row initial_column ignition_row ignition_column".split()
FLAGS = ["availability","burnable"]
BOUNDS = {**dict.fromkeys(COORDS,(0,63)),
          **dict.fromkeys(FLAGS+"accessibility vegetation_density fuel_moisture initial_intensity".split(),(0,1)),
          "fuel_load":(0,100), "elevation_m":(-500,9000), "humidity_pct":(0,100),
          "temperature_c":(-80,65), "wind_speed_kmh":(0,400), "rainfall_mm":(0,1000),
          "aspect_degrees":(0,360), "wind_direction_deg":(0,360), "slope_degrees":(0,90),
          **dict.fromkeys("simulation_minute ignition_time movement_speed maximum_capacity consumption_rate cooldown_steps suppression_radius".split(),(0,1e9))}


def inspect(tables):
    issues, stats = [], {}
    total = missing = duplicates = rows = mapped = required = 0
    for name, cols in FIELDS.items():
        df = tables[name]
        absent = set(cols)-set(df)
        if absent or df.empty:
            issues.append(f"{name}: empty or missing {sorted(absent)}")
        mapped += len(cols)-len(absent)
        required += len(cols)
        size = len(df)*len(cols)
        gaps = int(df.reindex(columns=cols).isna().sum().sum())
        dup = int(df.duplicated().sum())
        total += size
        missing += gaps
        duplicates += dup
        rows += len(df)
        invalid = {}
        for col in set(df) & BOUNDS.keys():
            lo,hi = BOUNDS[col]
            v = pd.to_numeric(df[col],errors="coerce")
            ok = v.between(lo,hi)
            if col in ("aspect_degrees","slope_degrees","wind_direction_deg"):
                ok &= v < hi
            if col in COORDS + FLAGS + ["cooldown_steps","simulation_minute","ignition_time"]:
                ok &= v.mod(1).eq(0)
            count = int((~ok & df[col].notna()).sum())
            if count:
                invalid[col] = count
        if gaps or dup or invalid:
            issues.append(f"{name}: {gaps} missing, {dup} duplicates, invalid {invalid}")
        stats[name] = dict(rows=len(df), missing=gaps, duplicates=dup, invalid=invalid)
    for name,key in [("terrain","cell_id"),("vegetation","cell_id"),("resources","agent_id"),("weather","simulation_minute")]:
        if key in tables[name] and not tables[name][key].is_unique:
            issues.append(f"{name}: repeated {key}")
    t,v,w = (tables[k] for k in ("terrain","vegetation","weather"))
    if len(t)!=4096 or ({"row","column"} <= set(t) and t.duplicated(["row","column"]).any()):
        issues.append("Expected 4096 unique coordinates")
    if "cell_id" in t and "cell_id" in v and set(t.cell_id)!=set(v.cell_id):
        issues.append("Spatial identifiers disagree")
    if {"timestamp","simulation_minute"} <= set(w):
        times = pd.to_datetime(w.timestamp,utc=True,errors="coerce")
        minutes = pd.to_numeric(w.simulation_minute, errors="coerce")
        if times.isna().any() or not minutes.diff().iloc[1:].eq(10).all() or not times.diff().iloc[1:].eq(pd.Timedelta(minutes=10)).all():
            issues.append("Invalid timestamps or weather cadence")
    return dict(completenessPct=100*(total-missing)/max(total,1), duplicatePct=100*duplicates/max(rows,1),
                schemaMappedPct=100*mapped/required, issues=issues, tables=stats)
