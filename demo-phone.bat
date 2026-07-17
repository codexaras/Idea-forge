@echo off
title JeevanSetu - Phone Tunnel (PERMANENT address)
echo ============================================================
echo  JeevanSetu - PHONE DEMO (permanent app address)
echo ============================================================
echo.
echo  App address (NEVER changes, installed apps keep working):
echo.
echo     https://poppied-joseph-semilyric.ngrok-free.dev
echo.
echo  1. Make sure start-all.bat is already running (both servers).
echo  2. Open the address above in CHROME on the phone.
echo     - First visit: tap "Visit Site" on the ngrok notice (one time).
echo  3. Chrome menu (3 dots)  -^>  "Install and create shortcut".
echo     iPhone: Safari -^> Share -^> "Add to Home Screen".
echo  4. Launch "JeevanSetu" from the home screen like an app.
echo     Allow MICROPHONE + LOCATION + NOTIFICATIONS when asked.
echo ------------------------------------------------------------
ngrok http --url=poppied-joseph-semilyric.ngrok-free.dev 3000
if errorlevel 1 (
  echo.
  echo  If it failed with an auth error, run once:
  echo    ngrok config add-authtoken YOUR_TOKEN_FROM_dashboard.ngrok.com
  echo  then run demo-phone.bat again.
  pause
)
