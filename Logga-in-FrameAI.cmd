@echo off
setlocal
cd /d "%~dp0"
echo Steam Frame - Codex med ChatGPT
echo Godkann enhetskoden endast pa OpenAI:s inloggningssida.
echo Dela aldrig koden i chatten. Lamna fonstret oppet tills du ar klar.
call FrameAI.cmd logga-in
if errorlevel 1 (
  echo Inloggningen avbrots eller misslyckades. Se README.md.
) else (
  echo Kontrollerar kontotypen pa din Frame...
  call FrameAI.cmd kontroll
)
pause
