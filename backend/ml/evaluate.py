from time import perf_counter
from sklearn import metrics as m

SOURCE = "Synthetic TypeScript spread simulation (unvalidated)"


def evaluate(model, x, y, duration, model_id, method):
    start = perf_counter()
    p = model.predict_proba(x)[:, 1]
    latency = 1000*(perf_counter()-start)/len(x)
    pred = p >= .5
    matrix = m.confusion_matrix(y, pred, labels=[0, 1])
    (tn, fp), (fn, tp) = matrix.tolist()
    both = y.nunique() == 2
    scores = dict(accuracy=(tn+tp)/len(y), precision=tp/(tp+fp) if tp+fp else None,
                  recall=tp/(tp+fn) if tp+fn else None,
                  f1=2*tp/(2*tp+fp+fn) if tp+fp+fn else None,
                  rocAuc=float(m.roc_auc_score(y,p)) if both else None,
                  prAuc=float(m.average_precision_score(y,p)) if both else None,
                  brierScore=float(m.brier_score_loss(y,p, pos_label=1)),
                  logLoss=float(m.log_loss(y,p,labels=[0,1])))
    weights = abs(model[-1].coef_[0]) if hasattr(model, "steps") else model.feature_importances_
    return dict(modelId=model_id, datasetSource=SOURCE, validationMethod=method, classification=scores,
                spatialTemporal=dict.fromkeys(["arrivalTimeErrorMin","burnedAreaErrorHa","iou","spatialOverlapPct"]),
                latencyMs=latency, trainingDurationSec=duration, confusionMatrix=matrix.tolist(),
                featureImportance=[dict(feature=k, importance=float(v)) for k,v in zip(x.columns,weights)])
