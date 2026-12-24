@echo off
setlocal
title PLAYCAST Living Room Party Console
cd /d "%~dp0"

echo.
echo  =========================================================
echo       PLAYCAST - Living Room TV Party Console (2-8P)
echo  =========================================================
echo.

if not exist "dist\client\index.html" (
  echo  Building production bundle first...
  call npm run build
  if errorlevel 1 (
    echo  Build failed! Please ensure Node.js is installed.
    pause
    exit /b 1
  )
)

echo  Starting PLAYCAST server on http://localhost:3000 ...
echo  Opening TV Host screen in your browser...
start "" cmd /c "timeout /t 2 /nobreak >nul && start http://localhost:3000"

node dist/server/server/index.js
pause
