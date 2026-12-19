from datetime import datetime, timezone
from time import perf_counter
from typing import Literal
from uuid import uuid4

import numpy as np
import pandas as pd
from pydantic import BaseModel, ConfigDict, Field
from sklearn.ensemble import RandomForestClassifier, HistGradientBoostingClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import GroupKFold
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from xgboost import XGBClassifier

from ..data.feature_engineering import examples
from .evaluate import evaluate, SOURCE
from .model_registry import save


class Settings(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)


class Params(Settings):
    nEstimators: int = Field(60, ge=1, le=300)
    maxDepth: int = Field(5, ge=1, le=12)
    learningRate: float = Field(.08, gt=0, le=1)
    regularization: float = Field(1, gt=0, le=10000)
    subsample: float = Field(.9, gt=0, le=1)


class Config(Settings):
    modelType: Literal["all","random_forest","logistic_regression","xgboost","hist_gradient","agni_fusion","physics"] = "all"
    datasetId: Literal["synthetic"] = "synthetic"
    targetVariable: Literal["propagation"] = "propagation"
    selectedFeatures: list[str] = []
    validationMethod: Literal["group_holdout","group_kfold"] = "group_holdout"
    cvFolds: int = Field(3, ge=2, le=8)
    randomSeed: int = Field(42, ge=0, le=2**31-1)
    classWeights: Literal["balanced","none"] = "balanced"
    searchStrategy: Literal["none","grid","random"] = "none"
    hyperparameters: Params = Params()
    scenarios: int = Field(50, ge=5, le=200)
    experiment: Literal["auto","legacy","calibrated"] = "auto"
    compareWeights: bool = True
    thresholdPolicy: Literal["f1","f2","precision"] = "f1"
    steps: int = Field(12, ge=2, le=36)
    augment: bool = False


def split(config):
    seeds = np.random.default_rng(config.randomSeed).choice(2**30, config.scenarios, replace=False).tolist()
    n = max(1, len(seeds)//5)
    return dict(train=seeds[:-2*n], validation=seeds[-2*n:-n], test=seeds[-n:])


def candidates(cfg):
    rng = np.random.default_rng(cfg.randomSeed)
    for name in ["logistic_regression","random_forest","xgboost"] if cfg.modelType=="all" else [cfg.modelType]:
        params = cfg.hyperparameters.model_dump()
        yield name, params
        if cfg.searchStrategy != "none":
            alt = params.copy()
            random = cfg.searchStrategy == "random"
            if name == "logistic_regression":
                alt["regularization"] *= float(rng.uniform(.1,.8)) if random else .25
            else:
                alt["maxDepth"] = int(rng.choice([d for d in range(2,10) if d != params["maxDepth"]])) if random else (3 if params["maxDepth"] != 3 else 6)
            yield name, alt


def fit(cfg, name, p, x, y):
    if y.nunique() < 2:
        raise ValueError("Training needs both classes. Increase scenarios or steps.")
    if cfg.augment:
        # Bootstrap positives to at most parity, inside each fit only.
        positive = y[y == 1]
        extra = positive.sample(n=max(0,len(y)-2*len(positive)), replace=True, random_state=cfg.randomSeed)
        x, y = pd.concat([x,x.loc[extra.index]]), pd.concat([y,extra])
    weight = "balanced" if cfg.classWeights == "balanced" else None
    tree = dict(n_estimators=p["nEstimators"], max_depth=p["maxDepth"], n_jobs=2, random_state=cfg.randomSeed)
    if name == "logistic_regression":
        model = make_pipeline(StandardScaler(), LogisticRegression(alpha=p["regularization"],
                              class_weight=weight, max_iter=500, random_state=cfg.randomSeed))
    elif name == "random_forest":
        model = RandomForestClassifier(**tree, class_weight=weight)
    elif name == "hist_gradient":
        model = HistGradientBoostingClassifier(max_iter=p["nEstimators"], max_depth=p["maxDepth"],
                  learning_rate=p["learningRate"], l2_regularization=p["regularization"],
                  early_stopping=False, class_weight=weight, random_state=cfg.randomSeed)
    else:
        model = XGBClassifier(**tree, learning_rate=p["learningRate"], reg_lambda=p["regularization"],
                              subsample=p["subsample"], scale_pos_weight=float((y==0).sum()/y.sum()) if weight else 1)
    start = perf_counter()
    model.fit(x,y)
    return model, perf_counter()-start


def train(cfg, progress=lambda *args: None):
    if cfg.experiment == "calibrated" or (cfg.experiment=="auto" and cfg.scenarios>=10 and cfg.validationMethod=="group_holdout"):
        from .benchmark import benchmark
        return benchmark(cfg,progress)
    if cfg.modelType in ("hist_gradient","agni_fusion","physics"):
        raise ValueError("Use calibrated group holdout with at least ten scenarios")
    groups = split(cfg)
    options = list(candidates(cfg))
    cv = cfg.validationMethod == "group_kfold"
    total = cfg.scenarios + len(options)*(cfg.cvFolds if cv else 1) + 1
    frames = []
    for seed in sum(groups.values(), []):
        progress(len(frames), total, f"Simulating seed {seed}")
        frames.append(examples(seed, cfg.steps))
    df = pd.concat(frames, ignore_index=True)
    allowed = df.columns.drop(["target","group"]).tolist()
    features = cfg.selectedFeatures or allowed
    if set(features)-set(allowed) or len(set(features)) != len(features):
        raise ValueError(f"Choose unique predictors from {allowed}")
    x, y = df[features], df.target
    tr, val, test = [df.index[df.group.isin(ids)] for ids in groups.values()]
    if min(len(tr),len(val),len(test)) == 0:
        raise ValueError("Empty partition")
    folds = [(tr,val)]
    if cv:
        dev = tr.union(val)
        folds = [(dev[a],dev[b]) for a,b in GroupKFold(cfg.cvFolds).split(dev, groups=df.group.loc[dev])]
        tr = dev
    results = []
    done = len(frames)
    for name, params in options:
        metrics = []
        for a,b in folds:
            progress(done,total,f"Fitting {name}",len(a),len(b))
            model, duration = fit(cfg,name,params,x.loc[a],y.loc[a])
            metrics.append(evaluate(model,x.loc[b],y.loc[b],duration,name,cfg.validationMethod))
            done += 1
        score = float(np.mean([m["classification"]["brierScore"] for m in metrics]))
        results.append(dict(name=name, hyperparameters=params, validation=metrics, meanBrier=score))
    best = min(results,key=lambda item:item["meanBrier"])
    progress(done,total,"Fitting selected model and evaluating holdout")
    name, params = best["name"], best["hyperparameters"]
    model, duration = fit(cfg,name,params,x.loc[tr],y.loc[tr])
    key = uuid4().hex
    meta = dict(id=key, name=name, modelType=name, version="1-"+key[:8], features=features,
                createdAt=datetime.now(timezone.utc).isoformat(), datasetSource=SOURCE, isValidated=False,
                limitations="Synthetic adjacent spread only. No real-world validation. Initial ignition awaiting data.",
                randomSeed=cfg.randomSeed, hyperparameters=params, config=cfg.model_dump(), groups=groups,
                validationMethod=cfg.validationMethod, candidates=results,
                counts={k:dict(rows=len(z), positives=int(z.target.sum()))
                        for k,ids in groups.items() for z in [df[df.group.isin(ids)]]},
                example=x.loc[test[0]].to_dict(),
                trainingMetrics=evaluate(model,x.loc[tr],y.loc[tr],duration,key,"in_sample"),
                testMetrics=evaluate(model,x.loc[test],y.loc[test],duration,key,"scenario_holdout"))
    progress(done,total,"Saving model")
    save(model,meta)
    return meta


if __name__ == "__main__":
    result = train(Config(searchStrategy="grid",randomSeed=202642))
    print(result["id"],result["counts"],result["testMetrics"])
