@echo off
title Mahrous Express - Server & Public Link
cd /d "C:\Users\dell\.gemini\antigravity\scratch\shipping-system"

echo ==================================================
echo    Starting Mahrous Express Shipping System...
echo ==================================================

start "Mahrous Express Server" cmd /k "set PORT=4000 && node server/index.js"
timeout /t 2 /nobreak >nul
start "" "http://localhost:4000"

if exist "C:\Users\dell\.gemini\antigravity\scratch\cloudflared.exe" (
  echo.
  echo Starting Cloudflare Public HTTPS Link...
  echo Look for the https://....trycloudflare.com link below!
  echo.
  "C:\Users\dell\.gemini\antigravity\scratch\cloudflared.exe" tunnel --url http://localhost:4000
) else (
  echo Local server running at http://localhost:4000
  pause
)
