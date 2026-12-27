"""Manage only marked FrameAI directories. Never inspect or copy login credentials."""
import fcntl, hashlib, json, os, re, shutil, stat, subprocess, sys, tempfile
from pathlib import Path

MARKER='frameai-arm64-v1\n'
HOME=Path.home().resolve()
ROOT=HOME/'.frameai'
TEMP=Path('/tmp')

def owned(root):
    if root!=ROOT and not (root.parent==TEMP and re.fullmatch('frameai-qt-[a-zA-Z0-9_-]+',root.name)):
        return False
    marker=root/'.frameai-owner'
    return (not root.is_symlink() and root.is_dir() and root.resolve()==root and
            root.stat().st_uid==os.getuid() and root.stat().st_mode & 0o077==0 and
            not marker.is_symlink() and marker.is_file() and marker.read_text()==MARKER)

def temporary():
    return [path for path in TEMP.glob('frameai-qt-*') if owned(path)]

def menu_path():
    return HOME/'.local/share/applications/frameai.desktop'

def menu_entry():
    # Steam's non-Steam app scanner needs absolute paths, not "~" or $HOME.
    if not re.fullmatch(r'/[A-Za-z0-9_./-]+',str(ROOT)):
        raise SystemExit('Unsupported installation path')
    return f"""[Desktop Entry]
Type=Application
Name=FrameAI
Comment=Voice assistant for Steam Frame
Comment[sv]=Röstassistent för Steam Frame
Exec={ROOT}/start.py
Path={ROOT}
Icon={ROOT}/frameai.png
Terminal=false
Categories=Utility;
X-FrameAI-Owner=frameai-arm64-v1
"""

def menu_state():
    path=menu_path()
    if path.parent.resolve()!=path.parent or path.is_symlink(): return 'annan fil'
    if not path.exists(): return 'saknas'
    if (path.is_file() and path.stat().st_uid==os.getuid() and path.stat().st_size<2048
            and path.read_bytes()==menu_entry().encode('utf-8')):
        return 'installerad'
    return 'annan fil'

# Only migrate the original launcher artwork. Keep user replacements intact.
LEGACY_ICON='9c16301b8001b44cacde0d801c872ce0737a6ed5c1b2e57d547c81e740fa13fe'

def stage_icon(stage):
    icon=ROOT/'frameai.png'
    if icon.is_symlink() or (icon.exists() and not icon.is_file()):
        raise SystemExit('Unsafe icon path')
    png=subprocess.run(['/usr/bin/rsvg-convert','-w','256','-h','256'],
                       input=ICON_SVG.encode(),stdout=subprocess.PIPE,check=True).stdout
    if not png.startswith(b'\x89PNG\r\n\x1a\n') or png[16:24]!=b'\0\0\1\0'*2:
        raise SystemExit('Invalid application icon')
    if icon.exists():
        old=icon.read_bytes() if icon.stat().st_size<=512*1024 else b''
        if old==png: return False
        if hashlib.sha256(old).hexdigest()!=LEGACY_ICON:
            print('Custom FrameAI icon preserved')
            return False
    (stage/icon.name).write_bytes(png)
    return True

def add_menu():
    if not owned(ROOT): raise SystemExit('No verified FrameAI installation')
    exe=ROOT/'start.py'
    if exe.is_symlink() or not exe.is_file() or not os.access(exe,os.X_OK):
        raise SystemExit('Missing FrameAI launcher')
    path=menu_path()
    state=menu_state()
    if state=='annan fil': raise SystemExit('Existing shortcut left untouched: '+str(path))
    path.parent.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory(dir=ROOT) as folder:
        if stage_icon(Path(folder)):
            os.replace(Path(folder)/'frameai.png',ROOT/'frameai.png')
            if state=='installerad': os.utime(path,follow_symlinks=False)
    if state=='saknas':
        # Publish only the validated entry. A hard link cannot replace another app.
        with tempfile.TemporaryDirectory(dir=ROOT) as folder:
            entry=Path(folder)/path.name
            entry.write_text(menu_entry(),encoding='utf-8')
            entry.chmod(0o700)
            subprocess.run(['/usr/bin/desktop-file-validate',str(entry)],check=True)
            os.link(entry,path)
    print('Launch Program: FrameAI',path)

def remove_menu():
    state=menu_state()
    if state=='installerad':
        menu_path().unlink()
        print('Removed',menu_path())
    elif state=='annan fil':
        print('Unchanged: unrecognized shortcut',menu_path())


def clear(root):
    if not owned(root) or not shutil.rmtree.avoids_symlink_attacks:
        raise SystemExit('Refusing to remove an unverified directory')
    fd=os.open(root/'.lock',os.O_CREAT|os.O_RDWR|os.O_NOFOLLOW,0o600)
    try:
        try:
            fcntl.flock(fd,fcntl.LOCK_EX|fcntl.LOCK_NB)
        except BlockingIOError:
            raise SystemExit('Stoppa FrameAI innan avinstallation.')
        if not owned(root): raise SystemExit('Directory changed')
        if root==ROOT: remove_menu()
        shutil.rmtree(root)
    finally:
        os.close(fd)
    if root.exists(): raise SystemExit('Cleanup incomplete')
    print('Removed',root)

def copy_app(files):
    for name,text in files.items():
        dest=ROOT/name
        if not re.fullmatch(r'(?:frame/|adapters/|core/|web/)?[A-Za-z0-9_-]+\.(?:py|mjs|qml|html|css)',name):
            raise SystemExit('Unexpected package member')
        dest.parent.mkdir(parents=True,exist_ok=True)
        if dest.parent.is_symlink() or not dest.resolve().is_relative_to(ROOT):
            raise SystemExit('Unsafe destination')
        with dest.open('x',encoding='utf-8') as f: f.write(text)
    (ROOT/'start.py').chmod(0o700)

def update_app(files):
    """Replace package files only. Keep the installation, Codex home and login in place."""
    if not owned(ROOT): raise SystemExit('No verified FrameAI installation')
    permitted={'start.py','server.mjs','adapters/codex.mjs','adapters/research.mjs','adapters/private-turn.mjs','adapters/profile.mjs','adapters/identify.mjs','core/memory.mjs','core/privacy.mjs','core/visit.mjs','web/i18n.mjs','web/menus.mjs','web/handover.mjs','core/voice-pair.mjs','core/last-call.mjs','web/call-trace.mjs','web/icon.mjs','core/presence.mjs','core/curiosity.mjs','core/reflection.mjs','web/reflection.mjs','core/recent.mjs','core/scene.mjs','core/activity.mjs','web/activity.mjs','frame/mirror.mjs','web/moments.mjs','core/room.mjs','core/focus.mjs','web/social.mjs','web/director.mjs','web/canine.mjs','core/diagnostics.mjs',
               'frame/FrameAI.qml','frame/local.mjs','frame/vision.mjs','frame/probe.mjs','frame/dog.mjs',
               'web/vision.mjs','web/vision-item.mjs','web/vision.html','web/vision.css','web/index.html',
               'web/style.css','web/app.mjs','web/audio.mjs','web/session.mjs','web/dog.mjs'}
    if set(files)!=permitted: raise SystemExit('Unexpected package')
    with (ROOT/'.lock').open('rb') as guard:
        try: fcntl.flock(guard,fcntl.LOCK_EX|fcntl.LOCK_NB)
        except BlockingIOError: raise SystemExit('Stäng FrameAI före uppdatering.')
        with tempfile.TemporaryDirectory(dir=ROOT) as folder:
            stage=Path(folder)
            for name,text in files.items():
                dest=ROOT/name
                if dest.parent.resolve()!=dest.parent or dest.is_symlink() or (dest.exists() and not dest.is_file()):
                    raise SystemExit('Unsafe destination')
                temp=stage/name
                temp.parent.mkdir(exist_ok=True)
                temp.write_text(text,encoding='utf-8')
                if name=='start.py':
                    compile(text,name,'exec')
                    temp.chmod(0o700)
                elif name.endswith('.mjs'):
                    subprocess.run([str(ROOT/'node'),'--check',str(temp)],check=True)
            refresh=stage_icon(stage)
            changed=[]
            try:
                for name in list(files)+(['frameai.png'] if refresh else []):
                    dest=ROOT/name
                    backup=stage/('previous-'+str(len(changed)))
                    if dest.exists(): os.link(dest,backup)
                    os.replace(stage/name,dest)
                    changed.append((dest,backup))
                if refresh and menu_state()=='installerad': os.utime(menu_path(),follow_symlinks=False)
            except BaseException:
                for dest,backup in reversed(changed):
                    if backup.exists(): os.replace(backup,dest)
                    else: dest.unlink()
                raise
    print('Updated FrameAI application files. Login and user data unchanged.')

def manage(action):
    os.umask(0o077)
    if action=='search':
        if not owned(ROOT): raise SystemExit('No verified FrameAI installation')
        install_search(ROOT)
        return
    if action=='update':
        update_app(json.load(sys.stdin))
        action='smoke'
    if action=='install':
        if ROOT.exists() or ROOT.is_symlink(): raise SystemExit('Target exists. No files replaced.')
        files=json.load(sys.stdin)
        ROOT.mkdir(mode=0o700)
        (ROOT/'.frameai-owner').write_text(MARKER)
        fd=os.open(ROOT/'.lock',os.O_CREAT|os.O_RDWR|os.O_NOFOLLOW,0o600)
        try:
            fcntl.flock(fd,fcntl.LOCK_EX|fcntl.LOCK_NB)
            copy_app(files)
            obtain(ROOT)
            add_menu()
        except BaseException:
            os.close(fd)
            clear(ROOT)
            raise
        os.close(fd)
        print('Installed in',ROOT)
        action='check'
    if action=='remove':
        if ROOT.exists() or ROOT.is_symlink(): clear(ROOT)
        else: remove_menu()
        for directory in temporary(): clear(directory)
        print('FrameAI avinstallerat. Inga markerade installationer kvar.')
        return
    if action=='status':
        print('FrameAI:', 'installerat' if owned(ROOT) else 'okand katalog' if ROOT.exists() or ROOT.is_symlink() else 'ej installerat')
        print('Launch Program:',menu_state())
        print('Temporara FrameAI-kataloger:',len(temporary()))
        return
    if action=='menu':
        add_menu()
        return
    if action not in ('check','login','logout','start','smoke') or not owned(ROOT):
        raise SystemExit('No verified FrameAI installation')
    os.execv('/usr/bin/python3',['python3',str(ROOT/'start.py'),action])
