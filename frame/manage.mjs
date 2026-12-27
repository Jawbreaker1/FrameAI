import {readFileSync,existsSync} from 'node:fs';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {ssh,sshArgs} from './peer.mjs';
import {manageCommand} from './transport.mjs';
import {bosseIcon} from '../web/icon.mjs';

// Windows clones may use CRLF. SteamOS must see a plain LF after the shebang.
const read=file=>readFileSync(new URL('../'+file,import.meta.url),'utf8').replaceAll('\r\n','\n');
export function bundle() {
  const paths=['server.mjs','adapters/codex.mjs','adapters/research.mjs','adapters/private-turn.mjs','adapters/profile.mjs','adapters/identify.mjs','core/memory.mjs','core/privacy.mjs','core/visit.mjs','web/i18n.mjs','web/menus.mjs','web/handover.mjs','core/voice-pair.mjs','core/last-call.mjs','web/call-trace.mjs','web/icon.mjs','core/presence.mjs','core/curiosity.mjs','core/reflection.mjs','web/reflection.mjs','core/recent.mjs','core/scene.mjs','core/activity.mjs','web/activity.mjs','frame/mirror.mjs','web/moments.mjs','core/room.mjs','core/focus.mjs','web/social.mjs','web/director.mjs','web/canine.mjs','core/diagnostics.mjs','frame/FrameAI.qml',
    'frame/local.mjs','frame/dog.mjs','web/dog.mjs','frame/probe.mjs','frame/vision.mjs','web/vision.mjs','web/vision-item.mjs','web/vision.html','web/vision.css','web/index.html','web/style.css','web/app.mjs','web/audio.mjs','web/session.mjs'];
  const files=Object.fromEntries(paths.map(file=>[file,read(file)]));
  const voice=new URL('../web/canine.ogg',import.meta.url);
  if(existsSync(voice)){
    const bytes=readFileSync(voice);
    if(bytes.subarray(0,4).toString()!=='OggS'||bytes.length>320000)throw Error('Invalid dog voice');
    files['web/canine.mjs']=files['web/canine.mjs'].replace("const packed='';","const packed='"+bytes.toString('base64')+"';");
  }
  files['start.py']=read('frame/start.py');
  return files;
}
export async function execute(action) {
  if (!['status','check','install','update','login','logout','start','remove','smoke','menu','search'].includes(action)) throw Error('Ogiltigt val');
  const needsIcon=['install','menu','update'].includes(action);
  if((action==='install'||action==='update')&&!existsSync(new URL('../web/canine.ogg',import.meta.url)))
    console.warn('Ljudbanken saknas. Reservljud används. Använd det färdiga installationspaketet för Bosses hundljud.');
  const program=read('frame/bootstrap.py')+'\n'+read('frame/manage.py')+'\nICON_SVG='+JSON.stringify(needsIcon?bosseIcon():'')+'\nmanage("'+action+'")\n';
  // Git SSH on Windows can truncate long command lines. Send the manager as
  // one JSON line, followed by the application package only during install/update.
  const child=spawn(ssh,[...sshArgs(),'-o','ClearAllForwardings=yes','frame',manageCommand],
    {windowsHide:true,stdio:['pipe','inherit','inherit']});
  child.stdin.on('error',()=>{});
  child.stdin.write(JSON.stringify(program)+'\n');
  if(action==='install'||action==='update') child.stdin.end(JSON.stringify(bundle()));
  else if(action!=='start') child.stdin.end();
  const [code]=await once(child,'exit');
  process.exitCode=code??1;
}
