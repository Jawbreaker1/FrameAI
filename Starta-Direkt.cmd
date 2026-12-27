@echo off
setlocal
cd /d "%~dp0"
call FrameAI.cmd direkt
if errorlevel 1 pause
