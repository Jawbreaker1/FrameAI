import {Session} from './session.mjs';
import {submitPicture} from './vision-item.mjs';

const $=id=>document.getElementById(id);
const show=(id,text)=>{$(id).textContent=text};
const visible=(...list)=>{
  for(const name of ['take','send','talk','end'])$(name).hidden=!list.includes(name);
};
const grant=document.body.dataset.grant;
delete document.body.dataset.grant;
const guide=$('help').textContent;
const title=$('title').textContent;
let active;
function indicator(id,on,label){
  $(id).classList.toggle('on',on);
  show(id,label);
}
function drop(a){
  a.jpeg=null;
  $('image').hidden=true;
  $('image').removeAttribute('src');
  $('guide').hidden=false;
  show('title',title);
  show('help',guide);
  $('title').classList.remove('count');
}
function reset(reason='Bilden har rensats.'){
  const a=active;
  if(!a)return;
  active=null;
  clearInterval(a.count);
  clearTimeout(a.expiry);
  a.abort.abort();
  drop(a);
  for(const stream of [a.silent?.stream,a.mic,a.remote])stream?.getTracks().forEach(t=>t.stop());
  if(a.audio){a.audio.pause();a.audio.srcObject=null;}
  void a.session?.stop();
  void a.context?.close();
  indicator('view',false,'Bildtagning av');
  indicator('mic',false,'Mikrofon av');
  show('status',reason);
  show('answer','');
  visible('take');
}
function expire(a,seconds){
  clearTimeout(a.expiry);
  a.expiry=setTimeout(()=>{if(active===a)reset('Tiden gick ut. Bilden och sessionen har rensats.')},seconds*1000);
}
async function preview(blob){
  const bitmap=await createImageBitmap(blob);
  const c=document.createElement('canvas');
  try{
    for(const [w,q] of [[1152,.82],[960,.76],[768,.68],[640,.56]]){
      c.width=Math.min(w,bitmap.width);
      c.height=Math.round(bitmap.height*c.width/bitmap.width);
      c.getContext('2d').drawImage(bitmap,0,0,c.width,c.height);
      const url=c.toDataURL('image/jpeg',q);
      if(url.length<=238000)return url;
    }
    throw Error('IMAGE_SIZE');
  }finally{bitmap.close();c.width=c.height=0;}
}
// Check the exact decoded preview locally. Pixel values never go to logs.
function checkPreview(image){
  const c=document.createElement('canvas');
  c.width=96;c.height=54;
  const g=c.getContext('2d');
  g.drawImage(image,0,0,c.width,c.height);
  const rgba=g.getImageData(0,0,c.width,c.height).data;
  let lit=0,colour=0;
  for(let i=0;i<rgba.length;i+=4){
    const hi=Math.max(rgba[i],rgba[i+1],rgba[i+2]);
    if(hi>12)lit++;
    if(hi>40&&hi-Math.min(rgba[i],rgba[i+1],rgba[i+2])>28)colour++;
  }
  c.width=c.height=0;
  if(lit<32)throw Error('DISPLAY_BLACK');
  return colour>52?'Färg i bilden':'Svag eller ingen färg';
}
async function capture(a){
  indicator('view',true,'Läser en bild');
  show('title','Tar bild…');
  try{
    const r=await fetch('/companion/view',{method:'POST',headers:{'X-FrameAI-Grant':grant},
      signal:a.abort.signal,cache:'no-store'});
    if(r.status===422)throw Error('BLACK_VIEW');
    if(!r.ok)throw Error('MIRROR');
    const jpeg=await preview(await r.blob());
    if(active!==a)return;
    a.jpeg=jpeg;
    $('image').src=jpeg;
    await $('image').decode();
    if(active!==a)return;
    const colour=checkPreview($('image'));
    $('image').hidden=false;
    $('guide').hidden=true;
    indicator('view',false,'Bildtagning av · '+colour);
    show('end','Släng bild');
    show('status','Granska hela bilden. Om du väljer Skicka får OpenAI den via din Codex-inloggning. Annars rensas bilden efter 90 sekunder.');
    visible('send','end');
    expire(a,90);
  }catch(e){
    if(active!==a)return;
    if(e.message==='BLACK_VIEW')return reset('SteamVR gav bara svarta rutor. Ingen bild skickades. Kontrollera att rummet syns i headsetet och prova igen med en del av panelen kvar i synfältet.');
    if(e.message==='DISPLAY_BLACK')return reset('Bilden blev svart när den visades i Qt. Ingen bild skickades.');
    reset('Kunde inte läsa SteamVR-vyn. Väck headsetet och prova igen.');
  }
}
function take(){
  if(active)return;
  const a=active={abort:new AbortController()};
  indicator('view',true,'Bildtagning om 5 sekunder');
  visible('end');
  show('end','Avbryt');
  show('status','Bara en bild. Den visas här innan du väljer om den ska skickas.');
  show('help','Titta mot föremålet nu. Låt det hamna mitt i synfältet.');
  $('title').classList.add('count');
  const end=performance.now()+5000;
  show('title','5');
  a.count=setInterval(()=>{
    if(active!==a)return;
    const left=Math.ceil((end-performance.now())/1000);
    if(left>0){show('title',String(left));indicator('view',true,'Bildtagning om '+left+' s');return;}
    clearInterval(a.count);
    if(performance.now()-end>1500)return reset('Bildtagningen avbröts när appen pausades.');
    void capture(a);
  },100);
  expire(a,13);
}
function send(){
  const a=active;
  if(!a?.jpeg||a.session)return;
  visible('end');
  show('end','Avsluta');
  show('status','Ansluter till Codex med ChatGPT på Frame…');
  expire(a,55);
  try{
    a.context=new AudioContext({latencyHint:'interactive'});
    void a.context.resume();
    a.silent=a.context.createMediaStreamDestination();
    a.audio=new Audio();
    a.audio.autoplay=true;
    a.session=new Session(e=>{
      if(a!==active)return;
      if(e.type==='track'){
        a.remote=e.stream;
        a.audio.srcObject=e.stream;
        void a.audio.play().catch(()=>{});
      }
      if(e.type==='error'||e.type==='warning'){
        reset('Kunde inte slutföra analysen. '+String(e.code||'').slice(0,60));return;
      }
      if(e.type==='ready'&&!a.sent){
        try{
          a.sent=true;
          submitPicture(a.session,a.jpeg);
          a.jpeg=null;
          show('status','Bilden skickad. Väntar på svar…');
        }catch{reset('Bilden kunde inte skickas över WebRTC.');}
      }
    },m=>{
      if(active!==a)return;
      if(['response.output_audio_transcript.done','response.audio_transcript.done'].includes(m.type)){
        show('answer',m.transcript||'');
      }
      if(m.type==='response.done'){
        if(m.response?.status==='failed'){reset('Codex kunde inte analysera bilden.');return;}
        if(!a.mic&&!a.asking){
          show('status','Du kan ställa följdfrågor om samma stillbild i två minuter eller avsluta nu.');
          visible('talk','end');
          expire(a,120);
        }
      }
    },'quick');
    void a.session.open('codex',a.silent.stream);
  }catch{reset('Kunde inte starta bildanalys.');}
}
async function talk(){
  const a=active;
  if(!a?.session?.ready||a.asking||a.mic)return;
  a.asking=true;
  visible('end');
  indicator('mic',true,'Öppnar mikrofonen');
  try{
    const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true},video:false});
    if(active!==a){stream.getTracks().forEach(t=>t.stop());return;}
    a.mic=stream;
    const track=stream.getAudioTracks()[0];
    track.onended=()=>{if(active===a) reset('Mikrofonen kopplades från.')};
    await a.session.pc.getSenders().find(s=>s.track?.kind==='audio').replaceTrack(track);
    if(active!==a)return;
    indicator('mic',true,'Mikrofon på · Codex');
    show('status','Prata om samma stillbild. Inga nya bilder tas. Avsluta stänger mikrofonen.');
    expire(a,120);
  }catch{if(active===a)reset('Kunde inte ansluta mikrofonen.');}
}
for(const [id,fn] of Object.entries({take,send,talk,end:()=>reset('Avslutat. Bilden har rensats lokalt.')}))
  $(id).onclick=e=>{if(e.isTrusted)fn()};
window.addEventListener('pagehide',()=>reset());
