@echo off
setlocal
cd /d "%~dp0"
title FrameAI - Logga in med ChatGPT pa Steam Frame
echo Steam Frame - vanlig ChatGPT-inloggning
echo Oppna OpenAI-lanken som visas nedan i din webblasare pa datorn.
echo Ctrl-klicka pa lanken eller kopiera hela adressen till webblasaren.
echo Lamna fonstret oppet tills du ar klar. Dela inte adressen med andra.
node frame/browser-login.mjs
if errorlevel 1 (
  echo Inloggningen avbrots eller misslyckades. Kontrollera att inget annat forsok pagar.
) else (
  echo Kontrollerar kontotypen pa din Frame...
  call FrameAI.cmd kontroll
)
pause
