"""Parent of the short-lived Qt peer on Frame. Standard input is its lifetime signal."""
import fcntl, os, resource, select, signal, subprocess, sys, tempfile
from pathlib import Path

def run(qml, port, test):
    os.umask(0o077)
    resource.setrlimit(resource.RLIMIT_CORE,(0,0))
    sockets=subprocess.check_output(['ss','-H','-ltn','sport','=',str(port)],text=True)
    listeners=[s.split()[3] for s in sockets.splitlines()]
    if listeners!=['127.0.0.1:'+str(port)]:
        raise SystemExit('FRAME_FORWARD_NOT_LOCAL')
    with tempfile.TemporaryDirectory(prefix='frameai-qt-',dir='/tmp') as tmp:
        guard=open(Path(tmp)/'.lock','a')
        fcntl.flock(guard,fcntl.LOCK_EX)
        (Path(tmp)/'.frameai-owner').write_text('frameai-arm64-v1\n')
        path=Path(tmp)/'FrameAI.qml'
        path.write_text(qml,encoding='utf-8')
        env=dict(os.environ, HOME=tmp,TMPDIR=tmp,XDG_CONFIG_HOME=tmp+'/config',
                 XDG_DATA_HOME=tmp+'/data',XDG_CACHE_HOME=tmp+'/cache',XDG_STATE_HOME=tmp+'/state',
                 QT_FORCE_STDERR_LOGGING='1',LANG='C.UTF-8')
        if test:
            env.update(QT_QPA_PLATFORM='offscreen',QT_QUICK_BACKEND='software')
        else:
            env.setdefault('DISPLAY',':0')
        def finish(*_):
            raise SystemExit(0)
        signal.signal(signal.SIGHUP,finish)
        signal.signal(signal.SIGTERM,finish)
        p=subprocess.Popen(['qml6',str(path)],env=env,stdin=subprocess.DEVNULL,
                           stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        try:
            while p.poll() is None:
                if select.select([sys.stdin],[],[],0.2)[0] and not os.read(0,512):
                    break
            if p.poll() not in (0,None):
                raise SystemExit('FRAME_QT_FAILED')
        finally:
            if p.poll() is None:
                p.terminate()
                try: p.wait(timeout=3)
                except subprocess.TimeoutExpired:
                    p.kill()
                    p.wait()
