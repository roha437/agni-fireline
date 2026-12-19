"""Paired summaries over matched scenarios, with deterministic bootstrap intervals."""
import json
import numpy as np


def summarize(out):
    runs = json.loads((out/"runs.json").read_text())
    rng = np.random.default_rng(41)
    results = {}
    for suite in ("regression","independent"):
        data = [r for r in runs if r["suite"] == suite]
        for group in ["all",*sorted({r["condition"] for r in data})]:
            rows = [r for r in data if group in ("all",r["condition"])]
            table = results[suite+"/"+group] = {}
            for key in list(rows[0])[8:]:
                values = np.array([r[key] for r in rows],float).reshape(-1,3)
                stats = table[key] = {}
                for policy, col in zip("ABC", values.T):
                    x = col[np.isfinite(col)]
                    stats[policy] = dict(n=len(x),mean=x.mean(),median=np.median(x),sd=x.std(),total=x.sum()) if len(x) else None
                for i,j in [(1,0),(2,0),(2,1)]:
                    d = np.round(values[:,i]-values[:,j],8)
                    d = d[np.isfinite(d)]
                    if not len(d):
                        continue
                    ci = np.percentile(rng.choice(d,(2000,len(d))).mean(axis=1),[2.5,97.5])
                    benefit = d if key in ("contained","coverage") else -d
                    stats["ABC"[i]+"-"+"ABC"[j]] = dict(delta=d.mean(),ci=ci.tolist(),
                        wins=int(sum(benefit>0)),ties=int(sum(d==0)),losses=int(sum(benefit<0)),missing=len(values)-len(d))
    (out/"summary.json").write_text(json.dumps(results,indent=2,allow_nan=False))

