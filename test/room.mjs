// Run from Windows. The default probe only loads the installed OpenXR runtime.
// --navigation builds pinned, verified upstream Recast code in a temporary directory.
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {ssh,sshArgs} from '../frame/peer.mjs';

const read=file=>readFileSync(new URL(file,import.meta.url),'utf8');
const mode=process.argv[2]??'--openxr';
const probes=new Map([
  ['--openxr','room-openxr'],
  ['--gaze-support','room-openxr'],
  ['--navigation','room-navigation'],
  ['--overlay','room-overlay'],
  ['--paw','room-overlay']
]);
const probe=probes.get(mode);
if(!probe)throw Error('Use --openxr, --gaze-support, --overlay, --paw or --navigation');
const nav=mode==='--navigation';
const program=read(probe+'.py');
const paw=mode==='--paw';
const input=JSON.stringify(program)+'\n'+(paw?read('room-paw.cpp'):nav||mode==='--overlay'?read(probe+'.cpp'):'');
const remote="exec python3 -c 'import json,sys;exec(json.loads(sys.stdin.readline()))'"+
  (mode==='--gaze-support'?' --gaze-support':paw?' --paw':'');
const result=spawnSync(ssh,[...sshArgs(),'-o','ClearAllForwardings=yes','frame',remote],{
  input,stdio:['pipe','inherit','inherit'],windowsHide:true,timeout:paw?220000:nav?160000:30000
});
if(result.error)throw result.error;
process.exitCode=result.status??1;
