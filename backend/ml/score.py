import numpy as np
from sklearn import metrics as m


def ratio(a,b):
    return float(a/b) if b else None


def scores(y,p,base,threshold):
    y = np.asarray(y)
    pred = p>=threshold
    matrix = m.confusion_matrix(y,pred,labels=[0,1]).tolist()
    (tn,fp),(fn,tp) = matrix
    both = len(np.unique(y))==2
    loss = float(np.mean((y-p)**2))
    reference = np.mean((y-base)**2)
    return dict(accuracy=(tn+tp)/len(y),balancedAccuracy=(tp/(tp+fn)+tn/(tn+fp))/2 if both else None,
                precision=ratio(tp,tp+fp),recall=ratio(tp,tp+fn),f1=ratio(2*tp,2*tp+fp+fn),
                f2=ratio(5*tp,5*tp+4*fn+fp),falsePositiveRate=ratio(fp,fp+tn),falseNegativeRate=ratio(fn,fn+tp),
                rocAuc=float(m.roc_auc_score(y,p)) if both else None,
                prAuc=float(m.average_precision_score(y,p)) if both else None,
                brierScore=loss,brierSkill=float(1-loss/reference) if reference else None,
                logLoss=float(m.log_loss(y,p,labels=[0,1])),prevalence=float(y.mean()),
                meanPrediction=float(p.mean()),threshold=float(threshold),confusionMatrix=matrix)


def reliability(y,p):
    bucket = np.minimum((p*10).astype(int),9)
    return [dict(bin=int(i),count=int(sum(bucket==i)),predicted=float(p[bucket==i].mean()),
                 observed=float(np.asarray(y)[bucket==i].mean())) for i in np.unique(bucket)]


def scenarios(df,p,base,threshold,seed):
    per = {}
    for key in df.group.unique():
        mask = df.group==key
        per[str(key)] = scores(df.target[mask],p[mask],base,threshold)
    losses = [m["brierScore"] for m in per.values()]
    means = np.random.default_rng(seed).choice(losses,(2000,len(losses))).mean(axis=1)
    return dict(perScenario=per,macroBrier=float(np.mean(losses)),
                macroBrier95=np.quantile(means,[.025,.975]).tolist() if len(losses)>1 else None)
