@echo off
cd /d "%~dp0"
node scripts\watch.mjs
if errorlevel 1 pause
