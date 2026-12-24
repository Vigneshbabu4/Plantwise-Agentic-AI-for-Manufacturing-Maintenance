# Plantwise HTTP API

The interactive [Swagger UI](http://127.0.0.1:8000/docs) and [OpenAPI schema](http://127.0.0.1:8000/openapi.json) are served by FastAPI. Use /api as the prefix. Times in the source carry +05:30. Audit timestamps use UTC. Financial values are INR.

| Method and path | Purpose |
|---|---|
| GET /plants, /dashboard/summary | Snapshot dates, facilities, KPIs, trends and queues |
| GET /machines, /machines/{mid}, /machines/{mid}/risk | Register and rule-based machine profile |
| GET /machines/{mid}/sensors, /maintenance, /breakdowns, /inspections under the same machine | Sensor buckets and historical rows |
| GET /technicians, /inventory, /orders, /budgets, /production, /maintenance/schedules | Paged operational registers |
| GET /finance, /planning, /recurring, /failures, /models, /data-quality | Rollups, scenarios, failure analysis and evaluation |
| POST /investigations | JSON with machine, question and optional parent investigation ID. Returns 202 with id |
| GET /investigations/{id}, /investigations/{id}/events | Current report and execution log |
| GET /knowledge, POST /knowledge/upload, POST /knowledge/search | List metadata, submit multipart reference, search with machine and question |
| GET /profile, /approvals | Session role, requests and audit history |
| POST /approvals/{id}/{action} | submit, approve, reject, revise or escalate with JSON reviewer, reason and version from request |
| GET /reports, /export/{kind}.{fmt} | History and downloadable reports |

Use plant=PA, PB or PC. Inclusive start and end are ISO dates. For registers use page starting at 1, size from 1 to 100, q, sort and desc. Inventory also accepts qmodel. Registers return items and total. Planning accepts optional integer cap and strategy of priority or economy. Supply X-Access with the local role key for privileged requests. A stale or duplicate transition returns 409. Invalid input returns 422. Unknown machines return 404.

For export choose pdf or csv and one of investigation, health, risk, recurring, downtime, expenditure, technicians, shortages or management. Supply id for investigation. Other exports use full snapshot periods with optional plant filtering.

```powershell
$api = 'http://127.0.0.1:8000/api'
Invoke-RestMethod "$api/auth/login" -Method Post -ContentType 'application/json' -Body '{"role":"Maintenance Engineer"}' -SessionVariable session
Invoke-RestMethod -WebSession $session "$api/dashboard/summary?plant=PA"
$case = Invoke-RestMethod -WebSession $session "$api/investigations" -Method Post -ContentType 'application/json' -Body '{"machine":"M001","question":"Why is vibration increasing?"}'
Invoke-RestMethod -WebSession $session "$api/investigations/$($case.id)"
```

GET /api/snapshot supplies counts of machines, sensors, observations and plants, the historical date range and project team for the landing page.
GET /api/notebooks/walkthrough downloads the fixed Plantwise Jupyter walkthrough from the project notebooks folder.

Manager chat uses POST /api/chat with text, language (te-IN, hi-IN or en-IN), optional machine, plant and previous messages. POST /api/chat/transcribe accepts a multipart audio file and language. POST /api/chat/speak takes JSON text and language and returns WAV.
GET /api/updates lists available schemas, permissions and upload history. GET /api/updates/{table}/template returns the CSV header. POST /api/updates/{table} takes multipart file, month (YYYY-MM), mode (add or update) and apply (false for preview, true for commit).


## Session access

GET /api/auth/session lists the roles and the current session. POST /api/auth/login accepts role, optional technician ID in technician and optional key. A successful response sets an eight-hour HTTP-only session cookie. POST /api/auth/logout invalidates it. GET /api/auth/tasks returns the selected technician's schedule or all schedules for administrators. Operational routes require a session or a valid integration key. Only administrators can access /api/updates. Direct role selection is a local simulation feature. See README for key mode.

## Monthly plan

Administrator sessions can POST /api/updates/monthly/release with month and repeated files fields for 14 CSVs or one ZIP. Resend the same payload with confirm set to the preview token to publish. The token changes with the database version and file contents.

GET /api/chat/reminders returns the maintenance queue for the latest published readings and open repair requests. POST /api/chat with a planning question adds constrained Gemini suggestions if available. Administrator, Plant Manager and Maintenance Engineer have access. No approval or scheduling action is performed by chat.
