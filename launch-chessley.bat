@echo off
setlocal
title Chessley - Local Chess Game Analyzer
cd /d "%~dp0"

echo.
echo  =============================================
echo   Chessley (Local-First Stockfish 19 Analyzer)
echo  =============================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js was not found in PATH.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo [SETUP] Installing dependencies...
  call npm.cmd install
  if errorlevel 1 (
    echo [ERROR] npm install failed.
    pause
    exit /b 1
  )
)

if not exist ".next\BUILD_ID" (
  echo [BUILD] Building production app for offline speed...
  call npm.cmd run build
  if errorlevel 1 (
    echo [ERROR] Production build failed.
    pause
    exit /b 1
  )
)

echo [START] Launching Chessley on http://localhost:3000 ...
echo         Press Ctrl+C in this window to stop the server cleanly.
echo.

start "" cmd /c "timeout /t 2 /nobreak >nul && start http://localhost:3000"
call npm.cmd run start -- -p 3000
endlocal
