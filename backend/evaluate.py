"""Run from the project root with python -m backend.evaluate."""

from .app.services.data import query, ROOT
from tools.prediction_tools import evaluate
import pandas as pd
import json
from sklearn.ensemble import (
    IsolationForest,
    RandomForestClassifier,
    RandomForestRegressor,
)
from sklearn.metrics import roc_auc_score, average_precision_score, mean_absolute_error
from sklearn.impute import SimpleImputer


def run():
    df = pd.DataFrame(
        query(
            """select d.*,p.workload_pct,coalesce((select sum(downtime_hours) from breakdown_records b
    where b.equipment_id=d.equipment_id and substr(b.start_time,1,10) between date(d.day,'+1 day') and date(d.day,'+7 days')),0) hours
    from daily d join production_records p on p.date=d.day and p.equipment_id=d.equipment_id
    where day<='2026-12-13' order by equipment_id,day"""
        )
    )
    feats = ["temp", "vib", "gaps", "workload_pct"]
    for f in feats[:2]:
        df[f + "7"] = df.groupby("equipment_id")[f].transform(
            lambda x: x.rolling(7).mean()
        )
        feats.append(f + "7")
    train = df[df.day < "2026-08-25"]
    test = df[df.day >= "2026-09-01"]
    imp = SimpleImputer(strategy="median")
    x = imp.fit_transform(train[feats])
    z = imp.transform(test[feats])
    y = test.hours > 0
    results = [dict(model="Logistic regression", **evaluate())]
    for model in [IsolationForest, RandomForestClassifier, RandomForestRegressor]:
        est = model(random_state=42, n_estimators=80)
        r = dict(model=model.__name__, train_rows=len(x), test_rows=len(z))
        if model == RandomForestRegressor:
            pred = est.fit(x, train.hours).predict(z)
            r.update(
                mae_hours=mean_absolute_error(test.hours, pred),
                median_baseline_mae=mean_absolute_error(
                    test.hours, [train.hours.median()] * len(y)
                ),
            )
        else:
            scores = (
                -est.fit(x).score_samples(z)
                if model == IsolationForest
                else est.fit(x, train.hours > 0).predict_proba(z)[:, 1]
            )
            r.update(
                roc_auc=roc_auc_score(y, scores),
                average_precision=average_precision_score(y, scores),
            )
        results.append(r)
    (ROOT / "models/evaluation.json").write_text(json.dumps(results, indent=2))
    print(results)


if __name__ == "__main__":
    run()
