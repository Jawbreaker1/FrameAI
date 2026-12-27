"""Compile the overlay checks under the existing FrameAI installation."""
import os
from pathlib import Path
import resource
import subprocess
import sys
import tempfile

root = Path.home() / '.frameai'
if (root / '.frameai-owner').read_text().strip() != 'frameai-arm64-v1':
    raise SystemExit('FrameAI installation missing')
os.umask(0o077)
resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
lib = '/opt/steamvr/bin/linuxarm64'
headers = '/opt/steamvr/tools/hellovr_vulkan_linux/src/openvr/headers'
with tempfile.TemporaryDirectory(prefix='overlay-check-', dir=root / 'tmp') as tmp:
    exe = str(Path(tmp) / 'probe')
    env = dict(os.environ, TMPDIR=tmp, DISPLAY=':0')
    subprocess.run(['g++', '-std=c++17', '-O1', '-I'+str(root / 'dog'), '-I'+headers,
                    '-x', 'c++', '-', '-L'+lib, '-Wl,-rpath,'+lib, '-lopenvr_api',
                    '-lopenxr_loader', '-o', exe],
                   input=sys.stdin.read(), text=True, env=env, timeout=16, check=True)
    raise SystemExit(subprocess.run([exe], env=env, timeout=190 if '--paw' in sys.argv else 8).returncode)
