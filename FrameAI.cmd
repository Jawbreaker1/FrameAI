@echo off
setlocal
cd /d "%~dp0"
if /I "%~1"=="avinstallera" (
  echo FrameAI och dess lokala inloggning tas bort enbart pa Steam Frame.
  echo Stang FrameAI pa headsetet innan du fortsatter.
  choice /C JN /N /M "Ta bort FrameAI fran headsetet? [J/N] "
  if errorlevel 2 exit /b 0
  if not errorlevel 1 exit /b 1
)
node frame/run.mjs "%~1"
exit /b %errorlevel%
