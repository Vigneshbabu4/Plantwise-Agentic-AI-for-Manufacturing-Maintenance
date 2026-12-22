def clean(df,table):
    df=df.copy()
    for col in df.select_dtypes(include='object'):
        df[col]=df[col].str.strip().str.replace(r'\s+',' ',regex=True)
    for col in ('sensor_type','reported_fault','priority','status','equipment_type'):
        if col in df:
            df[col]=df[col].str.capitalize().replace({'Cnc':'CNC'})
    if table=='sensor_observations':
        f=df.unit=='degF'
        df.loc[f,'value']=(df.loc[f,'value']-32)/1.8
        df.loc[f,'unit']='degC'
    if table=='spare_parts': df['part_name']=df.part_name.str.title().str.replace('Cnc','CNC')
    if table=='inspection_reports': df['observations']=df.observations.str.capitalize()
    return df
