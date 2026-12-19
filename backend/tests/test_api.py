from time import sleep
from fastapi.testclient import TestClient
from backend.agni_api import app

client = TestClient(app)


def test_data():
    assert client.get("/api/health").json()["simulationAvailable"] is False
    data = client.post("/api/data/synthetic/generate",json={}).json()
    body = dict(datasetId=data["datasetId"])
    assert client.get("/api/data/quality",params=body).json()==data
    assert client.post("/api/data/preprocess",json=body).status_code==200
    assert client.get("/api/data/quality?datasetId=raw-unknown").status_code==422


def test_training_api():
    assert client.post("/api/ml/train",json={"targetVariable":"ignition_probability"}).status_code==422
    cfg = dict(scenarios=5,steps=4,modelType="logistic_regression")
    key = client.post("/api/ml/train",json=cfg).json()["jobId"]
    other = client.post("/api/data/augment",json=cfg).json()["jobId"]
    assert client.post(f"/api/ml/training/{other}/cancel").json()["status"]=="cancelled"
    for _ in range(600):
        job = client.get("/api/ml/training/"+key).json()
        if job["status"] not in ("queued","running"):
            break
        sleep(.1)
    assert job["status"]=="completed",job
    body = dict(modelId=job["modelId"])
    meta = client.get("/api/ml/models").json()["models"][0]
    assert client.post("/api/ml/models/activate",json=body).json()["activeModelId"]==job["modelId"]
    evaluation = client.post("/api/ml/evaluate",json=body).json()
    assert client.get("/api/ml/compare").json()==[evaluation]
    assert client.get("/api/ml/feature-importance").json()==evaluation["featureImportance"]
    assert client.post("/api/ml/predict",json={"rows":[meta["example"]]}).status_code==200
