@echo off
setlocal
echo ============================================
echo   OpenCopy Windows Installer Builder (MIT)
echo ============================================
echo.

where node >nul 2>nul
if %errorlevel% neq 0 (
  echo [ERROR] Node.js is not installed. Download LTS from https://nodejs.org/
  pause
  exit /b 1
)

echo [1/4] Installing web dependencies...
call npm install
if %errorlevel% neq 0 goto :error

echo [2/4] Building OpenCopy production bundle...
call npm run build
if %errorlevel% neq 0 goto :error

echo [3/4] Installing Electron and electron-builder locally...
call npm install --no-save electron electron-builder
if %errorlevel% neq 0 goto :error

echo [4/4] Packaging OpenCopy-Setup.exe...
call npx electron-builder --win --config electron-builder.json
if %errorlevel% neq 0 goto :error

echo.
echo [SUCCESS] Your installer is ready inside the "release\" folder!
echo Double-click OpenCopy-Setup-*.exe to install OpenCopy and add
echo "Copy with OpenCopy" to your Windows Explorer right-click menu.
echo.
pause
exit /b 0

:error
echo.
echo [FAILED] Build encountered an error. Review the output above.
pause
exit /b 1
