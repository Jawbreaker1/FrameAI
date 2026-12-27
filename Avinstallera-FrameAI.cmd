@echo off
setlocal
cd /d "%~dp0"
call FrameAI.cmd avinstallera
if errorlevel 1 echo Avinstallationen kunde inte verifieras. Se AVINSTALLERA.md.
call FrameAI.cmd status
pause
