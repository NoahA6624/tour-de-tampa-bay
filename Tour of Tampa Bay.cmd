@echo off
rem Double-click to ride. Keeps this window open while the app runs; close it to stop.
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js is needed: https://nodejs.org & pause & exit /b 1)
if not exist node_modules call npm install || (pause & exit /b 1)
rem Already running in another window? Then only open the page.
(curl -s -m 3 http://localhost:5199/ 2>nul) | findstr /c:"Tour of Tampa Bay" >nul && goto running
rem Bluetooth needs Chrome or Edge, so open one of those rather than the default browser.
start "" /b cmd /c "ping -n 9 127.0.0.1 >nul & (start chrome http://localhost:5199 || start msedge http://localhost:5199)"
call npm start
pause
exit /b
:running
echo The game is already running, so this just opens it.
echo After an update, close the other window first and start again.
start chrome http://localhost:5199 || start msedge http://localhost:5199
ping -n 6 127.0.0.1 >nul
exit /b 0
