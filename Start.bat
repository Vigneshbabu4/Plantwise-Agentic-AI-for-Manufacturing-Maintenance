@echo off
setlocal
cd /d "%~dp0"
set "PYTHONUTF8=1"
set "PY=python"
if exist ".venv\Scripts\python.exe" set "PY=.venv\Scripts\python.exe"
if exist ".semantic\Scripts\python.exe" set "PY=.semantic\Scripts\python.exe"
if not exist "database\manufacturing.db" (
 echo Restore manufacturing.db or see README.md for isolated rebuild.
 pause
 exit /b 1
)
if not exist "frontend\node_modules\.bin\vite.cmd" (
 pushd frontend
 call npm.cmd ci
 if errorlevel 1 exit /b 1
 popd
)
"%PY%" -m backend.setup_local
if errorlevel 1 exit /b 1
start "Plantwise API" "%PY%" -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000
"%PY%" -m backend.wait_api
if errorlevel 1 exit /b 1
cd frontend
call npm.cmd run dev -- --open
pause

