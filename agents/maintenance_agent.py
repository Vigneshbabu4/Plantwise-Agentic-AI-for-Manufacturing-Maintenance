import re,json,urllib.request,sqlite3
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
    if s.get('model'):
        try:
            body=json.dumps(dict(model='llama3.2:3b',stream=False,format='json',options={'temperature':0,'num_predict':80},
                prompt='Select relevant tools from Sensors, History, Parts, Planning, Documents. Return JSON {"tools":["History"]} or other valid list for this question: '+q)).encode()
            req=urllib.request.Request('http://127.0.0.1:11434/api/generate',body,{'Content-Type':'application/json'})
            with urllib.request.urlopen(req,timeout=25) as f:
                names=json.loads(json.load(f)['response'])['tools']
            valid=[k for k in tools if k in names]
            if not valid: raise ValueError()
            picks=list(dict.fromkeys(picks+valid))
            mode='Ollama + rules'
        except Exception:
            mode='Offline fallback · local model unavailable or invalid output'
    if not picks or re.search('full|investigat|overall',q):picks=list(tools)
    return dict(mode=mode,pending=picks,results={})

