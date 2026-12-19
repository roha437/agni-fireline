import pandas as pd
import pytest
from backend.data.synthetic_generator import generate
from backend.data.preprocessing import process


def test_quality_and_units(tmp_path):
    folder = generate()
    p = folder/"weather.csv"
    w = pd.read_csv(p)
    w["temperature_f"] = 68
    w["wind_speed_ms"] = 10
    w = w.drop(columns=["temperature_c","wind_speed_kmh"])
    w.loc[1,"humidity_pct"] = None
    pd.concat([w,w.iloc[:1]]).to_csv(p,index=False)
    t = pd.read_csv(folder/"terrain.csv")
    t.loc[3,"elevation_m"] = None
    t.to_csv(folder/"terrain.csv",index=False)
    raw = p.read_bytes()
    r = process("synthetic-42",True)
    assert r["before"]["duplicatePct"] == pytest.approx(100/8354)
    assert r["before"]["tables"]["terrain"]["missing"]==1
    assert r["completenessPct"]==100 and not r["issues"]
    out = pd.read_csv(tmp_path/"synthetic/42/processed/weather.csv")
    assert len(out)==145 and out.temperature_c.eq(20).all() and out.wind_speed_kmh.eq(36).all()
    assert p.read_bytes()==raw


def test_invalid_official(tmp_path):
    folder = tmp_path/"raw/sample"
    folder.parent.mkdir()
    generate().rename(folder)
    p = folder/"terrain.csv"
    t = pd.read_csv(p)
    t.loc[0,"row"] = 64
    t.to_csv(p,index=False)
    assert process("raw-sample")["tables"]["terrain"]["invalid"]=={"row":1}

def test_json_input(tmp_path):
    from backend.data.dataset_loader import load
    folder = tmp_path/"raw/json1"
    folder.mkdir(parents=True)
    for name,df in load(generate()).items():
        df.to_json(folder/f"{name}.json",orient="records")
    assert process("raw-json1",True)["issues"] == []
