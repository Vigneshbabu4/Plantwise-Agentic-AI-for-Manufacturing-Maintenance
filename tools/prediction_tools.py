"""Research baseline only. Each row represents one machine at the end of a day."""
import pandas as pd
from database import read,prepare

def evaluate():
    from sklearn.linear_model import LogisticRegression
    from sklearn.metrics import average_precision_score,roc_auc_score
    from sklearn.pipeline import make_pipeline
    from sklearn.impute import SimpleImputer
    from sklearn.preprocessing import StandardScaler
    prepare()
    rows=read("""select d.*, p.workload_pct,
      exists(select 1 from breakdown_records b where b.equipment_id=d.equipment_id
      and date(substr(b.start_time,1,10)) between date(d.day,'+1 day') and date(d.day,'+7 days')) as event
      from daily d join production_records p on p.equipment_id=d.equipment_id and p.date=d.day
      where d.day<='2026-12-13' order by d.equipment_id,d.day""")
    features=['temp','vib','workload_pct']
    for key in features.copy():
        rows[key+'_change']=rows.groupby('equipment_id')[key].diff(6)
        features.append(key+'_change')
    train=rows[rows.day<'2026-08-25']
    test=rows[rows.day>='2026-09-01']
    model=make_pipeline(SimpleImputer(strategy='median'),StandardScaler(),LogisticRegression(max_iter=500))
    model.fit(train[features],train.event)
    scores=model.predict_proba(test[features])[:,1]
    return dict(train_rows=len(train),test_rows=len(test),positive_windows=int(test.event.sum()),
                prevalence=float(test.event.mean()),average_precision=float(average_precision_score(test.event,scores)),
                roc_auc=float(roc_auc_score(test.event,scores)))
