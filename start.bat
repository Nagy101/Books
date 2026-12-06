@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js was not found. Install Node.js 20 or newer, then reopen this file.
  pause
  exit /b 1
)
if not exist "node_modules\express\package.json" (
  echo Installing the project packages...
  call npm install
  if errorlevel 1 (
    echo Package installation failed. Check your internet connection and try again.
    pause
    exit /b 1
  )
)
echo Starting Paper and Co. at http://localhost:3000
call npm start
pause
