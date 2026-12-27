@echo off
setlocal
cd /d "%~dp0"
node --input-type=module -e "import {sshArgs} from './frame/peer.mjs'; try {sshArgs()} catch {process.exitCode=1}"
if errorlevel 1 (
  echo Ange FRAMEAI_SSH_CONFIG med den redan verifierade SSH-konfigurationen.
  exit /b 1
)
if /I "%~1"=="test" (
  node test/browser.mjs framecheck
) else (
  node server.mjs --frame
)
