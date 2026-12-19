from dataclasses import replace
from datetime import datetime, timezone
from time import perf_counter
from uuid import uuid4

import numpy as np
from threadpoolctl import threadpool_limits

from ..data.experiment import collect, partitions
from ..data.schemas import ROOT
from .evaluate import SOURCE
from .fusion import Blend, calibrators, optimal_alpha, recommendations
from .model_registry import save, write
from .score import reliability, scenarios, scores
from .train import candidates, fit

FAMILIES = ["logistic_regression","random_forest","xgboost","hist_gradient"]


def options(cfg):
    families = FAMILIES if cfg.modelType in ("all","agni_fusion") else [cfg.modelType]
    for family in families:
        if family == "physics":
            continue
        for weight in (["none","balanced"] if cfg.compareWeights else [cfg.classWeights]):
            sub = cfg.model_copy(update=dict(modelType=family,classWeights=weight))
            for name,params in candidates(sub):
                yield sub,name,params


def importance(model):
    learner = model.learner
    if hasattr(learner,"steps"):
        weights = abs(learner[-1].coef_[0])
    elif hasattr(learner,"feature_importances_"):
        weights = learner.feature_importances_
    else:
        return None
    return sorted([dict(feature=k,importance=float(v)) for k,v in zip(model.columns,weights)],
                  key=lambda item:-item["importance"])


def benchmark(cfg,progress):
    if cfg.scenarios<10 or cfg.validationMethod!="group_holdout":
        raise ValueError("Calibrated experiments require group_holdout and at least ten scenarios")
    started = perf_counter()
    groups = partitions(cfg.randomSeed,cfg.scenarios)
    plans = list(options(cfg))
    total = cfg.scenarios+len(plans)+1
    df,configs,version = collect(groups,cfg.steps,lambda i,s:progress(i,total,f"Scenario {s}"))
    parts = {k:df[df.group.isin(ids)] for k,ids in groups.items()}
    tr,cal,val,test = parts.values()
    allowed = df.columns.drop(["physics","target","group"]).tolist()
    cols = cfg.selectedFeatures or allowed
    if set(cols)-set(allowed) or len(set(cols))!=len(cols):
        raise ValueError(f"Choose unique ML predictors from {allowed}")
    if any(d.empty for d in parts.values()) or val.target.nunique()<2:
        raise ValueError("Insufficient exposures or validation classes. Increase scenario count.")
    base = float(tr.target.mean())
    ranking = []
    best = None

    def record(name,p,**details):
        row = dict(name=name,**details,validation=scores(val.target,p,base,.5),
                   calibrationCurve=reliability(val.target,p))
        ranking.append(row)
        return row

    record("prevalence",np.full(len(val),base))
    physics = val.physics.to_numpy()
    physical = record("physics",physics,trainingDurationSec=None)
    with threadpool_limits(limits=2):
        for i,(sub,name,params) in enumerate(plans):
            progress(cfg.scenarios+i,total,f"{name} / {sub.classWeights}",len(tr),len(val))
            learner,duration = fit(sub,name,params,tr[cols],tr.target)
            raw = learner.predict_proba(cal[cols])[:,1]
            for method,transform in calibrators(raw,cal.target):
                model = Blend(learner,cols,transform)
                p = model.predict_proba(val)[:,1]
                row = record(name,p,calibration=method,classWeights=sub.classWeights,
                             hyperparameters=params,trainingDurationSec=duration)
                if best is None or row["validation"]["brierScore"]<best[0]["validation"]["brierScore"]:
                    best = row,model,p
        choices = {"physics":(physical,Blend(None,[]),physics)}
        if best:
            row,model,p = best
            choices["ml"] = best
            alpha = optimal_alpha(physics,p,val.target)
            hybrid = replace(model,alpha=alpha)
            hp = hybrid.predict_proba(val)[:,1]
            fusion = record("agni_fusion",hp,alpha=alpha,branch=row["name"],
                            **{k:row[k] for k in ("calibration","classWeights","hyperparameters","trainingDurationSec")})
            choices["agni_fusion"] = fusion,hybrid,hp
        if cfg.modelType=="all":
            winner = min(choices,key=lambda k:choices[k][0]["validation"]["brierScore"])
        else:
            winner = cfg.modelType if cfg.modelType in choices else "ml"
        chosen,model,vp = choices[winner]
        thresholds = recommendations(val.target,vp)
        threshold = thresholds[cfg.thresholdPolicy]
        features = model.columns + (["physics"] if winner!="ml" else [])
        progress(total-1,total,"Evaluating locked configuration",len(tr),len(val))
        # Freeze configuration, calibration, alpha and thresholds before accessing test labels.
        x = test[features]
        start = perf_counter()
        tp = model.predict_proba(x)[:,1]
        latency = (perf_counter()-start)*1000/len(test)
        train_scores = scores(tr.target,model.predict_proba(tr)[:,1],base,threshold)
    key = uuid4().hex
    metrics = scores(test.target,tp,base,threshold)
    evaluation = dict(modelId=key,datasetSource=SOURCE,validationMethod="unseen_scenarios",
                      classification=metrics,confusionMatrix=metrics["confusionMatrix"],
                      calibrationCurve=reliability(test.target,tp),featureImportance=importance(model),
                      latencyMs=latency,trainingDurationSec=chosen["trainingDurationSec"],
                      spatialTemporal=dict.fromkeys(["arrivalTimeErrorMin","burnedAreaErrorHa","iou","spatialOverlapPct"]),
                      unavailable="Single-step exposures have no forecast perimeter, arrival time or burned area. Native importance unavailable for physics and histogram models.",
                      **scenarios(test,tp,base,threshold,cfg.randomSeed))
    name = chosen["name"]
    meta = dict(id=key,name=name,modelType=name,version="2-"+key[:8],features=features,
                createdAt=datetime.now(timezone.utc).isoformat(),datasetSource=SOURCE,isValidated=False,
                limitations="Synthetic simulator agreement only. No real-world validation.",
                randomSeed=cfg.randomSeed,hyperparameters=chosen.get("hyperparameters",{}),
                config=cfg.model_dump(),groups=groups,scenarioConfigs=configs,sourceHash=version,
                validationMethod="disjoint_scenarios",trainingPrevalence=base,
                candidates=sorted(ranking,key=lambda r:r["validation"]["brierScore"]),
                selection=chosen,thresholds=thresholds,thresholdMetrics={
                    k:scores(val.target,vp,base,t) for k,t in thresholds.items()},
                counts={k:dict(rows=len(d),positives=int(d.target.sum())) for k,d in parts.items()},
                example=x.iloc[0].to_dict(),trainingMetrics=train_scores,testMetrics=evaluation,
                experimentSec=perf_counter()-started)
    progress(total-1,total,"Saving model")
    save(model,meta)
    folder = ROOT/"reports"
    folder.mkdir(exist_ok=True)
    write(folder/f"experiment-{key}.json",meta)
    return meta
