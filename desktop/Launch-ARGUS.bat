@echo off
title ARGUS — Live PLC Supervisor
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0Launch-Electron.ps1"
if errorlevel 1 pause
