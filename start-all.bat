@echo off
cd /d "%~dp0"
echo Starting PulseDispatch AI (dev mode - live reload)...

start "AI Service (FastAPI + LangGraph)" cmd /k "cd /d %~dp0ai-service && venv\Scripts\python -m uvicorn app:app --port 8000 --reload"
start "Frontend (Next.js)" cmd /k "cd /d %~dp0frontend && npm run dev"

echo Waiting for servers to boot...
timeout /t 10 /nobreak >nul
start http://localhost:3000
echo.
echo  Frontend:   http://localhost:3000   (hot reload - changes appear instantly)
echo  AI service: http://localhost:8000/docs (auto-restarts on .py changes)
echo  Keep the two server windows open. Close them to stop.
