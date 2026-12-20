"""Score frozen, disjoint synthetic rollouts. No models are fitted here."""
import csv
import json
import sys
from pathlib import Path
import numpy as np
from sklearn.metrics import average_precision_score
from backend.ml import model_registry
from backend.ml.predict import predict


def spatial(y, p, cutoff):
    y = np.asarray(y, dtype=bool)
    p = np.asarray(p, dtype=float)
    mask = p >= cutoff
    tp = int((mask & y).sum())
    n, k = int(mask.sum()), int(y.sum())
    union = n + k - tp
    return dict(iou=tp/union if union else None,
                precision=tp/n if n else None, recall=tp/k if k else None,
                f1=2*tp/(n+k) if n+k else None,
                prAuc=float(average_precision_score(y,p)) if k else None,
                brier=float(np.mean((p-y)**2)) if len(p) else None,
                positives=k, eligible=len(y))


def pool(group,key):
    return [v for r in group for v in r[key]]


def score(group,key,threshold):
    y=pool(group,'actual')
    p=pool(group,key)
    m=spatial(y,p,threshold)
    ref=np.mean(y)
    m['skillVsNoSpread']=float(1-m['brier']/ref) if ref else None
    if key=='estimated':
        times=list(zip(pool(group,'arrival'),pool(group,'observed')))
        errors=[abs(a-b) for a,b in times if a is not None and b is not None]
        m.update(arrivalPairs=len(errors),arrivalMAE=float(np.mean(errors)) if errors else None,
                 missed=sum(a is None and b is not None for a,b in times),
                 falseArrivals=sum(a is not None and b is None for a,b in times),
                 burnedMAE=float(np.mean([abs(r['meanBurned']-r['burned']) for r in group])),
                 affectedMAE=float(np.mean([abs(r['meanAffected']-r['affected']) for r in group])),
                 intervalCoverage=float(np.mean([r['p10']<=r['burned']<=r['p90'] for r in group])),
                 meanEnsembleMs=float(np.mean([r['ms'] for r in group])))
    return m


def main(folder):
    rows=json.loads((folder/'realizations.json').read_text())
    meta=model_registry.lookup()
    summary=dict(model=meta['name']+' '+meta['version'],modelId=meta['id'],size=30,
                 assumption='Persistent weather, no future suppression, synthetic',results=[])
    detail=[]
    for r in rows:
        r['zero']=[0]*len(r['ids'])
        if r['minutes']==10:
            r['fusion']=predict(meta['id'],r['features'],exposure=True)['probabilities']
    for h in [10,30,60]:
        dev=[r for r in rows if r['minutes']==h and r['development']]
        test=[r for r in rows if r['minutes']==h and not r['development']]
        for key in ['zero','neighbor','estimated']+(['fusion'] if h==10 else []):
            threshold=max([.01,.03,.05,.1,.15,.2,.3,.4,.5],key=lambda t:
                          spatial(pool(dev,'actual'),pool(dev,key),t)['iou'] or 0) if key in ('estimated','fusion') else .5
            info=dict(horizon=h,method=key,threshold=threshold,development=len(dev),evaluation=len(test))
            summary['results'].append({**info,**score(test,key,threshold)})
            for r in test:
                detail.append({**info,**{k:r[k] for k in ['seed','forecastSeed','truthSeed']},**score([r],key,threshold)})
    with (folder/'metrics.json').open('x') as f:
        json.dump(summary,f,indent=2,allow_nan=False)
    with (folder/'evaluation.csv').open('x',newline='') as f:
        writer=csv.DictWriter(f,fieldnames=list(dict.fromkeys(k for row in detail for k in row)))
        writer.writeheader()
        writer.writerows(detail)


if __name__=='__main__':
    main(Path(sys.argv[1]))

