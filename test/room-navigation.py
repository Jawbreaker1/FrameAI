"""Temporary ARM64 test of Recast/Detour on a packaged Arcturus demo. No installation."""
from pathlib import Path
import hashlib, io, os, resource, struct, subprocess, sys, tarfile, tempfile, urllib.request

resource.setrlimit(resource.RLIMIT_CORE, (0,0))
os.umask(0o077)
os.nice(10)
# SHA256 from conan-io/conan-center-index, recipes/recastnavigation/all/conandata.yml.
digest='d48ca0121962fa0639502c0f56c4e3ae72f98e55d88727225444f500775c0074'
url='https://codeload.github.com/recastnavigation/recastnavigation/tar.gz/refs/tags/v1.6.0'
sample=Path.home()/'.local/share/Steam/steamapps/common/ArcturusVisionGaussianXR/Scenes/15_RetreatChalet/scene.collision.ply'
if sample.resolve()!=sample or sample.stat().st_size!=3486573:
    raise SystemExit('Expected the stock Chalet sample')
header,body=sample.read_bytes().split(b'end_header\n',1)
if header.splitlines() != [b'ply', b'format binary_little_endian 1.0', b'comment VCGLIB generated',
    b'element vertex 56017', b'property double x', b'property double y', b'property double z',
    b'property uchar red', b'property uchar green', b'property uchar blue', b'property uchar alpha',
    b'property double quality', b'element face 113050', b'property list uchar int vertex_indices']:
    raise SystemExit('Unexpected Chalet PLY header')
nv,nt=56017,113050
if len(body)!=nv*36+nt*13: raise SystemExit('Unexpected geometry layout')
geo=bytearray(struct.pack('<ii',nv,nt))
# Demo-specific estimate from dominant horizontal plane and triangle winding.
# This is not a transform for any user room or any other PLY.
for x,y,z in struct.iter_unpack('<ddd12x',body[:nv*36]):
    if not all(abs(v)<16 for v in (x,y,z)): raise SystemExit('Unexpected bounds')
    geo.extend(struct.pack('<fff',x,1.7-y,-z))
for n,a,b,c in struct.iter_unpack('<Biii',body[nv*36:]):
    if n!=3 or min(a,b,c)<0 or max(a,b,c)>=nv: raise SystemExit('Invalid triangle')
    geo.extend(struct.pack('<iii',a,b,c))
print('Chalet:',nv,'vertices,',nt,'triangles',flush=True)
with urllib.request.urlopen(url,timeout=18) as response:
    payload=response.read(5*1024*1024)
if hashlib.sha256(payload).hexdigest()!=digest:raise SystemExit('Recast checksum mismatch')
print('Recast 1.6.0 archive verified',flush=True)
with tempfile.TemporaryDirectory(prefix='frameai-nav-') as td:
    dest=Path(td)
    with tarfile.open(fileobj=io.BytesIO(payload),mode='r:gz') as package:
        for member in package:
            parts=Path(member.name).parts
            if len(parts)!=4 or parts[1] not in ('Recast','Detour') or not member.isfile():continue
            if parts[2] not in ('Source','Include') or not parts[3].endswith(('.cpp','.h')):continue
            with package.extractfile(member) as f, (dest/parts[3]).open('xb') as out:
                out.write(f.read())
    (dest/'RoomTest.cpp').write_text(sys.stdin.read(),encoding='utf-8')
    args=['/usr/bin/g++','-std=c++17','-O1','-I.',*[x.name for x in sorted(dest.glob('*.cpp'))],'-o','roomtest']
    subprocess.run(args,cwd=td,env={'PATH':'/usr/bin','TMPDIR':td,'HOME':td},timeout=100,check=True)
    subprocess.run([str(dest/'roomtest')],input=geo,cwd=td,timeout=20,check=True)
print('Test directory removed')
