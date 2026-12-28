# Plantwise

Local manufacturing maintenance intelligence for a historical simulation, 21 June – 20 December 2026. All operational actions are simulated. No output authorises machinery operation, spending, procurement or staffing.

G. Vignesh Babu · P. Annapurna · M. Yatheesh Chandra

## Application screenshots

### Landing page

![Plantwise landing page with a robotic arm, conveyor and links to the dashboard and PlantBot](docs/screenshots/landing.png)

### Dashboard

![Dashboard showing maintenance priorities, downtime, spare part alerts and machine health across three plants](docs/screenshots/dashboard.png)

### 3D plant layout

![Plant A in the interactive factory view with ten machines and their risk levels](docs/screenshots/plant-layout.png)

Select a machine ID to open its profile. The layout is illustrative. Red indicates high risk, amber indicates medium risk and green indicates low risk.

### PlantBot

![PlantBot identifies high-risk machines by plant and explains how many spare parts are reserved and available](docs/screenshots/plantbot.png)

## Start on this laptop

Open two PowerShell terminals in the project root. Start the backend in the first terminal using the installed Python environment.

```powershell
.\.semantic\Scripts\python.exe -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000
```

Start React in the second terminal.

```powershell
Set-Location frontend
npm.cmd run dev
```

Open [Plantwise login](http://127.0.0.1:5173/login). Keep both terminals open. Press Ctrl+C in each to stop.

The installed project-local Python environment on this laptop is `.semantic`. It inherits existing Python packages and includes ChromaDB and the LangGraph SQLite adapter. For an independent environment on another laptop, copy source and data without virtual environments, private settings, role keys, workflow databases, vector caches or node_modules.

## Clean installation

Use Python 3.11 and Node.js 22.12+ or 24 on Windows. From PowerShell in this folder run

```powershell
python -m venv .venv
.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
Set-Location frontend
npm.cmd ci
Set-Location ..
.\.venv\Scripts\python.exe -m backend.setup_local
```

After setup, follow the two-terminal instructions above with `.venv` in place of `.semantic`. Use one Uvicorn worker and keep both services on loopback.

## Database and data

The supplied database at `database/manufacturing.db` is sufficient. The new API reads it through SQLAlchemy. No import, migration or source writes are necessary. If the database is missing, run `python -m backend.rebuild` from the root to rebuild from temporary copies of raw files using the original cleaning pipeline. The utility refuses to replace an existing database. Keep the original 14 CSV files in data/raw. Restart after changing a source snapshot.

New investigations, tool evidence, audit entries and extracted documents live in `database/workflows.db`. LangGraph checkpoints use the sibling file ending in `.checkpoints.db`. Back up both with the app stopped. Test data uses isolated databases. Document text and questions are stored locally in plain text. Use only on a trusted single-user machine.

## Monthly workflow

1. Sign in as Administrator and open Monthly upload. Download the CSV headers from File names and CSV templates. Choose a month later than the last readings. Use UTF-8, stable unique IDs, ISO dates and IST timestamps with +05:30. Keep the supplied column names and order.
2. Select all 14 CSV files or a ZIP containing them. Include new sensor and environmental observations only. Supply at least one sensor reading. Use a header-only CSV for unchanged tables. Include updated master records and orders with their existing IDs. Existing dated records keep their original dates. Future maintenance schedules are allowed. Use a separate budget ID for each period and one inventory record per plant and part.
3. Validate and preview the added and updated counts. Fix errors in the source files. Publish the same files only after review. The database transaction covers all 14 datasets. Original CSV files and manufacturing.db remain unchanged. Back up operations.db and workflows.db before live use.
4. Open Manager Chat and choose Plan upcoming work. This shows the next 30 days from the last sensor date. Ask “Plan next week” for seven days. Reminders appear inside the app. They cover overdue work, upcoming maintenance, high priorities, missing evidence and active repairs.
5. Review each machine's evidence and constraints. Rules calculate priority and candidate windows. When available, Gemini chooses among allowed review actions for the first ten machines. Other suggestions follow the rules. A proposed window is provisional. Use Investigate evidence for a detailed report. The engineer can draft a repair request, which requires a separate approval.
6. Monthly sensor checks compare the latest valid readings in the last seven days with earlier observations. Temperature, vibration, current and pressure use prior 1st and 99th percentiles. Isolation Forest evaluates paired temperature and vibration against at least 50 prior pairs. Alerts are inspection priorities, not failure probabilities. Verify unusual readings and incomplete coverage with an engineer.

Live operations keeps its own journal. Stock and budget adjustments made there are applied to the published balances. Reconcile overlaps before importing a month containing the same transactions. Automatic reconciliation across these two sources is not provided.

## Live operations

Choose Live operations in the sidebar. Each plant has its own live dashboard. Updates saved here are separate from the historical charts, schedules and investigation approvals. Live indicators on the existing pages and the inbox refresh every ten seconds while open. No equipment is controlled by this software.

1. In demo mode choose Maintenance Engineer, then Add data → Reading. Select M001 at Plant A, enter the measured temperature and vibration, and submit. Only administrators can import files. For imports, download the selected form's CSV template. Use the same headers in a CSV or the active sheet of an XLSX file. Preview before committing. The system uses the time of entry. Upload a maximum of 250 rows (2 MB). Identical records previously uploaded are rejected.
2. Choose Repair and enter the machine, problem, proposed work, priority, estimated cost and downtime. For work without parts, leave the part blank with quantity zero. One active repair per machine. Sign out and change roles to simulate each review.
3. Production confirms stock and records the downtime window. Budget and stock limits are enforced at approval. Open Inbox, expand the request, choose a decision and add notes. The Plant Manager can approve, reject, or request clarification after the checks. Authors cannot approve their own submissions.
4. The engineer assigns an approved job to a plant technician. The technician opens Inbox, starts work and submits total hours, parts, actual cost including materials, readings and an optional JPEG/PNG. An independent engineer verifies new readings. High, unusual or unassessed readings reopen the job. Verification is a record in the simulation only.
5. Available stock and budget begin with the final snapshot. Approval reserves resources. Verification releases the reservation and deducts actual usage. Enter stock counts before live reservations. Avoid recording a repair a second time as an expense. Maintenance Engineering requests budget increases and reviews purchase costs. Production requests and receives purchases.
6. Use Records to view details or correct your own manual readings, inspections, expenses, suppliers or production entries. Administrators can correct eligible rows across roles. Activity lists the latest 200 visible events. Repair evidence stays attached to its request.
7. Ask Chat about “live risk” or “ఈరోజు ఎన్ని మెషీన్లు రిపేర్ అయ్యాయి?” for a current summary. With Gemini enabled, live questions and selected operational values are sent to the configured provider. Set USE_GEMINI=0 to keep questions local.

High means a sensor exceeds its machine's historical 99th percentile. Isolation Forest flags other unusual combinations. Neither result predicts a probability of failure. Newly registered machines with fewer than 50 valid paired historical samples remain unassessed. Their repairs cannot pass automatic reading checks without a baseline.

### Optional employee sign-in

Until you enroll, demo role selection or existing role keys remain active. Back up database/workflows.db before switching. From the project root, run the following once in PowerShell and enter the first administrator ID and password privately.

```powershell
.\.semantic\Scripts\python.exe -m backend.enrol
```

Reload the login page. Sign in as Administrator, then use Live operations → Employees to register staff. Each employee chooses their assigned role and enters their ID and password. Employee mode disables role-only login and X-Access. Plant restrictions apply to live operations. Historical views still follow the original role-based access policy. Existing demo entries remain in the same workflow database. Keep this simulation on localhost.

## Session and approval flow

Open /login or use Sign in on the home page. Choose a role and press Sign in. Technicians also select a roster ID. Sign out from the profile menu to change roles. Sessions are stored in server memory for up to eight hours and end on API restart.

| Role | Starting page | Access |
|---|---|---|
| Administrator | Dashboard | Every page, administrative data API, approvals and settings |
| Plant Manager | Plant Overview | Operational views, engineering reports, budget and approval decisions |
| Maintenance Engineer | AI Investigation | Investigations, maintenance, financial clearance, budgets and expenses |
| Technician | My Tasks | Schedule for the selected technician ID |
| Production Manager | Production Schedule | Production, inventory and purchasing |

All roles have chat, with specialist roles limited to their operational context. Historical views are shared across plants. Managers and engineers share investigation records. The Plant Manager makes final repair decisions. Approval decisions remain simulated.

**Local simulation only.** Before employee enrollment, anyone can select any role, including Administrator, by default. To require role keys set PW_REQUIRE_ROLE_KEYS=1 and configure PW_ADMINISTRATOR, PW_PLANT_MANAGER, PW_MAINTENANCE_ENGINEER, PW_PRODUCTION_MANAGER in the private .env file. Use PW_TECHNICIAN_T001 etc. for individual technicians. Missing keys block sign-in in this mode. Restart the API after changes. Existing X-Access integration keys remain supported. Role keys are not individual employee accounts. Keep the app on localhost.

## AI and retrieval

- Offline mode uses the existing planner, a LangGraph workflow and deterministic evidence summaries. No paid API is required. Enable USE_OLLAMA=1 to let the existing planner also ask a local Ollama service for tool selection with llama3.2:3b. No model is required for calculations.
- For optional hosted tool selection install `backend/hosted.txt` with pip and set HOSTED_MODEL and OPENAI_API_KEY in .env. The question and tool names are then sent to the provider. Leave tracing disabled unless the data owner authorises exporting workflow traces, which may contain stored evidence.
- To enable CPU semantic retrieval in a fresh installation, install `backend/semantic.txt` with pip, then cache the model once with `python -c "from sentence_transformers import SentenceTransformer; SentenceTransformer('sentence-transformers/all-MiniLM-L6-v2',device='cpu')"`. This initial download requires network access. Set SEMANTIC=1. With no setting, a matching default local model cache enables semantic lookup automatically. SEMANTIC=0 selects keyword matching. The Knowledge Base shows the actual retrieval mode. Cold model startup can take time on CPU.
- The original policy and roster notes are classroom examples. No approved manufacturer manuals ship with Plantwise. For a manual supply an exact model, version, section, effective date and source. Only administrators can upload approved references. Draft, retired, future and unverified configuration-specific references are excluded. Uploaded PDF files must contain selectable text. A 5 MB limit applies. Verify citations independently.
- Use `python -m backend.evaluate` to rerun time-split experiments. [Evaluation results](models/evaluation.json) are experimental. No failure probabilities drive priority. Mean past breakdown length is a historical estimate only.

## Verification

Run `python -m pytest tests -q` from the root with backend requirements installed. From frontend run `npm.cmd run build` and `npm.cmd test`. See [test and migration notes](TASKS.md), [architecture](ARCHITECTURE.md) and [API reference](API.md).


## Gemini investigations

Set GEMINI_API_KEY in the root .env and restart FastAPI. Gemini takes priority over Ollama and other providers. Set USE_GEMINI=0 to disable it. GEMINI_MODEL defaults to gemini-flash-lite-latest. Only the backend reads the key. Gemini receives the question, tool names and selected summary facts. Avoid including confidential text in questions. Numerical findings and review decisions stay under local control. Gemini explanations are generated commentary and require verification. Check the execution log for availability or quota errors. Offline rules still produce a report if the provider fails.


## Landing page

The home route / introduces Plantwise. Open /dashboard for the full dashboard or /investigate to ask a question. The home page reads aggregate counts from GET /api/snapshot. Its 3D production cell is an original illustration. Drag to rotate, or focus the canvas and press the left or right arrow. Use the pause button to freeze motion. Reduced-motion preferences pause playback initially. Browsers without WebGL receive the local still frame.

## Learn the pipeline in Jupyter

Open [05_Plantwise_Complete_Walkthrough.ipynb](notebooks/05_Plantwise_Complete_Walkthrough.ipynb) from the project folder in VS Code or Jupyter. The same notebook is available on the Predictive Maintenance page. To install the additional notebook tools in a fresh Python environment, run `python -m pip install -r notebooks/requirements.txt` from Plantwise. Start `python -m jupyterlab` in that folder and select the project kernel. Run cells in order with Shift + Enter or choose Run All.

The walkthrough loads all 14 local CSVs and checks the app database, dashboard calculations and four model evaluations. No Gemini key or running server is required. The combined notebook includes the seven-day interactive workload chart and the original baseline experiment. Set export_reports to True to regenerate reports/dataset_summary.csv and reports/baseline.csv. The separate refresh_app_metrics switch updates models/evaluation.json using the backend evaluator. Leave both switches false for normal exploration. Keep personal notes and secrets out of the downloadable notebook.


## PlantBot

Open /chat or choose Ask Plantwise. Select English, తెలుగు or हिन्दी. The microphone fills an editable question. Voice input enables spoken replies, which you can turn off. Use Listen to replay a message. Browser recognition may use online services. The alternate recording button sends up to 25 seconds to Gemini for transcription. When no matching browser voice exists, Gemini can read the answer. Browser permissions, provider availability and quota affect audio. Questions and limited machine context can go to Gemini. Do not provide secrets. The last 40 turns stay in session storage. New chat clears the thread. High-risk lists come from the local fleet rules and include ties.

Data imports remain available through the local API described in API.md. Administrator, Maintenance Manager and Maintenance Engineer roles can edit. Use Add for new keys and Update for existing keys. Each CSV replaces all fields for its matching ID in Update mode. Use the template with UTF-8 encoding, exact column names, ISO dates and timestamps including the +05:30 offset. Use canonical units degC, mm/s, bar and A. The reporting month applies to the indicated date field. For master records it labels the import. Register machines, suppliers, parts and technicians before dependent records. Each file is validated and committed separately. Check the preview before saving. Files allow up to 25 MB and 150,000 records.

The first confirmed save creates database/operations.db from manufacturing.db. Subsequent changes stay in this working SQLite copy. Back it up with the app stopped. The original CSVs, original database and model training snapshot remain unchanged. Saved changes refresh the operational views and invalidate prior approvals. The latest sensor observation sets the default historical window. Later events appear in date-filtered history once sensor coverage advances. An unscheduled machine needs a maintenance schedule to appear in planning. The availability_as_of_dec20 field remains a dated roster entry. Verify current staffing independently. Imports do not retrain models, update the research notebook or perform real-world transactions.
