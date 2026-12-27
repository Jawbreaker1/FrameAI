import {CodexVoice} from '../adapters/codex.mjs';
import {Diagnostics} from '../core/diagnostics.mjs';
import {setTimeout as wait} from 'node:timers/promises';

const startup=Promise.withResolvers(), complete=Promise.withResolvers();
const diag=new Diagnostics(()=>{});
let stopped=false;
function finish(code) {
  if (stopped) return;
  stopped=true;
  startup.resolve();
  complete.resolve(code);
}
const voice=new CodexVoice(e=>{
  if (e.type==='started') startup.resolve();
  if (e.type==='error') finish(e.stage+' '+e.code);
},diag);
voice.rpc.on('notification',(method,p)=>{
  if (p?.threadId!==voice.threadId) return;
  if (method.startsWith('thread/realtime/outputAudio') && p.audio?.data?.length) finish('AUDIO_RECEIVED');
});
try {
  await voice.start({type:'websocket'});
  await Promise.race([startup.promise,wait(10000,null,{ref:false}).then(()=>finish('START_TIMEOUT'))]);
  if (!stopped) {
    await wait(800);
    if (!stopped) await voice.rpc.request('thread/realtime/appendText',{threadId:voice.threadId,text:'Säg bara hej på svenska.'});
  }
  const status=await Promise.race([complete.promise,wait(12000,'AUDIO_TIMEOUT',{ref:false})]);
  console.log('Codex v2 WebSocket',status);
  if (status!=='AUDIO_RECEIVED') process.exitCode=1;
} catch(e) { console.log(e.info??'WS_FAILED'); process.exitCode=1; }
finally { diag.close(); await voice.close(); }
