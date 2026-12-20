"""Public inference-only demo. Supply only the team's own trusted model via Render."""
import base64
import io
import json
import os
from pathlib import Path

import joblib
from fastapi import FastAPI, HTTPException
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, FiniteFloat

from backend.ml import model_registry as registry
from backend.ml.predict import predict

ROOT = Path(__file__).resolve().parents[1]
KEY = "d901a3711c7f45f89729a06efea89a7e"
data = base64.b64decode(os.environ.pop("AGNI_MODEL_B64").strip(), validate=True)
if len(data) != 2985:
    raise RuntimeError("Expected the original 2985-byte AGNI-Fusion model")
# This is a server-owner supplied artifact. Never accept model uploads over HTTP.
model = joblib.load(io.BytesIO(data))
meta = json.loads((ROOT / "reports" / f"experiment-{KEY}.json").read_text())
if meta["id"] != KEY or meta["modelType"] != "agni_fusion":
    raise RuntimeError("Unexpected AGNI model metadata")
registry.RUNS.mkdir(parents=True, exist_ok=True)
registry.save(model, meta)
registry.activate(KEY)
predict(KEY, [dict.fromkeys(meta["features"], 0.25)], True)

app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)


class Prediction(BaseModel):
    modelId: str | None = None
    exposure: bool = False
    rows: list[dict[str, FiniteFloat]] = Field(min_length=1, max_length=4096)


@app.get("/api/health")
def health():
    return dict(status="ok", version="0.3.0", engine="fastapi-python",
                simulationAvailable=False, trainingAvailable=False, dataAvailable=False,
                initialIgnition="awaiting suitable data", activeModelId=KEY)


@app.get("/api/ml/models")
def models():
    return registry.registry()


@app.get("/api/ml/compare")
def compare():
    return list(models()["evaluations"].values())


@app.get("/api/ml/feature-importance")
def importance(modelId: str | None = None):
    if modelId not in (None, KEY):
        raise HTTPException(404, "Unknown model")
    return meta["testMetrics"]["featureImportance"]


@app.post("/api/ml/predict")
def prediction(body: Prediction):
    if body.modelId not in (None, KEY):
        raise HTTPException(404, "Unknown model")
    try:
        return predict(KEY, body.rows, body.exposure)
    except ValueError as exc:
        raise HTTPException(422, "Invalid prediction features") from exc


app.mount("/", StaticFiles(directory=ROOT / "frontend/dist", html=True))
