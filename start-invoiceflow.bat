@echo off
title InvoiceFlow UI
cd /d "%~dp0"

where node >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Node.js is not installed or not in PATH.
    pause
    exit /b 1
)

if not exist "node_modules" (
    echo Installing dependencies...
    call npm install
    if errorlevel 1 (
        echo [ERROR] npm install failed.
        pause
        exit /b 1
    )
)

echo Starting InvoiceFlow UI...
echo Press Ctrl+C to stop the server.
call npm run dev -- --open

if errorlevel 1 (
    echo [ERROR] Server stopped with an error.
    pause
)
