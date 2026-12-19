import pandas as pd
from .schemas import FIELDS


def load(folder):
    tables = {}
    for name in FIELDS:
        files = [folder / f"{name}.{ext}" for ext in ("csv","json")]
        found = [p for p in files if p.is_file() and not p.is_symlink()]
        if len(found) != 1:
            raise ValueError(f"Expected one CSV or JSON file for {name}")
        path = found[0]
        tables[name] = (pd.read_csv(path, dtype=str) if path.suffix == ".csv" else
                        pd.read_json(path, orient="records", convert_dates=False, dtype=False))
    return tables
