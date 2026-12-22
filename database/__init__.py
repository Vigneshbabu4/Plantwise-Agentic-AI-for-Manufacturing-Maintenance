import sqlite3, os
from utils.cleaning import clean
from pathlib import Path
import pandas as pd

ROOT=Path(__file__).resolve().parents[1]
DB=ROOT/'database/manufacturing.db'
def prepare():
    if DB.exists(): return
    tmp=DB.with_suffix('.building')
    con=sqlite3.connect(tmp)
    inputs=sorted((ROOT/'data/raw').glob('*.csv'))
    if len(inputs)!=14: raise ValueError('Expected 14 raw CSV files')
    for path in inputs:
        table=path.stem
        if not table.isidentifier(): raise ValueError(table)
        for i,df in enumerate(pd.read_csv(path,chunksize=30000)):
            df=clean(df,table)
            df.to_sql(table,con,if_exists='append' if i else 'replace',index=False)
            if table!='sensor_observations': df.to_csv(ROOT/'data/processed'/path.name,index=False,mode='a' if i else 'w',header=not i)
    con.executescript("""
    CREATE INDEX IF NOT EXISTS reading ON sensor_observations(equipment_id,timestamp);
    DROP TABLE IF EXISTS daily;
    CREATE TABLE daily AS
    SELECT equipment_id, substr(timestamp,1,10) day,
    max(case when sensor_type='Temperature' and quality_status='Valid' then value end) temp,
    max(case when sensor_type='Vibration' and quality_status='Valid' then value end) vib,
    sum(value is null or quality_status!='Valid') gaps
    FROM sensor_observations WHERE substr(timestamp,12,5)='15:00' GROUP BY 1,2;
    CREATE TABLE IF NOT EXISTS decisions(schedule_id text primary key, reviewer text, decision text, note text, created text default current_timestamp);
    CREATE TABLE IF NOT EXISTS cases(id integer primary key, session text, machine text, question text, report text, created text default current_timestamp);
    """)
    con.execute("DELETE FROM sensor_observations WHERE rowid NOT IN (SELECT min(rowid) FROM sensor_observations GROUP BY sensor_id,timestamp)")
    con.execute("CREATE UNIQUE INDEX IF NOT EXISTS unique_sample ON sensor_observations(sensor_id,timestamp)")
    con.commit()
    for i,chunk in enumerate(pd.read_sql_query("select * from sensor_observations",con,chunksize=30000)):
        chunk.to_csv(ROOT/'data/processed/sensor_observations.csv',index=False,mode='a' if i else 'w',header=not i)
    con.close()
    os.replace(tmp,DB)

def read(sql,args=()):
    with sqlite3.connect(DB) as db:
        return pd.read_sql_query(sql,db,params=args)

def save(sql,args):
    with sqlite3.connect(DB,timeout=5) as db:
        db.execute(sql,args)

def fleet():
    data=read("""SELECT e.equipment_id id,e.facility_id plant,e.equipment_type machine,e.model,e.criticality,
    s.schedule_id,s.scheduled_start,s.status,s.estimated_cost_inr cost,s.duration_hours hours,
    (select sum(downtime_hours) from breakdown_records b where b.equipment_id=e.equipment_id) downtime
    FROM equipment_master e JOIN maintenance_schedules s using(equipment_id) where s.status!='Completed'""")
    d=read("select * from daily where day>='2026-12-14' order by day")
    def label(row):
        x=d[d.equipment_id==row.id]
        if len(x)<7 or x.gaps.sum(): return 'Check data'
        if row.status=='Overdue': return 'Overdue'
        if (x.temp.diff().iloc[1:]>0).all() and (x.vib.diff().iloc[1:]>0).all(): return 'Rising trends'
        return 'Scheduled'
    data['signal']=data.apply(label,axis=1)
    return data.sort_values(['signal','downtime'],ascending=[True,False])

def history(m):
    return read("""SELECT d.day,d.temp,d.vib,d.gaps,p.workload_pct,a.ambient_temperature_c
    FROM daily d JOIN production_records p ON d.equipment_id=p.equipment_id AND p.date=d.day
    JOIN equipment_master e ON d.equipment_id=e.equipment_id JOIN environmental_records a
    ON a.facility_id=e.facility_id and substr(a.timestamp,1,10)=d.day and substr(a.timestamp,12,5)='15:00'
    WHERE d.equipment_id=? ORDER BY d.day""",(m,))

