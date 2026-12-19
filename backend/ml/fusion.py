"""Serializable probability estimators. Physics is never an input to the learned branch."""
from dataclasses import dataclass
import numpy as np
from sklearn.isotonic import IsotonicRegression
from sklearn.linear_model import LogisticRegression


def logit(p):
    p = np.clip(np.asarray(p,dtype=float),1e-7,1-1e-7)
    return np.log(p/(1-p)).reshape(-1,1)


@dataclass
class Blend:
    learner: object
    columns: list
    calibration: object = None
    alpha: float = 0.

    def predict_proba(self,x):
        if self.learner is None:
            p = x.physics.to_numpy()
        else:
            p = self.learner.predict_proba(x[self.columns])[:,1].astype(float)
            if isinstance(self.calibration, LogisticRegression):
                p = self.calibration.predict_proba(logit(p))[:,1]
            elif self.calibration is not None:
                p = self.calibration.predict(p)
            if self.alpha:
                p = self.alpha*x.physics.to_numpy() + (1-self.alpha)*p
        p = np.clip(p,0,1)
        return np.column_stack((1-p,p))


def calibrators(p,y):
    yield "raw",None
    if y.nunique()==2:
        yield "sigmoid",LogisticRegression().fit(logit(p),y)
        if len(y)>=1000 and min(y.sum(),len(y)-y.sum())>=50:
            yield "isotonic",IsotonicRegression(out_of_bounds="clip").fit(p,y)


def optimal_alpha(physics,ml,y):
    delta = np.asarray(physics)-ml
    denominator = delta@delta
    return float(np.clip(delta@(np.asarray(y)-ml)/denominator,0,1)) if denominator else 0.


def recommendations(y,p):
    # Scan unique validation thresholds in descending order, preferring fewer alerts on ties.
    order = np.argsort(-p)
    ends = np.r_[np.diff(p[order])!=0, True]
    tp = np.cumsum(np.asarray(y)[order])[ends]
    n = np.arange(1,len(y)+1)[ends]
    return {name:float(p[order][ends][np.argmax((1+b*b)*tp/(n+b*b*sum(y)))])
            for name,b in [("f1",1),("f2",2),("precision",.5)]}
