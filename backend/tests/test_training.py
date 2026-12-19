from backend.ml.train import Config, train, split
from backend.ml.predict import predict
from backend.data.feature_engineering import predictors
from backend.data.synthetic_generator import simulate


def test_no_future_features():
    s,_ = simulate(42,2)
    f = s["frames"][0]
    before = list(predictors(s["cells"],f))
    assert before and before == list(predictors(s["cells"],dict(f,ignited=[])))


def test_training():
    cfg = Config(scenarios=5,steps=5,searchStrategy="grid",augment=True)
    groups = split(cfg)
    assert len(set(sum(groups.values(),[])))==5
    meta = train(cfg)
    assert len(meta["candidates"])==6
    assert not {"group","target","ignited"} & set(meta["features"])
    assert 0 <= predict(meta["id"],[meta["example"]])["probabilities"][0] <= 1

def test_group_cv():
    cfg = Config(scenarios=5,steps=5,modelType="random_forest",validationMethod="group_kfold",cvFolds=2)
    meta = train(cfg)
    assert len(meta["candidates"][0]["validation"]) == 2
    assert meta["counts"]["test"]["rows"] == sum(map(sum,meta["testMetrics"]["confusionMatrix"]))
