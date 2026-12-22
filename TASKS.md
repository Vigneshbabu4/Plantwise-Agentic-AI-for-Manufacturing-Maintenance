# Plantwise migration
1. Verified raw and processed headers, counts, SQLite schema, source and notebook workflows. 538124 raw / 538118 cleaned. No declared foreign keys. Sensor quality exceptions retained.
2. FastAPI import and npm dependency tree verified.
3. API smoke passed. Machine count 30, sensor endpoint 200, summed breakdown hours 418.
4. Dashboard, profiles, shared charts and tables typechecked. Browser integration pending.
5. Reproduced AUC 0.51159 and ran isolation forest and both forests. No useful predictive advantage. See models/evaluation.json.
6. Tested planning with INR 300000 and reconciled remaining INR 1526900. Future production and funding unverified.
7. M001 vibration run returned evidence and summary. CLI output requires UTF-8.
8. Verified local MiniLM 384-dimensional embeddings and Chroma citation retrieval. Missing manual correctly flagged.
9. Management PDF rendered, approvals schema loaded. Transition tests pending.

10. Final regression run, 21 December 2026

- Python 3.11.9 with project-local .semantic environment. 27 tests passed in 43.53 seconds, including 14 parametrised tools, resource, API, workflow, export and checkpoint recovery tests.
- TypeScript and Vite production build passed. The main bundle is approximately 987 kB before gzip, 296 kB compressed. Bundler warnings include third-party client directives and chunk size.
- Vitest and React Testing Library passed one rendering test.
- Playwright passed one multi-step Edge workflow. Verified dashboard totals, plant filter, M001 search, sensor tab retention after date change, compatible part listing, investigation, report download, simulated review submission, all sidebar routes and 390-pixel mobile navigation. Browser test uses offline routing and keyword retrieval. It does not exercise every form or individual decision branch.
- The Windows launcher generated private role keys and started both localhost services. The frontend proxy returned 30 machines, 8 attention flags, 7 high priority, 1 overdue, 418 hours, INR 558100 spend, 2 available technicians and 82 reorder alerts.
- Manual local MiniLM and ChromaDB smoke check returned the synthetic review citation. Tested Markdown upload and model applicability in pytest. PDF extraction, hosted tools, live Ollama, LangSmith, clean-machine installation, rebuilding a missing source and PostgreSQL have not been verified end to end.
- Do not use these historical results for operating clearance. No validated operational predictive model or approved equipment manual is included.
- Live proxy verification returned Chroma and MiniLM. Cold CPU startup exceeded 90 seconds. Extended document deadline to 240 seconds and changed completion logging to report each result as it arrives. Re-ran full Python suite, 27 passed in 18.57 seconds. Restart FastAPI to load these final two changes in an already running session.

Consolidated the five project notebooks into the existing walkthrough. Verified 89 cells including 53 executed code cells, source and processed data checks, interactive EDA, four model comparisons, baseline reproduction and the local download endpoint.
