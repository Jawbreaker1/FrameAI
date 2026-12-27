import {spawn,spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {ssh,strictArgs} from './transport.mjs';
export {ssh};

// A verified profile belongs to one machine. Never search for keys or guess a host.
export function sshConfig() {
  if (process.env.FRAMEAI_SSH_CONFIG) return process.env.FRAMEAI_SSH_CONFIG;
  const result=spawnSync('git',['config','--local','--get','frameai.sshConfig'],{
    cwd:new URL('../',import.meta.url),encoding:'utf8',windowsHide:true,timeout:3000,
    stdio:['ignore','pipe','ignore']
  });
  return result.status===0 ? result.stdout.trim() : '';
}

export function sshArgs(config=sshConfig()) { return strictArgs(config); }

export function peer(origin, test=false) {
  const match=/^http:\/\/127\.0\.0\.1:(\d{4,5})$/.exec(origin);
  if (!match) throw Error('Endast loopback');
  const port=Number(match[1]);
  const qml=readFileSync(new URL('./FrameAI.qml',import.meta.url),'utf8')
    .replace('http://127.0.0.1:8765',origin)
    .replace('testOnly: false','testOnly: '+test);
  const script=readFileSync(new URL('./peer.py',import.meta.url),'utf8')+
    '\nrun('+JSON.stringify(qml)+','+port+','+(test?'True':'False')+')\n';
  const remote="exec python3 -c 'import base64;exec(base64.b64decode(\""+
    Buffer.from(script).toString('base64')+"\"))'";
  const child=spawn(ssh,[...sshArgs(),'-R','127.0.0.1:'+port+':127.0.0.1:'+port,
    'frame',remote],{windowsHide:true,stdio:['pipe','ignore','pipe']});
  child.stderr.on('data',data=>{
    const reason=String(data).match(/FRAME_[A-Z_]+|Could not resolve hostname|Connection timed out|Permission denied|forwarding failed/);
    if(reason) console.error(reason[0]);
  });
  child.stdin.on('error',()=>{});
  return child;
}
