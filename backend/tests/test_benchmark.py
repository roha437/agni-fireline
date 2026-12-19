import numpy as np
import pandas as pd
import pytest
from fastapi.testclient import TestClient

from backend.agni_api import app
from backend.data.experiment import partitions
from backend.data.synthetic_generator import simulate
from backend.ml.fusion import Blend, optimal_alpha, recommendations, calibrators
from backend.ml.train import Config, train
from backend.ml import model_registry


def test_research_partitions_and_exports():
    groups = partitions(202643,100)
    ids = sum(groups.values(),[])
    assert len(set(ids))==100 and min(ids)>=2**30
    assert not set(ids).intersection(sum(partitions(202642,50).values(),[]))
    first,_ = simulate(ids[0],4,True)
    assert first==simulate(ids[0],4,True)[0]
    assert first["rows"] and all(0<=r["physics"]<=1 for r in first["rows"])


def test_calibration_and_thresholds():
    p = np.linspace(.01,.99,1500)
    y = pd.Series((p>.8).astype(int))
    methods = dict(calibrators(p,y))
    assert set(methods)=={"raw","sigmoid","isotonic"}
    assert recommendations(y,p)["f1"]==min(p[y==1])
    assert optimal_alpha([1,0],np.array([0.,1.]),[1,0])==1
    assert optimal_alpha([1,0],np.array([0.,1.]),[0,1])==0
    assert optimal_alpha([.4,.2],np.array([.2,.4]),[1,1])==pytest.approx(.5)
    assert np.allclose(Blend(None,[]).predict_proba(pd.DataFrame({"physics":[.2,0]}))[:,1],[.2,0])


def test_saved_fusion_batch_and_activation():
    cfg = Config(modelType="agni_fusion",scenarios=10,randomSeed=202642,steps=5,
                 hyperparameters=dict(nEstimators=5),experiment="calibrated")
    m = train(cfg)
    assert m["name"]=="agni_fusion" and 0<=m["selection"]["alpha"]<=1
    assert not {"target","group","physics"}.intersection(model_registry.load(m["id"]).columns)
    assert set(m["groups"]["test"])==set(map(int,m["testMetrics"]["perScenario"]))
    data,_ = simulate(43,2,True)
    rows = [{k:v for k,v in row.items() if k not in ("group","target")} for row in data["rows"]]
    client = TestClient(app)
    body = dict(rows=rows,exposure=True)
    assert client.post("/api/ml/predict",json=body).status_code==422
    assert client.post("/api/ml/models/activate",json={"modelId":m["id"]}).status_code==200
    result = client.post("/api/ml/predict",json=body).json()
    assert result["version"]==m["version"] and len(result["probabilities"])==len(rows)
    assert all(0<=p<=1 for p in result["probabilities"])
    assert client.post("/api/ml/predict",json=dict(rows=[{}],exposure=True)).status_code==422
