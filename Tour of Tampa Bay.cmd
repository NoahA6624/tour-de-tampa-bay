@echo off
rem Double-click to ride. Keeps this window open while the app runs; close it to stop.
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js is needed: https://nodejs.org & pause & exit /b 1)
if not exist node_modules call npm install || (pause & exit /b 1)
rem Bluetooth needs Chrome or Edge, so open one of those rather than the default browser.
start "" /b cmd /c "ping -n 4 127.0.0.1 >nul & (start chrome http://localhost:5199 || start msedge http://localhost:5199)"
call npm run dev
pause
