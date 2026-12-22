# Architecture

## Read path

React Router → TanStack Query → Vite same-origin /api proxy → FastAPI → SQLAlchemy → manufacturing.db. TanStack Table handles sorting and pagination locally for small result sets and delegates register queries to FastAPI. Recharts receives aggregate series only. The backend caches small dimension tables, operational rows and bounded series, querying sensor data with the existing equipment and timestamp index. Single-day views use 15-minute buckets. Longer spans use means of valid readings by local calendar day. Date filters affect event history. Health, available stock, staff, risk and scheduled work use the last observed snapshot.

The data layer uses equipment_id to relate schedules, breakdowns, maintenance, production, inspections and sensors. Facility links budgets, inventory, technicians and ambient readings. Part and supplier IDs resolve stock and lead times. The source declares no SQL foreign keys. All fourteen source tables are read. Hardware limits are never inferred. Missing or flagged samples reduce confidence independently of priority.

## Rules

High priority follows overdue work, strictly increasing daily 15:00 temperature and vibration over seven days, or high criticality paired with a repeated reported cause. Either high criticality or recurrence alone gives medium priority. Other machines receive low priority. These are review heuristics. Health uses trend, overdue and data flags. A stable label means no monitored trend or overdue flag and no flagged readings in the recent window.

Planning considers overdue work first, then fleet priority or cost. Candidates must match facility and skill, have certification valid at slot end, fit a shift, be available on the snapshot roster and avoid overlapping existing and proposed bookings. Slots are proposed at 08:00 IST. Production coverage, certification and availability require fresh checks before assignment. Model-compatible reorder counts are informational because specific required parts are unknown. No automatic production reassignment is possible with missing capacity and tooling evidence.

Available stock equals on-hand minus reserved. Alerts include equality at the reorder level. Historical finance totals sum all recorded periods. Plan caps use each facility's closing period allocation minus spend and outstanding commitments as an illustrative envelope. Future periods are unconfirmed. An unfunded overdue request is flagged for management review. This simulation does not claim a globally optimal schedule.

## Investigation and storage

One LangGraph state graph uses the original planner and optional model tool selection. Typed inputs pass through safety screening. LangChain runnables execute whitelisted read tools in a bounded thread pool. Tools have a 45-second deadline, extended to 240 seconds for cold CPU document retrieval. Completions are logged as they arrive. A failed batch retries missing evidence once. Timed-out read-only threads can finish in the background. The report uses structured tool results and deterministic text. The UI polls recorded execution events. Follow-ups carry a parent ID and machine context. Plant and fleet reports label a reference machine for individual detail.

SQLite checkpoints are keyed by investigation ID. The startup hook resumes interrupted runs with unchanged evidence. A separate transaction records review decisions with state and version checks. Evidence version incorporates the local source file metadata, uploaded document metadata and EVIDENCE_VERSION. Increment EVIDENCE_VERSION after changing rules, built-in notes, models or remote source data. Immutable operational history and the writable review store have separate lifecycles.

Document handling extracts text and stores 900-character overlapping passages with page and section references. Applicability and effective date filtering happen before embedding retrieval. Latest effective versions are selected within a source, kind and section. Multiple manuals require human conflict resolution. No document is executed or treated as model instructions.

## Portability and evaluation

SOURCE_URL can select another SQLAlchemy source with the same tables and ISO text timestamps. PostgreSQL needs a separately installed driver, schema migration and compatibility testing. Workflow persistence, rebuild and research scripts currently use SQLite. This is a local simulation architecture.

The seven-day forecast target uses future breakdowns only as labels. Train through 24 August, omit 25–31 August, test 1 September through 13 December. Training-only imputation and past-looking features prevent label overlap at the split. The supplied logistic baseline and additional CPU forests failed to establish useful discrimination or a downtime improvement. Holdout windows overlap within each split. No operational validation is implied.

