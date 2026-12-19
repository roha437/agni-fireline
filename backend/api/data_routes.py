from fastapi import APIRouter
from pydantic import Field
from ..data.synthetic_generator import generate
from ..data.preprocessing import process
from ..ml.train import Config, Settings
from .ml_routes import submit

router = APIRouter(prefix="/api/data")


class Seed(Settings):
    seed: int = Field(42, ge=0, le=2**31-1)


class Dataset(Settings):
    datasetId: str


@router.post("/synthetic/generate")
def synthetic(body:Seed):
    generate(body.seed)
    return process(f"synthetic-{body.seed}")


@router.get("/quality")
def quality(datasetId:str):
    return process(datasetId)


@router.post("/preprocess")
def preprocess(body:Dataset):
    report = process(body.datasetId,True)
    if report["issues"]:
        raise ValueError(str(report["issues"]))
    return report


@router.post("/augment")
def augment(body:Config):
    return submit(body.model_copy(update={"augment": True}))
