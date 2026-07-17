@echo off
title JeevanSetu - WhatsApp SOS Bridge
cd /d "%~dp0whatsapp-bridge"
if not exist node_modules (
  echo Installing WhatsApp bridge - first run only, takes 2-3 minutes...
  call npm install
)
echo.
echo ================================================================
echo  FIRST RUN: a QR code appears below.
echo  On the SENDER phone: WhatsApp ^> Settings ^> Linked devices
echo  ^> Link a device ^> scan the QR.
echo  After "READY" appears once, it stays linked - next runs are instant.
echo ================================================================
echo.
node index.js
pause
