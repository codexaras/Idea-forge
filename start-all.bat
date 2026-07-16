@echo off
cd /d "%~dp0"
echo ============================================
echo  PulseDispatch AI - auto start (dev mode)
echo ============================================

echo [1/3] Syncing frontend (deps + database schema)...
cd frontend
if not exist node_modules call npm install --no-audit --no-fund
call npx prisma generate
call npx prisma db push --accept-data-loss
cd ..

echo [2/3] Syncing AI service (venv + deps)...
cd ai-service
if not exist venv python -m venv venv
venv\Scripts\python -m pip install -q -r requirements.txt
cd ..

echo [3/3] Starting servers with live reload...
start "AI Service (FastAPI + LangGraph)" cmd /k "cd /d %~dp0ai-service && venv\Scripts\python -m uvicorn app:app --port 8000 --reload"
start "Frontend (Next.js)" cmd /k "cd /d %~dp0frontend && npm run dev"

timeout /t 10 /nobreak >nul
start http://localhost:3000
echo.
echo  Frontend:   http://localhost:3000   (hot reload - saves appear instantly)
echo  AI service: http://localhost:8000/docs (auto-restarts on .py saves)
echo  Schema/deps are synced automatically on every launch.
