import {PassThrough} from 'node:stream';
import {EventEmitter} from 'node:events';
import { spawn, execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname, basename, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { once } from 'node:events';
import {openAudio} from '../adapters/frame.mjs';
import {peer} from '../frame/peer.mjs';
import { serve } from '../server.mjs';

const mode = process.argv[2];
const direct=process.argv.includes('--on-frame');
if (direct && !['dialog','pace','connect','live','tools','loop'].includes(mode)) throw Error('Ogiltigt direktprov');
if (!['live','loop','connect','tools','ui','dialog','pace','framecheck','silence','frame-ui','spatial'].includes(mode)) throw Error('Välj ui, loop, connect, tools, dialog eller live.');
const prompts = ['Vad är två plus tre?', 'Vilken färg har snö?', 'Vad är Sveriges huvudstad?',
  'Vad heter dagen efter måndag?', 'Säg hej på svenska.', 'Vad är fem minus två?',
  'Vilken färg har gräs?', 'Vad är tio plus ett?', 'Vad kommer efter april?',
  'Vad kallas en ung hund?', 'Hur mycket RAM är ledigt?', 'Vad mäter du just nu?',
  'Räkna långsamt från ett till tjugo.', 'Stopp, säg bara hej.',
  'Jag undrar vad huvudstaden heter i', 'Norge?', 'Och i Danmark?',
  'Räkna långsamt från ett till tjugo.', 'Nej vänta, vilket land frågade jag om sist?'];
const clips = ['connect','ui','framecheck','silence','frame-ui','spatial'].includes(mode)?[]:execFileSync('powershell.exe',['-NoProfile','-NonInteractive',
  '-ExecutionPolicy','RemoteSigned','-File',fileURLToPath(new URL('speech.ps1',import.meta.url))], {
  input:JSON.stringify(prompts), encoding:'utf8', windowsHide:true, maxBuffer:8*1024*1024
}).trim().split(/\r?\n/);
const chrome = [join(process.env.ProgramFiles,'Google/Chrome/Application/chrome.exe'),
  join(process.env['ProgramFiles(x86)'],'Microsoft/Edge/Application/msedge.exe')].find(existsSync);
if (!direct && !chrome) throw Error('Chrome/Edge saknas');
const profile=await mkdtemp(join(tmpdir(),'frameai-test-'));
let done;
const finished = new Promise(resolve=>{done=resolve;});
function simulatedFrame(){
  const pipe=new PassThrough();
  const child=Object.assign(new EventEmitter(),{stdin:pipe,stdout:pipe,stderr:new PassThrough()});
  pipe.on('end',()=>{child.exitCode=0;child.emit('exit',0);});
  pipe.write(Buffer.alloc(2));
  return child;
}
const app = await serve({
  frame:['framecheck','silence'].includes(mode)?()=>openAudio(process.env.FRAMEAI_SSH_CONFIG,mode==='silence'?'silence':true):mode==='frame-ui'?simulatedFrame:undefined,
  testRoute:async(req,res)=>{
  if (req.url==='/test') {
    res.setHeader('Content-Type','text/html');
    if (mode.endsWith('ui')) {
      const html=await readFile(new URL('../web/index.html',import.meta.url),'utf8');
      res.end(html.replace('/app.mjs','/runner.mjs').replace('<body>',mode==='frame-ui'?'<body data-device="frame">':'<body>'));
    } else res.end('<body data-mode="'+mode+'"><script type="module" src="/runner.mjs"></script></body>');
  } else if (req.url==='/runner.mjs') {
    res.setHeader('Content-Type','text/javascript');
    res.end(await readFile(new URL(mode==='spatial'?'spatial-ui.mjs':mode.endsWith('ui')?'ui.mjs':['framecheck','silence'].includes(mode)?'framecheck.mjs':'runner.mjs',import.meta.url)));
  } else if (/^\/clip\/\d+$/.test(req.url)) {
    res.end(Buffer.from(clips[+req.url.split('/').pop()],'base64'));
  } else if (req.url==='/result' && req.headers.origin===app.origin) {
    let line='';
    for await (const chunk of req) if (line.length<1000) line+=chunk;
    console.log(line.slice(0,1000).replace(/[\r\n\x1b]/g,''));
    res.end();
    if (line==='PASS' || line==='FAIL') done(line==='PASS');
  } else return false;
  return true;
}});
const child=direct?peer(app.origin,true):spawn(chrome,['--headless=new','--no-first-run','--disable-background-networking',
  '--disable-extensions','--mute-audio','--autoplay-policy=no-user-gesture-required',
  '--user-data-dir='+profile,app.origin+'/test'],{windowsHide:true,stdio:'ignore'});
const exit=once(child,'exit');
exit.then(()=>done(false));
const deadline=setTimeout(()=>done(false),['live','tools','dialog','pace'].includes(mode)?240000:55000);
try {
  if (!await finished) process.exitCode=1;
} finally {
  clearTimeout(deadline);
  await app.close();
  if (direct) {
    child.stdin.end();
    setTimeout(()=>{if(child.exitCode===null && !child.signalCode) child.kill();},6000).unref();
  } else if (child.exitCode===null && !child.signalCode) child.kill();
  await exit;
  if (dirname(profile)===resolve(tmpdir()) && /^frameai-test-[a-zA-Z0-9]{6}$/.test(basename(profile))) {
    await rm(profile,{recursive:true,force:true,maxRetries:10,retryDelay:150}).catch(()=>console.warn('Testprofil kvar i TEMP.'));
  }
}
