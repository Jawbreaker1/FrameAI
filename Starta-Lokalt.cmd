@echo off
setlocal
cd /d "%~dp0"
call FrameAI.cmd starta
if errorlevel 1 pause
