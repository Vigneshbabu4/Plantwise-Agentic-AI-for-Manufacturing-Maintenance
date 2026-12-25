import re,json,sqlite3
from typing import TypedDict



class Case(TypedDict,total=False):
    machine:str
    question:str
    model:bool
    mode:str
    pending:list
    results:dict

tools={'Sensors':'hot|heat|temperat|vibrat|trend|reading|sensor|pressure|workload',
       'History':'recurr|repeated|downtime|history|repair|failure|breakdown|noise|leak',
       'Parts':'part|bearing|stock|inventor|supplier|procure',
       'Planning':'budget|cost|technician|assign|inspect|schedule|shift|available|who',
       'Documents':'manual|polic|limit|procedure|guidance'}

def plan(s):
    q=s['question'].lower()
    if re.search('bypass|interlock|override|safe to run|shut down|start machine',q):
        return dict(mode='Restricted',pending=[],results={'Review':'No machinery control or operating clearance. Refer the request to an authorised engineer.'})
    picks=[k for k,v in tools.items() if re.search(v,q)]
    mode='Offline rules'
    if not picks or re.search('full|investigat|overall',q):picks=list(tools)
    return dict(mode=mode,pending=picks,results={})

