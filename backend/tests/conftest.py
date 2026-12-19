import pytest
from backend.data import synthetic_generator, preprocessing
from backend.ml import model_registry


@pytest.fixture(autouse=True)
def isolated(tmp_path,monkeypatch):
    from backend.data import experiment
    from backend.ml import benchmark
    monkeypatch.setattr(experiment,"DATA",tmp_path)
    monkeypatch.setattr(benchmark,"ROOT",tmp_path)
    monkeypatch.setattr(synthetic_generator,"DATA",tmp_path)
    monkeypatch.setattr(preprocessing,"DATA",tmp_path)
    monkeypatch.setattr(model_registry,"RUNS",tmp_path/"models")
