// Linux integration test on Frame. Only test data inside a fresh temporary home.
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {ssh,sshArgs} from '../frame/peer.mjs';
import {bundle} from '../frame/manage.mjs';
import {bosseIcon} from '../web/icon.mjs';

const read=file=>readFileSync(new URL('../frame/'+file,import.meta.url),'utf8');
const script=read('manage.py')+'\nICON_SVG='+JSON.stringify(bosseIcon())+'\n'+
  'package='+JSON.stringify(JSON.stringify(bundle()))+'\n'+String.raw`
import io
from unittest.mock import patch

def rejected(fn):
    try:
        fn()
    except SystemExit:
        return
    raise AssertionError('Expected operation to be refused')

with tempfile.TemporaryDirectory(prefix='frameai-menu-test-') as scratch:
    HOME=Path(scratch).resolve()
    ROOT=HOME/'.frameai'
    TEMP=HOME/'tmp'
    TEMP.mkdir()
    assert ROOT.parent==HOME and menu_path().is_relative_to(HOME)
    def obtain(destination):
        assert destination==ROOT  # No downloads, no Codex.
    with patch.object(sys,'stdin',io.StringIO(package)), patch.object(os,'execv') as start:
        manage('install')
        start.assert_called_once_with('/usr/bin/python3',['python3',str(ROOT/'start.py'),'check'])
    path=menu_path()
    assert menu_state()=='installerad'
    assert path.is_file() and os.access(path,os.X_OK)
    assert (ROOT/'frameai.png').read_bytes().startswith(b'\x89PNG')
    assert 'Exec='+str(ROOT/'start.py')+'\n' in path.read_text()
    assert 'Terminal=false\n' in path.read_text()
    # Simulate the Steam runtime environment without starting Qt, Codex or a mic.
    fake_node=ROOT/'node'
    fake_node.write_text('#!/usr/bin/python3\nimport os\nassert not {"LD_LIBRARY_PATH","LD_PRELOAD"} & os.environ.keys()\nassert os.environ["DISPLAY"]==":42"\n')
    fake_node.chmod(0o700)
    env={**os.environ,'LD_LIBRARY_PATH':'/test/steamrt','LD_PRELOAD':'','DISPLAY':':42'}
    subprocess.run([str(ROOT/'start.py'),'check'],env=env,check=True)
    # Upgrade a known old icon with the same transaction as the application.
    icon=ROOT/'frameai.png'
    dog=icon.read_bytes()
    icon.write_bytes(b'old')
    run=subprocess.run
    def validate(command,**kwargs):
        if command[0]==str(fake_node): return
        return run(command,**kwargs)
    with patch.object(subprocess,'run',validate), patch.dict(globals(),{'LEGACY_ICON':hashlib.sha256(b'old').hexdigest()}):
        update_app(json.loads(package))
        assert icon.read_bytes()==dog
        current=icon.stat().st_ino
        manage('menu')
        assert icon.stat().st_ino==current
        icon.write_bytes(b'custom')
        update_app(json.loads(package))
        assert icon.read_bytes()==b'custom'
        icon.unlink()
        icon.symlink_to(path)
        rejected(lambda:update_app(json.loads(package)))
        rejected(lambda:manage('menu'))
        assert icon.is_symlink() and menu_state()=='installerad'
        icon.unlink()
        manage('menu')
        assert icon.read_bytes()==dog
    assert (ROOT/'frame/dog.mjs').is_file() and (ROOT/'web/dog.mjs').is_file()
    rejected(lambda:update_app({'../untouched':'no'}))
    inode=path.stat().st_ino
    manage('menu')
    assert path.stat().st_ino==inode
    with (ROOT/'.lock').open() as lock:
        fcntl.flock(lock,fcntl.LOCK_EX)
        rejected(lambda:manage('remove'))
        rejected(lambda:update_app(json.loads(package)))
        assert path.exists()
    path.unlink()
    manage('menu')
    assert menu_state()=='installerad'
    manage('remove')
    manage('remove')
    assert not path.exists() and not ROOT.exists()
    other=HOME/'other'
    other.write_text('leave me alone')
    path.symlink_to(other)
    ROOT.mkdir(mode=0o700)
    (ROOT/'.frameai-owner').write_text(MARKER)
    copy_app({'start.py':'# test'})
    rejected(lambda:manage('menu'))
    assert path.is_symlink() and other.read_text()=='leave me alone'
    path.unlink()
    path.write_text('unrelated')
    rejected(lambda:manage('menu'))
    manage('remove')
    assert path.read_text()=='unrelated'
print('PASS: isolated install, menu entry, icon, repeat, lock, repair, uninstall and conflict handling')
`;
const result=spawnSync(ssh,[...sshArgs(),'-o','ClearAllForwardings=yes','frame','python3 -'],
  {input:script,windowsHide:true,stdio:['pipe','inherit','inherit'],timeout:30000});
if(result.error) throw result.error;
process.exitCode=result.status??1;
