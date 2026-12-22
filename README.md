# Plantwise

Local manufacturing maintenance intelligence for a historical simulation, 21 June – 20 December 2026. All operational actions are simulated. No output authorises machinery operation, spending, procurement or staffing.

G. Vignesh Babu · P. Annapurna · M. Yatheesh Chandra

## Start on this laptop

Double-click **Start.bat** in the project root. It starts FastAPI on [port 8000](http://127.0.0.1:8000/docs), waits for the data service and opens React at [port 5173](http://127.0.0.1:5173). Close both terminal windows to stop the servers.

The installed project-local Python environment on this laptop is `.semantic`. It inherits existing Python packages and includes ChromaDB and the LangGraph SQLite adapter. The launcher prefers it when present. For an independent environment on another laptop, copy source and data without virtual environments, private settings, role keys, workflow databases, vector caches or node_modules.

## Clean installation

Use Python 3.11 and Node.js 22.12+ or 24 on Windows. From PowerShell in this folder run

```powershell
python -m venv .venv
.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
Set-Location frontend
npm.cmd ci
Set-Location ..
.\Start.bat
```

If running services manually, run `python -m backend.setup_local` once, then `python -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000` in the project root. Run `npm.cmd run dev` from frontend in another terminal. Use your selected Python environment for every command. One Uvicorn worker only. Keep both services on loopback.

## Database and data

The supplied database at `database/manufacturing.db` is sufficient. The new API reads it through SQLAlchemy. No import, migration or source writes are necessary. If the database is missing, run `python -m backend.rebuild` from the root to rebuild from temporary copies of raw files using the original cleaning pipeline. The utility refuses to replace an existing database. Keep the original 14 CSV files in data/raw. Restart after changing a source snapshot.

New investigations, tool evidence, audit entries and extracted documents live in `database/workflows.db`. LangGraph checkpoints use the sibling file ending in `.checkpoints.db`. Back up both with the app stopped. Test data uses isolated databases. Document text and questions are stored locally in plain text. Use only on a trusted single-user machine.

## Session and approval flow

Start.bat generates random local reviewer keys in `database/roles.env` on first launch. Keep that file private. The default session is a Maintenance Engineer. To change roles, enter the value after the equals sign for the desired role in Settings. The key lives in session storage. Submit an investigation draft from Approval Centre with a reviewer name and reason. A Maintenance Manager or Administrator can approve, reject, request revision or escalate. Production Supervisor and Procurement Reviewer may escalate or request revision. A revision needs a new investigation. Review decisions only record a simulation. Changing source evidence invalidates old reviews on the next review or report check.

These are shared local role keys. Names are self-reported, and read APIs are accessible locally. This design requires real authentication and access controls before any shared deployment. Setting PW_MAINTENANCE_ENGINEER also restricts the default session to viewing. Settings from the existing .env override roles.env. See [.env.example](.env.example). Avoid sharing API keys or role keys with other users.

## AI and retrieval

- Offline mode uses the existing planner, a LangGraph workflow and deterministic evidence summaries. No paid API is required. Enable USE_OLLAMA=1 to let the existing planner also ask a local Ollama service for tool selection with llama3.2:3b. No model is required for calculations.
- For optional hosted tool selection install `backend/hosted.txt` with pip and set HOSTED_MODEL and OPENAI_API_KEY in .env. The question and tool names are then sent to the provider. Leave tracing disabled unless the data owner authorises exporting workflow traces, which may contain stored evidence.
- To enable CPU semantic retrieval in a fresh installation, install `backend/semantic.txt` with pip, then cache the model once with `python -c "from sentence_transformers import SentenceTransformer; SentenceTransformer('sentence-transformers/all-MiniLM-L6-v2',device='cpu')"`. This initial download requires network access. Set SEMANTIC=1. With no setting, a matching default local model cache enables semantic lookup automatically. SEMANTIC=0 selects keyword matching. The Knowledge Base shows the actual retrieval mode. Cold model startup can take time on CPU.
- The original policy and roster notes are classroom examples. No approved manufacturer manuals ship with Plantwise. For a manual supply an exact model, version, section, effective date and source. Only administrators can upload approved references. Draft, retired, future and unverified configuration-specific references are excluded. Uploaded PDF files must contain selectable text. A 5 MB limit applies. Verify citations independently.
- Use `python -m backend.evaluate` to rerun time-split experiments. [Evaluation results](models/evaluation.json) are experimental. No failure probabilities drive priority. Mean past breakdown length is a historical estimate only.

## Verification

Run `python -m pytest tests -q` from the root with backend requirements installed. From frontend run `npm.cmd run build`, `npm.cmd test` and `node_modules\.bin\playwright.cmd test`. Playwright uses installed Edge and starts isolated servers on 5174 and 8011. Ensure the selected Python is on PATH. See [test and migration notes](TASKS.md), [architecture](ARCHITECTURE.md) and [API reference](API.md).


## Gemini investigations

Set GEMINI_API_KEY in the root .env and restart FastAPI. Gemini takes priority over Ollama and other providers. Set USE_GEMINI=0 to disable it. GEMINI_MODEL defaults to gemini-flash-lite-latest. Only the backend reads the key. Gemini receives the question, tool names and selected summary facts. Avoid including confidential text in questions. Numerical findings and review decisions stay under local control. Gemini explanations are generated commentary and require verification. Check the execution log for availability or quota errors. Offline rules still produce a report if the provider fails.


## Landing page

The home route / introduces Plantwise. Open /dashboard for the full dashboard or /investigate to ask a question. The home page reads aggregate counts from GET /api/snapshot. Its 3D production cell is an original illustration. Drag to rotate, or focus the canvas and press the left or right arrow. Use the pause button to freeze motion. Reduced-motion preferences pause playback initially. Browsers without WebGL receive the local still frame.

## Learn the pipeline in Jupyter

Open [05_Plantwise_Complete_Walkthrough.ipynb](notebooks/05_Plantwise_Complete_Walkthrough.ipynb) from the project folder in VS Code or Jupyter. The same notebook is available on the Predictive Maintenance page. To install the additional notebook tools in a fresh Python environment, run `python -m pip install -r notebooks/requirements.txt` from Plantwise. Start `python -m jupyterlab` in that folder and select the project kernel. Run cells in order with Shift + Enter or choose Run All.

The walkthrough loads all 14 local CSVs and checks the app database, dashboard calculations and four model evaluations. No Gemini key or running server is required. The combined notebook includes the seven-day interactive workload chart and the original baseline experiment. Set export_reports to True to regenerate reports/dataset_summary.csv and reports/baseline.csv. The separate refresh_app_metrics switch updates models/evaluation.json using the backend evaluator. Leave both switches false for normal exploration. Keep personal notes and secrets out of the downloadable notebook.


## Manager Chat

Open /chat or choose Ask Plantwise. Select English, తెలుగు or हिन्दी. The microphone fills an editable question. Voice input enables spoken replies, which you can turn off. Use Listen to replay a message. Browser recognition may use online services. The alternate recording button sends up to 25 seconds to Gemini for transcription. When no matching browser voice exists, Gemini can read the answer. Browser permissions, provider availability and quota affect audio. Questions and limited machine context can go to Gemini. Do not provide secrets. The last 40 turns stay in session storage. New chat clears the thread. High-risk lists come from the local fleet rules and include ties.

Data imports remain available through the local API described in API.md. Administrator, Maintenance Manager and Maintenance Engineer roles can edit. Use Add for new keys and Update for existing keys. Each CSV replaces all fields for its matching ID in Update mode. Use the template with UTF-8 encoding, exact column names, ISO dates and timestamps including the +05:30 offset. Use canonical units degC, mm/s, bar and A. The reporting month applies to the indicated date field. For master records it labels the import. Register machines, suppliers, parts and technicians before dependent records. Each file is validated and committed separately. Check the preview before saving. Files allow up to 25 MB and 150,000 records.

The first confirmed save creates database/operations.db from manufacturing.db. Subsequent changes stay in this working SQLite copy. Back it up with the app stopped. The original CSVs, original database and model training snapshot remain unchanged. Saved changes refresh the operational views and invalidate prior approvals. The latest sensor observation sets the default historical window. Later events appear in date-filtered history once sensor coverage advances. An unscheduled machine needs a maintenance schedule to appear in planning. The availability_as_of_dec20 field remains a dated roster entry. Verify current staffing independently. Imports do not retrain models, update the research notebook or perform real-world transactions.
