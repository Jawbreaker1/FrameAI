#!/usr/bin/env python3
"""Entry point on SteamOS. All mutable app data is confined to this installation."""
import fcntl, os, resource, signal, subprocess, sys, time, urllib.request
from pathlib import Path

root=Path(__file__).resolve().parent
os.chdir(root)
os.umask(0o077)
resource.setrlimit(resource.RLIMIT_CORE,(0,0))
guard=open(root/'.lock','a')
try:
    fcntl.flock(guard,fcntl.LOCK_EX|fcntl.LOCK_NB)
except BlockingIOError:
    raise SystemExit('FrameAI is already running.')
for name in ['config','cache','data','state','codex-home','tmp']:
    (root/name).mkdir(mode=0o700,exist_ok=True)
env={k:v for k,v in os.environ.items() if not k.startswith(('OPENAI_', 'AZURE_OPENAI_','CODEX_'))}
# Launch Program passes Steam's FFmpeg libraries to desktop apps. Qt WebEngine
# requires the SteamOS libraries. Preserve the display, sound and session settings.
for name in ('LD_LIBRARY_PATH','LD_PRELOAD'):
    env.pop(name,None)
env.update(HOME=str(root),PATH=str(root)+':'+env['PATH'],LANG='C.UTF-8',
           TMPDIR=str(root/'tmp'),XDG_CONFIG_HOME=str(root/'config'),XDG_DATA_HOME=str(root/'data'),
           XDG_STATE_HOME=str(root/'state'),XDG_CACHE_HOME=str(root/'cache'),CODEX_HOME=str(root/'codex-home'))
env.setdefault('DISPLAY',':0')
# Keep the private WebEngine page responsive under SteamVR's dashboard.
env['QTWEBENGINE_CHROMIUM_FLAGS']='--disable-background-timer-throttling --disable-renderer-backgrounding'
action=sys.argv[1] if len(sys.argv)>1 else 'start'
def run(*cmd):
    return subprocess.run(cmd,env=env,pass_fds=(guard.fileno(),)).returncode
if action=='check':
    sys.exit(run('./node','frame/probe.mjs'))
if action=='login':
    sys.exit(run('./codex','login','--device-auth','-c','forced_login_method="chatgpt"','-c','cli_auth_credentials_store="file"'))
if action=='logout':
    sys.exit(run('./codex','logout','-c','cli_auth_credentials_store="file"'))
if action not in ('start','smoke'): raise SystemExit('Unknown command')
if action=='start' and run('./codex','login','status'):
    raise SystemExit('Logga in med FrameAI.cmd logga-in')
def leave(*_):
    raise SystemExit(0)
for sig in (signal.SIGTERM,signal.SIGHUP,signal.SIGINT):
    signal.signal(sig,leave)
api=subprocess.Popen(['./node','frame/local.mjs'],env=env,stdout=subprocess.PIPE,text=True)
qt=None
try:
    if api.stdout.readline().strip()!='FRAMEAI_READY':
        raise SystemExit('Server startup failed')
    if action=='smoke':
        page=urllib.request.urlopen('http://127.0.0.1:8765/',timeout=4).read()
        if b'data-device="standalone"' not in page: raise SystemExit('Page failed')
        print('Standalone loopback OK')
    else:
        qt=subprocess.Popen(['qml6','-name','frameai','-qwindowicon',str(root/'frameai.png'),'frame/FrameAI.qml'],env=env)
        while qt.poll() is None and api.poll() is None:
            time.sleep(.25)
finally:
    for child in (qt,api):
        if child and child.poll() is None:
            child.terminate()
            try: child.wait(timeout=6)
            except subprocess.TimeoutExpired:
                child.kill()
                child.wait()
