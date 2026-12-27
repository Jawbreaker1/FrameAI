// Run from the installed FrameAI directory using a synthetic JPEG only.
import {serve} from './server.mjs';
import {companionRoutes,viewFilter} from './frame/vision.mjs';
import {readFile,writeFile,unlink} from 'node:fs/promises';
import {execFileSync,spawn} from 'node:child_process';
import {once} from 'node:events';

const localOnly=process.argv.includes('--local');
const jpeg=execFileSync('/usr/bin/ffmpeg',['-nostdin','-v','error','-f','lavfi','-i','color=black:s=1280x720,drawbox=x=185:y=180:w=360:h=360:c=red:t=fill:enable=gte(n\\,12),drawbox=x=735:y=180:w=360:h=360:c=blue:t=fill:enable=gte(n\\,12)','-vf',viewFilter,'-frames:v','1','-c:v','mjpeg','-f','image2pipe','pipe:1']);
const result=Promise.withResolvers();
let captures=0;
const black=execFileSync('/usr/bin/ffmpeg',['-nostdin','-v','error','-f','lavfi','-i','color=black:s=1280x720','-vf',viewFilter,'-frames:v','1','-c:v','mjpeg','-f','image2pipe','pipe:1']);
if(black.length||!jpeg.length)throw Error('Unexpected FFmpeg result');
const routes=companionRoutes(async()=>{
  captures++;
  if(captures===2)throw Error('BLACK_VIEW');
  return jpeg;
});
const check=`
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function poll(ok,label){
 for(let i=0;i<480;i++){
  if(ok())return;
  await delay(50);
 }
 throw Error(label);
}
const result=s=>fetch('/result',{method:'POST',body:s});
try{
 navigator.mediaDevices.getUserMedia=async()=>{throw Error('mic')};
 $('take').click();
 if(active)throw Error('synthetic-click');
 take();
 reset();
 await delay(120);
 if(active||!$('send').hidden)throw Error('cancel');
 take();
 await poll(()=>!$('send').hidden,'preview');
 if($('image').src!==active.jpeg||active.session||active.mic)throw Error('preview-leak');
 await result('PREVIEW '+$('image').naturalWidth+' '+active.jpeg.length);
 if(!$('view').textContent.includes('Färg i bilden'))throw Error('missing colour');
 if(!${localOnly}){
 send();
 await poll(()=>!$('talk').hidden,'analysis');
 const answer=$('answer').textContent.toLowerCase();
 await result('ANSWER '+Number(answer.includes('röd'))+' '+Number(answer.includes('blå')));
 if(!/röd.*blå/s.test(answer))throw Error('colors');
 }
 reset();
 if(active||$('image').hasAttribute('src')||$('answer').textContent)throw Error('clear');
 take();
 clearInterval(active.count);
 await capture(active);
 if(active||!$('status').textContent.includes('svarta rutor')||!$('send').hidden)throw Error('black rejection');
 await result('PASS');
}catch(e){await result('FAIL '+String(e.message).slice(0,30))}
`;
const app=await serve({device:'standalone',route:async(req,res)=>{
  if(localOnly&&req.url==='/open')throw Error('No external session in local mode');
  if(req.url==='/test'){
    res.setHeader('content-type','text/html');
    res.end('<body><script type="module" src="/go.mjs"></script></body>');
    return true;
  }
  if(req.url==='/go.mjs'){
    res.setHeader('content-type','text/javascript');
    res.end("location.assign('/companion')");
    return true;
  }
  if(req.url==='/vision.mjs'){
    res.setHeader('content-type','text/javascript');
    res.end((await readFile('web/vision.mjs','utf8')).replace('submitPicture(a.session,a.jpeg)',"submitPicture(a.session,a.jpeg,'Vilken färg och form ser du till vänster och höger i bilden? Svara kort på svenska.')")+'\n'+check);
    return true;
  }
  if(req.url==='/result'){
    let s='';for await(const chunk of req)s+=chunk;
    res.end();
    console.log(s.slice(0,80));
    if(s==='PASS'||s.startsWith('FAIL'))result.resolve(s==='PASS'&&captures===2);
    return true;
  }
  if(req.url==='/companion'||req.url==='/companion/view')console.log(req.url,req.headers['sec-fetch-site'],req.headers['sec-fetch-mode']);
  return routes(req,res);
}});
const file='./tmp/frame-vision-probe-'+process.pid+'.qml';
let qt;
const timer=setTimeout(()=>result.resolve(false),40000);
try{
  const qml=(await readFile('frame/FrameAI.qml','utf8')).replace('http://127.0.0.1:8765',app.origin).replace('testOnly: false','testOnly: true');
  await writeFile(file,qml,{flag:'wx',mode:0o600});
  qt=spawn('/usr/bin/qml6',[file],{stdio:'ignore'});
  qt.once('exit',()=>result.resolve(false));
  if(!await result.promise)process.exitCode=1;
  console.log('synthetic captures',captures);
}finally{
  clearTimeout(timer);
  if(qt&&qt.exitCode===null){const exited=once(qt,'exit');qt.kill();await exited;}
  await app.close();
  await unlink(file).catch(()=>{});
}