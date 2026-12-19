import pandas as pd
from . import model_registry as registry


def predict(key, rows):
    meta = registry.lookup(key)
    features = meta["features"]
    if any(set(row) != set(features) for row in rows):
        raise ValueError("Expected exactly these features: " + ", ".join(features))
    model = registry.load(meta["id"])
    p = model.predict_proba(pd.DataFrame(rows, columns=features))[:, 1]
    return dict(modelId=meta["id"], probabilities=p.tolist(), datasetSource=meta["datasetSource"])
