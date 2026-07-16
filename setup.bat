@echo off
setlocal
cd /d "%~dp0"
echo ============================================
echo  AAIPS1 - One-time setup
echo ============================================

echo.
echo [1/4] Installing frontend dependencies...
cd frontend
call npm install --no-audit --no-fund || goto :error

echo.
echo [2/4] Setting up database (Neon)...
call npx prisma generate || goto :error
call npx prisma db push || goto :error
call npm run db:seed || goto :error

echo.
echo [3/4] Creating Python virtual environment for LangGraph...
cd ..\ai-service
python -m venv venv || goto :error

echo.
echo [4/4] Installing AI service dependencies...
call venv\Scripts\pip install -r requirements.txt || goto :error

echo.
echo ============================================
echo  Setup complete! Run start-all.bat next.
echo ============================================
pause
exit /b 0

:error
echo.
echo Setup failed - see the error above. Make sure Node.js 18+ and Python 3.10+ are installed.
pause
exit /b 1
