@echo off
cd /d "%~dp0"
echo Starting AAIPS1 - AI Ambulance Dispatch...

start "AAIPS1 AI Service (FastAPI + LangGraph)" cmd /k "cd /d %~dp0ai-service && venv\Scripts\uvicorn app:app --host 0.0.0.0 --port 8000"
start "AAIPS1 Frontend (Next.js)" cmd /k "cd /d %~dp0frontend && npm run dev"

echo Waiting for servers to boot...
timeout /t 10 /nobreak >nul
start http://localhost:3000
echo.
echo  Frontend:   http://localhost:3000
echo  AI service: http://localhost:8000/docs
echo  Close the two server windows to stop.
