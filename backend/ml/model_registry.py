import json
import re
from functools import lru_cache
from uuid import uuid4
import joblib
from ..data.schemas import ROOT

RUNS = ROOT / "models/runs"


def write(path, value):
    tmp = path.with_suffix("." + uuid4().hex)
    tmp.write_text(json.dumps(value, indent=2, allow_nan=False))
    tmp.replace(path)


def save(model, metadata):
    RUNS.mkdir(parents=True, exist_ok=True)
    key = metadata["id"]
    joblib.dump(model, RUNS / f"{key}.joblib")
    write(RUNS / f"{key}.json", metadata)


def registry():
    active = RUNS / "active"
    key = json.loads(active.read_text()) if active.exists() else None
    models = [json.loads(p.read_text()) for p in RUNS.glob("*.json")]
    for model in models:
        model["status"] = "active" if model["id"] == key else "trained"
    return dict(activeModelId=key, models=models,
                evaluations={m["id"]: m["testMetrics"] for m in models})


def lookup(key=None):
    if key is None and (RUNS/"active").exists():
        key = json.loads((RUNS/"active").read_text())
    if key and re.fullmatch("[a-f0-9]{32}",key):
        path = RUNS/f"{key}.json"
        if path.is_file():
            return json.loads(path.read_text())
    raise ValueError("Unknown model or no active model")


def activate(key):
    write(RUNS / "active", lookup(key)["id"])
    return registry()


def load(key):
    return cached(RUNS / (lookup(key)["id"] + ".joblib"))


@lru_cache(maxsize=3)
def cached(path):
    return joblib.load(path)
