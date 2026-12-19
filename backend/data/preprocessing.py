import json
import pandas as pd
from scipy.interpolate import griddata
from .dataset_loader import load
from .schemas import DATA, FIELDS
from .validation import inspect, BOUNDS, FLAGS

UNITS = {"temperature_f": ("temperature_c",lambda x:(x-32)*5/9),
         "wind_speed_ms": ("wind_speed_kmh",lambda x:x*3.6),
         "elevation_ft": ("elevation_m",lambda x:x*.3048),
         "fuel_moisture_pct": ("fuel_moisture",lambda x:x/100)}


def clean(raw):
    tables = {}
    for name, frame in raw.items():
        df = frame.copy().replace(r"^\s*$",None,regex=True)
        for old,(new,convert) in UNITS.items():
            if old in df and new in FIELDS[name]:
                if new in df:
                    raise ValueError(f"Ambiguous units for {new}")
                df[new] = convert(pd.to_numeric(df.pop(old)))
        for col in set(df) & BOUNDS.keys():
            if col in FLAGS:
                df[col] = df[col].astype("str").str.lower().replace({"true":"1","false":"0"})
            df[col] = pd.to_numeric(df[col])
        tables[name] = df.drop_duplicates().copy()
    w = tables["weather"]
    if "simulation_minute" in w:
        tables["weather"] = w = w.sort_values("simulation_minute")
        for col in ("temperature_c","humidity_pct","wind_speed_kmh"):
            if col in w:
                w[col] = w[col].interpolate(limit_area="inside")
    t = tables["terrain"]
    if {"cell_id","row","column"} <= set(t) and t.cell_id.is_unique and not t[["row","column"]].isna().any().any():
        for name,cols in [("terrain",["elevation_m"]),("vegetation",["fuel_moisture","vegetation_density"])]:
            df = tables[name]
            if "cell_id" not in df or not df.cell_id.isin(t.cell_id).all():
                continue
            xy = t.set_index("cell_id").loc[df.cell_id,["row","column"]].to_numpy()
            for col in set(cols) & set(df):
                gaps = df[col].isna().to_numpy()
                if gaps.any() and not gaps.all():
                    df.loc[gaps,col] = griddata(xy[~gaps],df.loc[~gaps,col],xy[gaps],method="nearest")
    return tables


def process(dataset_id, persist=False):
    kind, _, key = dataset_id.partition("-")
    if kind not in ("raw","synthetic") or not key.isascii() or not key.isalnum():
        raise ValueError("Use raw-NAME or synthetic-SEED")
    folder = DATA / kind / key
    if not folder.resolve().is_relative_to(DATA.resolve()):
        raise ValueError("Invalid dataset location")
    raw = load(folder)
    before = inspect(raw)
    try:
        tables = clean(raw)
        after = inspect(tables)
    except (ValueError,TypeError) as error:
        after = dict(before, issues=before["issues"]+[str(error)])
    report = dict(datasetId=dataset_id, **after, before=before, after=after)
    if persist:
        path = folder / "processed" if kind == "synthetic" else DATA / "processed" / dataset_id
        path.mkdir(parents=True,exist_ok=True)
        if not after["issues"]:
            tables["cells"] = tables["terrain"].merge(tables["vegetation"],on="cell_id",validate="1:1")
            for name,df in tables.items():
                df.to_csv(path / f"{name}.csv",index=False)
        (path / "quality.json").write_text(json.dumps(report,indent=2))
    return report
