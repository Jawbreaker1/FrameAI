import os,pathlib,subprocess,hashlib,tarfile,sys
from pathlib import Path
base=Path.home()/'.frameai'
assert base.is_dir() and not base.is_symlink() and (base/'.frameai-owner').read_text().strip()=='frameai-arm64-v1'
dog=base/'dog'
def service(*args):
 return subprocess.run(['systemctl','--user',*args,'frameai-dog.service'],capture_output=True,text=True)
if not dog.exists() and op!='build':
 print('FrameAI Dog not installed')
 sys.exit(0)
if not dog.exists():
 dog.mkdir(mode=0o700)
 (dog/'.owner').write_text('FrameAI-Dog-v1')
assert not dog.is_symlink() and (dog/'.owner').read_text()=='FrameAI-Dog-v1'
os.chdir(dog)
if op in ('remove','build','geometry','room-build'):
 import fcntl
 if op=='remove' and service('is-active').returncode==0:service('stop').check_returncode()
 guard=os.open('.run',os.O_CREAT|os.O_RDWR|os.O_NOFOLLOW,0o600)
 try:fcntl.flock(guard,fcntl.LOCK_EX|fcntl.LOCK_NB)
 except BlockingIOError:raise SystemExit('Stoppa hunden i FrameAI först.')
if op=='build':
 def get(url,name,sha):
  if not Path(name).exists():
   subprocess.run(['curl','-fsSL','--retry','1','--max-time','55',url,'-o',name+'.part'],check=True)
   os.replace(name+'.part',name)
  if hashlib.sha256(Path(name).read_bytes()).hexdigest()!=sha:raise SystemExit('Incorrect archive: '+name)
 Path('openxr').mkdir(exist_ok=True)
 for f,h in zip(['openxr.h','openxr_platform.h','openxr_platform_defines.h'],[
  '6583dbced9d84b46f493d8de4f8500723eb72b0a01a385172e1ad43e0fc4b319',
  'e5576a710cbfb648419a3da2ed1395bce57adf96893b776e61e1546603d56b66',
  '59a5369c34013beeea505aa0465768acad558ac016bab3320780e2a653a07bfb']):
  get('https://raw.githubusercontent.com/KhronosGroup/OpenXR-SDK/release-1.1.53/include/openxr/'+f,'openxr/'+f,h)
 get('https://github.com/microsoft/onnxruntime/releases/download/v1.22.0/onnxruntime-linux-aarch64-1.22.0.tgz','runtime.tgz','bb76395092d150b52c7092dc6b8f2fe4d80f0f3bf0416d2f269193e347e24702')
 get('https://media.githubusercontent.com/media/opencv/opencv_zoo/main/models/palm_detection_mediapipe/palm_detection_mediapipe_2023feb.onnx','palm.onnx','78ff51c38496b7fc8b8ebdb6cc8c1abb02fa6c38427c6848254cdaba57fcce7c')
 get('https://raw.githubusercontent.com/opencv/opencv_zoo/main/models/palm_detection_mediapipe/LICENSE','palm-LICENSE','cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30')
 ort='onnxruntime-linux-aarch64-1.22.0'
 if not (dog/ort/'LICENSE').is_file():
  with tarfile.open('runtime.tgz') as f:f.extractall(filter='data')
 for name in ['dog.cpp','dog.hpp','hands.hpp','bare.hpp','quality.hpp','vrpreferences.json','signals.hpp','profile.cpp','mesh.hpp','finish.hpp','anatomy.hpp','lab.hpp','labshader.hpp','space.hpp','posture.hpp','pivot.hpp','focus.hpp','teddy.hpp','shadow.hpp','comfort.hpp','haptics.hpp']:
  Path(name).write_text(files[name])
 lib='/opt/steamvr/bin/linuxarm64'
 subprocess.run(['g++','-std=c++20','-O2','-Wall','-pthread','-I.','-I'+ort+'/include','dog.cpp','-L'+ort+'/lib','-L'+lib,'-Wl,-rpath,$ORIGIN/'+ort+'/lib:'+lib,'-lopenxr_loader','-lGL','-lX11','-lonnxruntime','-o','dog.new'],check=True)
 headers='/opt/steamvr/tools/hellovr_vulkan_linux/src/openvr/headers'
 if Path(headers,'openvr.h').is_file() and Path(lib,'libopenvr_api.so').is_file():
  subprocess.run(['g++','-std=c++17','-O2','-Wall','-I'+headers,'profile.cpp','-L'+lib,'-Wl,-rpath,'+lib,'-lopenvr_api','-o','profile.new'],check=True)
  os.replace('profile.new','profile')
 if 'labrador' in files:
  import base64,gzip,io,tempfile
  payload=base64.b64decode(files['labrador'],validate=True)
  if hashlib.sha256(payload).hexdigest()!=files['sha']:raise SystemExit('Incomplete Labrador')
  with gzip.GzipFile(fileobj=io.BytesIO(payload)) as f:raw=f.read(44115071)
  if len(raw)!=44115070 or raw[:8]!=b'FRAMEK10':raise SystemExit('Wrong Labrador version')
  with tempfile.TemporaryDirectory(dir=dog) as folder:
   stage=Path(folder)/'labrador.k10'
   stage.write_bytes(raw)
   stage.chmod(0o600)
   os.replace(stage,'labrador.k10')
  print('Labrador K10 installed',len(raw))
 os.replace('dog.new','dog')
 print('ARM64 build ready')
elif op=='room-build':
 # Stage an independent silent overlay. No scene binary, profile or
 # saved SteamVR setting is replaced by this test.
 import tempfile
 lib='/opt/steamvr/bin/linuxarm64'
 headers='/opt/steamvr/tools/hellovr_vulkan_linux/src/openvr/headers'
 ort='onnxruntime-linux-aarch64-1.22.0'
 with tempfile.TemporaryDirectory(dir=dog) as folder:
  stage=Path(folder)
  for name,src in files.items():
   assert Path(name).name==name and Path(name).suffix in ('.hpp','.cpp')
   (stage/name).write_text(src)
  binary=stage/'room-dog'
  subprocess.run(['g++','-std=c++20','-O2','-Wall','-pthread','-I.','-I'+headers,'-I'+ort+'/include',str(stage/'room.cpp'),'-L'+ort+'/lib','-L'+lib,'-Wl,-rpath,$ORIGIN/'+ort+'/lib:'+lib,'-lopenvr_api','-lopenxr_loader','-lGL','-lX11','-lonnxruntime','-o',str(binary)],check=True)
  # The executable takes the same exclusive renderer lock in both modes.
  fcntl.flock(guard,fcntl.LOCK_UN)
  subprocess.run([str(binary),'--check'],env={**os.environ,'DISPLAY':':0','LD_LIBRARY_PATH':str(dog/ort/'lib')+':'+lib},timeout=30,check=True)
  fcntl.flock(guard,fcntl.LOCK_EX|fcntl.LOCK_NB)
  os.replace(binary,'room-dog')
 print('Silent room pilot ready')
elif op=='geometry':
 import tempfile
 lib='/opt/steamvr/bin/linuxarm64'
 ort='onnxruntime-linux-aarch64-1.22.0'
 with tempfile.TemporaryDirectory(dir=dog) as folder:
  binary=folder+'/geometry'
  subprocess.run(['g++','-std=c++20','-O2','-Wall','-pthread','-I.','-I'+ort+'/include','-x','c++','-','-L'+ort+'/lib','-L'+lib,'-Wl,-rpath,'+str(dog/ort/'lib')+':'+lib,'-lopenxr_loader','-lGL','-lX11','-lonnxruntime','-o',binary],input=files['geometry.cpp'],text=True,check=True)
  subprocess.run([binary],timeout=45,check=True)
elif op=='center':
 service('kill','--signal=SIGUSR1').check_returncode()
elif op=='status':
 print('model:', 'Labrador K10' if Path('labrador.k10').is_file() else 'robot')
 print(service('is-active').stdout.strip())
 if Path('status').is_file():print(Path('status').read_text()[-640:])
elif op in ('stop','remove'):
 if service('is-active').returncode==0:service('stop').check_returncode()
 if op=='remove':
  import shutil
  assert dog.resolve()==base/'dog' and shutil.rmtree.avoids_symlink_attacks
  os.chdir(base)
  shutil.rmtree(dog)
  print('Removed Companion floor test')
else:
 args=[str(dog/'dog'),op]
 if op in ('test','bench'):
  subprocess.run(args,env={**os.environ,'DISPLAY':':0'},timeout=24,check=True)
 else:
  subprocess.run(['systemd-run','--user','--collect','--unit=frameai-dog','--property=LimitCORE=0','--property=RuntimeMaxSec=1800','--property=TimeoutStopSec=5','--working-directory='+str(dog),'--setenv=DISPLAY=:0',*args],check=True)
