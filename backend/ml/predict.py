from time import perf_counter
import pandas as pd
from . import model_registry as registry


def predict(key, rows, exposure=False):
    meta = registry.lookup(key)
    features = meta["features"]
    if exposure:
        if not meta.get("sourceHash"):
            raise ValueError("Activate a version 2 propagation model in AI Research Lab")
        if any(not set(features).issubset(row) for row in rows):
            raise ValueError("Missing propagation features")
        rows = [{k:row[k] for k in features} for row in rows]
    if any(set(row) != set(features) for row in rows):
        raise ValueError("Expected exactly these features: " + ", ".join(features))
    model = registry.load(meta["id"])
    start = perf_counter()
    p = model.predict_proba(pd.DataFrame(rows, columns=features))[:, 1]
    return dict(inferenceMs=(perf_counter()-start)*1000,modelId=meta["id"],name=meta["name"],version=meta["version"],horizonMin=10, probabilities=p.tolist(), datasetSource=meta["datasetSource"])
