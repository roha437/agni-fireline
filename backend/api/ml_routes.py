from concurrent.futures import ThreadPoolExecutor, CancelledError
from datetime import datetime, timezone
from threading import Lock
from time import monotonic
from uuid import uuid4

from fastapi import APIRouter, HTTPException
from pydantic import Field, FiniteFloat
from ..ml import model_registry as registry
from ..ml.predict import predict
from ..ml.train import Config, Settings, train

router = APIRouter(prefix="/api/ml")
worker = ThreadPoolExecutor(max_workers=1)
jobs = {}
lock = Lock()


class Model(Settings):
    modelId: str = Field(min_length=1)


class Prediction(Settings):
    modelId: str | None = None
    exposure: bool = False
    rows: list[dict[str,FiniteFloat]] = Field(min_length=1,max_length=4096)


def snapshot(job):
    return dict(job["public"], logs=job["public"]["logs"].copy(),
                elapsedSec=(job.get("end") or monotonic())-job["start"])


def run(job,cfg):
    info = job["public"]

    def update(done,total,message,training=None,validation=None):
        with lock:
            if info["status"] == "cancelled":
                raise CancelledError()
            info.update(status="running", progressPct=100*done/total)
            info["logs"].append(message)
            if training is not None:
                info.update(trainingSamples=training,validationSamples=validation)
            if message == "Saving model":
                job["saving"] = True
    try:
        result = train(cfg,update)
    except CancelledError:
        return
    except Exception as exc:
        with lock:
            if info["status"] != "cancelled":
                info.update(status="failed")
                info["logs"].append(str(exc))
                job["end"] = monotonic()
    else:
        with lock:
            info.update(status="completed",progressPct=100,modelId=result["id"])
            job["end"] = monotonic()


@router.post("/train")
def submit(cfg: Config):
    key = uuid4().hex
    info = dict(jobId=key,status="queued",progressPct=0,trainingSamples=None,validationSamples=None,
                logs=[],startedAt=datetime.now(timezone.utc).isoformat())
    with lock:
        jobs[key] = job = dict(public=info,start=monotonic())
        worker.submit(run,job,cfg)
        return snapshot(job)


def get_job(key):
    if key not in jobs:
        raise HTTPException(404,"Training job not found")
    return jobs[key]


@router.get("/training/{jobId}")
def status(jobId:str):
    with lock:
        return snapshot(get_job(jobId))


@router.post("/training/{jobId}/cancel")
def cancel(jobId:str):
    with lock:
        job = get_job(jobId)
        if not job.get("saving") and "end" not in job:
            job["public"]["status"] = "cancelled"
            job["end"] = monotonic()
        return snapshot(job)


@router.get("/models")
def models():
    return registry.registry()


@router.post("/models/activate")
def activate(body:Model):
    return registry.activate(body.modelId)


@router.post("/evaluate")
def evaluate(body:Model):
    return registry.lookup(body.modelId)["testMetrics"]


@router.get("/feature-importance")
def importance(modelId:str | None=None):
    return registry.lookup(modelId)["testMetrics"]["featureImportance"]


@router.get("/compare")
def compare():
    return list(models()["evaluations"].values())


@router.post("/predict")
def prediction(body:Prediction):
    return predict(body.modelId,body.rows,body.exposure)
