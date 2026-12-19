"""Cache only deterministic simulation exports, keyed by all simulation source files."""
import hashlib
import json
from uuid import uuid4

import numpy as np
import pandas as pd

from .schemas import ROOT, DATA
from .synthetic_generator import simulate


def partitions(seed, count):
    # A disjoint seed range from the first benchmark, even with the same master seed.
    ids = (np.random.default_rng(seed).choice(2**30, count, replace=False)+2**30).tolist()
    n = max(1, count//5)
    c = max(1, count//10)
    return dict(train=ids[:-2*n-c], calibration=ids[-2*n-c:-2*n],
                validation=ids[-2*n:-n], test=ids[-n:])


def fingerprint():
    source = ROOT / "frontend/src"
    paths = [ROOT/"backend/export.cjs", ROOT/"backend/data/synthetic_generator.py"]
    for folder in ("simulation","utils"):
        paths.extend(sorted(p for p in (source/folder).rglob("*.ts")
                            if "rendering" not in p.parts and not p.name.endswith(".test.ts")))
    digest = hashlib.sha256()
    for path in paths:
        digest.update(path.read_bytes().replace(b"\r\n",b"\n"))
    return digest.hexdigest()


def collect(groups, steps, progress):
    version = fingerprint()
    directory = DATA/"synthetic"/"experiments"/version
    directory.mkdir(parents=True,exist_ok=True)
    configs, frames = [], []
    for i,seed in enumerate(sum(groups.values(),[])):
        progress(i,seed)
        path = directory/f"{seed}-{steps}.json"
        if path.exists():
            data = json.loads(path.read_text())
        else:
            data,_ = simulate(seed,steps,True)
            tmp = path.with_suffix("."+uuid4().hex)
            tmp.write_text(json.dumps(data,separators=(",",":")))
            tmp.replace(path)
        configs.append(data["config"])
        frames.append(pd.DataFrame(data["rows"]))
    return pd.concat(frames,ignore_index=True), configs, version
