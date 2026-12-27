import {installMenus,setChoice} from './menus.mjs';
import {ui,en,show} from './i18n.mjs';
import {prepareSounds} from './canine.mjs';
import {Director} from './director.mjs';
import {Session,post} from './session.mjs';
import {Meter, loopback, estimateOutput, summary, createDogAudio} from './audio.mjs';

import {bodyStatus,startSight,initMemory,memory,lockMemory,showLocale} from './social.mjs';
import {attachFace} from './dog.mjs';
const $=id=>document.getElementById(id);
let current;
let pausedBook,expireBook,expiresAt=0;
function releaseBook(resume=false){
  clearTimeout(expireBook);
  const old=pausedBook;
  pausedBook=undefined;
  if(resume&&Date.now()<expiresAt)return old;
  old?.reset();
}
function renderActivity(){
  const active=current?.session?.activity,book=active?.book||pausedBook;
  const n=book?.rows.length||0;
  $('pauseActivity').disabled=!active||!n;
  $('resumeActivity').hidden=!pausedBook;
  $('resumeActivity').disabled=!!current||$('start').disabled;
  $('clearActivity').disabled=!n&&!active;
  show('activityCount',(pausedBook?(en()?'Paused · ':'Pausad · '):'')+(n?n+(en()?' events':' händelser'):active?'Väntar på en ledtråd':'Tom'));
  const box=$('activityRows');
  box.replaceChildren();
  if(!$('activityPanel').open||!n)return;
  for(const entry of [...book.rows].reverse()){
    const line=document.createElement('p'),remove=document.createElement('button');
    const sec=Math.round((entry.at-book.start)/1000);
    const kind=entry.source==='view'?'Syn':entry.kind==='correction'?'Rättelse':'Samtal';
    line.textContent=Math.floor(sec/60)+' min '+sec%60+' s · '+ui(kind)+' · '+entry.text+' ';
    remove.type='button';remove.textContent=ui('Glöm');
    remove.onclick=()=>{
      if(active)active.reset(entry.id);
      else{
        book.remove(entry.id);
        if(!book.rows.length)releaseBook();
        renderActivity();
      }
    };
    line.append(remove);box.append(line);
  }
}
const device=document.body.dataset.device;
const onFrame=device==='frame';
const standalone=device==='standalone';
const ramLabel=(standalone?'SteamOS':'Windows')+' · Skrivskyddad mätning';
if (standalone || device==='direct') {
  document.querySelector('.tag').textContent=standalone?'Steam Frame · Lokal Codex-inloggning':'Steam Frame · Codex på PC';
  if (standalone) show('ramTitle','Ledigt RAM på Frame');
  show('job',ramLabel);
  $('shutdown').hidden=true;
}
if (onFrame) {
  document.querySelector('.tag').textContent='Steam Frame · Ljud via SSH';
  show('start','Starta på Frame');
  document.title='FrameAI · Ljud på Steam Frame';
}
function hint() {
  if ($('mode').value==='quick') return show('hint',
    (onFrame?'Frame-mikrofonen':'Mikrofonen')+' skickar tal via Codex. Snabbläget kan börja svara om du pausar mitt i en mening.');
  if (onFrame) return show('hint',$('mode').value==='codex'?
    'Starta på Frame öppnar headsetets mikrofon och skickar tal via Codex. Du kan avbryta när som helst.':
    'Du hör din röst i headsetet med fördröjning. Stoppa om det uppstår rundgång.');
  show('hint',$('mode').value==='codex'?
    'Tryck på Starta en gång. Du kan prata när som helst, även mitt i ett svar. Ljudet skickas via Codex.':
    'Använd hörlurar. Du hör din röst med en kort fördröjning. Ljudet stannar på enheten.');
}
function draw() {
  const canvas=$('wave'), c=canvas.getContext('2d');
  c.clearRect(0,0,750,108);
  const a=current;
  const level=Math.min(1,6*Math.max(a?.input?.level||0,a?.output?.level||0));
  const motion=window.matchMedia('(prefers-reduced-motion: reduce)').matches?0:performance.now()/190;
  c.lineWidth=5;
  c.lineCap='round';
  for(let i=0;i<75;i++){
    const strength=Math.sin(i*Math.PI/74);
    const h=1+strength**2*(3+7*Math.abs(Math.cos(i*.43))+40*level*Math.abs(Math.sin(i*.62+motion)));
    c.strokeStyle='rgba(114,236,202,'+(.18+strength*.8)+')';
    c.beginPath(); c.moveTo(i*10+5,54-h); c.lineTo(i*10+5,54+h); c.stroke();
  }
  if(a) a.frame=requestAnimationFrame(draw);
}
function displayTimes(a) {
  a.stats.forEach((list,k)=>{
    const stats=summary(list);
    show('n'+k,list.length);
    show('mid'+k,stats?.median??'–');
    show('p'+k,stats?.p95??'–');
  });
}
function transcript(role,text) {
  if (!text.trim()) return;
  const p=document.createElement('p'), b=document.createElement('b');
  b.textContent=role==='user'?ui('Du'):'FrameAI';
  b.className=role==='user'?'user':'';
  p.append(b,text);
  const chat=$('chat');
  chat.querySelector('.empty')?.remove();
  chat.append(p);
  while (chat.childElementCount>30) chat.firstElementChild.remove();
  chat.scrollTop=chat.scrollHeight;
}
function status(a) {
  if (!a.ready || current!==a) return;
  if(a.mode==='silent')return show('state',a.dog?.roomPilot?'Tyst rumsläge':'Tyst sällskap');
  const text=a.input?.active?'Hör dig':a.mode==='loop'?'Lokal ljudloop':
    a.output?.active && !a.output.muted?'Talar och lyssnar':'Lyssnar';
  show('state',text);
  $('cancel').disabled=a.mode==='loop'||!(a.output?.active||a.responding||a.playing);
}
function inputLevel(a,active,t) {
  if (!a.ready || current!==a) return;
  if (a.mode==='codex') {
    a.output?.duck(active);
    clearTimeout(a.silence);
    if (active) {
      a.effect?.stop();show('reactionState','');
      a.interrupt=(a.output?.active||a.playing) && !a.output?.muted ? t : null;
      a.turnEnd=null;
      a.skip=!!(a.output?.active||a.playing||a.working);
      a.pending=null;
      show('problem','');
    } else {
      a.pending={end:t,tool:false,skip:a.skip};
      a.silence=setTimeout(()=>{
        if (current!==a || !a.pending) return;
        a.pending=null;
        show('problem','Inget svarsljud på 15 sekunder. Prova igen eller stoppa och starta om.');
        status(a);
      },15000);
    }
  }
  status(a);
}
function receive(a,stream) {
  a.output?.close();
  a.output=new Meter(a.context,stream,true,(active,t)=>{
    if (current!==a) return;
    if(active)a.session?.trace?.add('audio_detected',{reply:a.session.trace.reply});
    if (active && a.pending) {
      const ms=Math.round(estimateOutput(a.context,t)-a.pending.end);
      if (!a.pending.skip && ms>0) {
        a.stats[Number(a.pending.tool)].push(ms);
        const first=Math.round(a.turnEnd-a.pending.end);
        show('split',first>0 && first<=ms ?
          'Senast '+ms+' ms · Talslut '+first+' + svarsljud '+(ms-first) : 'Senast '+ms+' ms');
        displayTimes(a);
      }
      a.pending=null;
      clearTimeout(a.silence);
    }
    status(a);
  },a.spatial?.input??a.device?.speaker);
}
const explanations={
  DOG_START:'Kunde inte visa hunden. Kontrollera att golvprovet är installerat och inte redan körs.',
  DOG_TIMEOUT:'Hunden fick ingen giltig golvposition. Kontrollera att headsetet är på.',
  DOG_EXIT:'Hunden har stängts.',
  HEADSET_OFF:'Headsetet togs av. Samtalet avslutades.',
  FRAME_CONFIG:'SSH-konfigurationen för Steam Frame saknas.',
  FRAME_AUTH:'Kontrollera den sparade SSH-anslutningen till Steam Frame.',
  FRAME_LINK:'Ljudlänken bröts. Kontrollera headsetet och starta om samtalet.',
  FRAME_OFFLINE:'Väck Steam Frame och kontrollera att den är på samma nätverk.',
  BUSY:'En annan session är öppen. Stoppa den först.',
  CHATGPT_REQUIRED:'Logga in med ChatGPT i Codex.',
  NotAllowedError:'Tillåt mikrofonen i webbläsaren och på enheten.',
  NotFoundError:'Ingen mikrofon hittades.',
  NotReadableError:'Windows kunde inte öppna mikrofonen.',
  TIMEOUT:'Tidsgränsen passerades.',
  NETWORK:'Kontrollera anslutningen.',
  ICE_FAILED:'WebRTC kunde inte upprätta medieförbindelsen.'
};
function move(a,id,serial=0){
  a.action=id;
  a.actionId=serial;
  setChoice($('bodyAction'),String(id));
}
function lookupStatus(a,e){
  if(e.status==='cancelled')a.searches.clear();
  else if(e.status==='withdrawn')a.searches.delete(e.job);
  else a.searches.set(e.job,e);
  while(a.searches.size>4){
    const old=[...a.searches.values()].find(x=>['ready','failed'].includes(x.status));
    if(!old)break;
    a.searches.delete(old.job);
  }
  $('searchBox').hidden=!a.searches.size;
  $('searchRows').replaceChildren();
  for(const entry of a.searches.values()){
    const row=document.createElement('p');
    row.textContent=entry.query+' · '+(entry.status==='progress'?'Funderar …':entry.status==='started'?'Tänker …':entry.status==='failed'?'Kunde inte verifiera uppgiften.':entry.summary);
    for(const url of entry.sources||[]){
      const line=document.createElement('small');
      line.style.display='block';line.style.overflowWrap='anywhere';line.textContent=url;
      row.append(line);
    }
    $('searchRows').append(row);
  }
}
function gazeStatus(a,e){
  const on=$('gaze').checked;
  const code=on?e?.eyes||0:0;
  if(a&&code===4)a.sawGaze=true;
  const status=['Slås på när hunden är igång. Blicken stannar på Frame.',
    'SteamVR gav inget stöd för ögonspårning.',
    'Stäng Steam-menyn för att ge hunden fokus.'+(a?.sawGaze?' Blick bekräftad tidigare under passet.':''),
    'Väntar på giltig blick från SteamVR. Kontrollera ögonspårning och kalibrering på Frame.',
    'Blick bekräftad av SteamVR · endast på Frame.'];
  show('gazeChoice',on?'På':'Av');
  $('gazeState').dataset.status=String(code);
  show('gazeState',!on?'Av · Du kan slå på blicken när som helst. Blicken stannar på Frame.':status[code]);
}
function toyStatus(a,e){
  const state=e?.toy||0;
  // A delayed status for the old position must not consume a new button press.
  if(a&&state>0&&(e.serial===a.actionId||[2,3,4,5].includes(state)))a.toyPending=false;
  const pending=a?.toyPending;
  const held=state>=2&&state<=5;
  $('teddy').disabled=!!a&&(!a.dogReady||held||!!pending);
  show('teddy',!a?'Visa hund och nalle tyst':pending?'Tar fram nallen…':held?'Nallen är framme':
    state===1||state===6?'Hämta nallen':'Ta fram nallen');
  const label=['Tryck för att ta fram nallen vid hundens tassar.','Nallen ligger vid tassarna.',
    'Han bär nallen i munnen.','Du håller nallen.','Han vill ha tillbaka nallen!','Han gosar med nallen.','Nallen är på väg ner eller ligger en bit bort.'];
  const stage=['','Väntar på att headsetet tas på.','SteamVR pausar visningen.',
    'Huvudspårning saknas.','Väntar på golvet.','SteamVR visar inte appen just nu.'][e?.stage||0];
  const buttons=e?.buttons===2?' X på höger kontroll eller ↓ på vänster tar fram nallen.':
    e?.buttons===1?' Tryck ↓ på vänster kontroll för nallen.':'';
  show('toyState',!a?'Startar utan mikrofon eller kamera.':
    ui(stage||(pending?'Väntar på att nallen ska visas.':label[state]))+' '+
    ui(e?.focused===false&&!stage?'Stäng Steam-menyn för att använda kontrollerna.':buttons.trim()));
  $('toyState').dataset.toy=String(state);
}
function presentToy(a){
  a.toyPending=true;
  toyStatus(a);
  void a.session.move(3,'manual');
}
function event(a,e) {
  if (a!==current) return;
  switch(e.type) {
    case 'traceFailed':
      show('traceInfo',en()?'Local log stopped':'Loggningen avbröts');break;
    case 'handover':
      $('switchStatus').dataset.state=e.state;
      show('switchStatus',e.state==='warming'?(en()?'Preparing voice connection':'Förbereder röstanslutning'):
        e.state==='kept'?(en()?'Kept current connection':'Behöll aktuell anslutning'):
        (en()?'Voice reconnections · ':'Röstbyten · ')+e.changes);
      break;
    case 'dogAudio': a.spatial?.move(e.offset);break;
    case 'lookup': lookupStatus(a,e); break;
    case 'quietReply':
      a.output?.mute(true);a.pending=null;clearTimeout(a.silence);break;
    case 'reaction':
      show('reactionState',e.played?'Hundljud · '+({growl:'Morr',bark:'Skall',double:'Dubbelskall',whine:'Gny',snort:'Fnys',sigh:'Suck',puff:'Fis'})[e.sound]:'Hundljud av');
      break;
    case 'references': {
      const row=document.createElement('p');
      row.style.overflowWrap='anywhere';
      row.textContent=e.subject+' · '+e.sources.join(' · ');
      $('sourceRows').append(row);
      break;
    }
    case 'thought': show('thought',e.active?'Funderar på något eget …':'');break;
    case 'visionJob': show('visionJob',e.active?'Tittar närmare · Codex granskar bilden …':'');break;
    case 'acting': a.acting={id:e.id,strength:e.strength,until:performance.now()+2800}; break;
    case 'move': move(a,e.action,e.serial); break;
    case 'toyButton':
      if(a.dogReady&&!a.toyPending&&![2,3,4,5].includes(a.session.body?.toy))presentToy(a);
      break;
    case 'activity': renderActivity();break;
    case 'body': if(e.pose===10)show('strokeHint','');bodyStatus(e);gazeStatus(a,e);toyStatus(a,e);break;
    case 'language':showLocale(e.locale);break;
    case 'profile':{
      show('petName',e.name);
      const note=e.saved?' · sparat på Frame':e.op==='name'||e.op==='bind'?' · gäller bara nu':'';
      if(en())show('identityState',e.name+' · '+(e.place?e.place+(e.linked?' (known wifi)':' (this call)'):'Place unknown')+
        (e.saved?' · saved on Frame':note?' · this call only':''));
      else show('identityState',e.name+' · '+(e.place?e.place+(e.linked?' (känt wifi)':' (detta samtal)'):'Ort okänd')+note);
      if(e.saved||e.op==='forgetPlace')void memory();
      break;
    }
    case 'remembered': void memory();break;
    case 'roomDone':if(a.dog?.roomPilot)void stop();break;
    case 'roomStatus':{
      if(!a.dog?.roomPilot)break;
      const phase=['','Stäng Steam-menyn för att se hunden','Väntar på headsetet','Väntar på huvudspårning','Titta framåt för att placera hunden','Står eller sitter på golvet','Följer spåret'][e.phase];
      if(e.phase!==1)a.lastRoomPhase=phase;
      a.trialFrames=(a.trialFrames||0)+e.frames;
      a.roomAccepted||=e.visible;
      const view=e.view<0?'':e.view?' · Room View på':' · Room View av';
      const detail=e.phase===1&&a.lastRoomPhase?' · Senast utanför menyn · '+a.lastRoomPhase:'';
      show('roomStatus','Tyst rumsläge · '+phase+detail+view+(a.roomAccepted?' · Stereo rapporterad':''));
      break;
    }
    case 'dogLinked':
      if(a.dog?.roomPilot)break;
      a.face=attachFace(a,post,()=>{if(current===a)void stop('Kontakten med hunden bröts.');});
      break;
    case 'dogReady':
      a.dogReady=true;
      if(a.dog?.roomPilot){
        a.ready=true;status(a);
        // Only offer the switch once the local session has opened. A second
        // renderer cannot claim the .run lock until the first has exited.
        $('talk').disabled=$('quiet').disabled=false;
        show('connection','Lokalt på Frame · Tyst rumsprov · Stoppar efter 3 minuter');
        break;
      }
      $('stroke').disabled=$('center').disabled=false;
      if(a.startWithToy)presentToy(a);else toyStatus(a);
      if(a.mode==='silent'){
        a.ready=true;status(a);show('connection','Lokalt på Frame · Ingen röstsession');
      }else if(a.voiceReady)activate(a);
      break;
    case 'dogStatus':
      show('petStatus',e.width+' × '+e.height+(en()?' per eye · ':' per öga · ')+e.msaa+'× MSAA · '+e.hz+' Hz · '+e.fps+(en()?' FPS · p95 ':' bilder/s · p95 ')+e.p95+' ms · '+e.late+(en()?' late':' sena'));
      break;
    case 'local': a.voice=e.voice; show('connection','ChatGPT-inloggning verifierad'); break;
    case 'thread': show('connection','Startar Codex Realtime…'); break;
    case 'sdp': show('connection','Ansluter ljud via WebRTC…'); break;
    case 'rtc':
      if (e.state==='disconnected') {
        show('connection','WebRTC tappade kontakten');
        clearTimeout(a.reconnect);
        a.reconnect=setTimeout(()=>stop('WebRTC · Avbruten anslutning'),8000);
      } else if (e.state==='connected') {
        clearTimeout(a.reconnect);
        if (a.ready) show('connection',a.connection);
      }
      break;
    case 'track': receive(a,e.stream); break;
    case 'loop':
    case 'ready':
      if (a.mode==='loop') {
        a.loop=loopback(a.context,a.stream);
        receive(a,a.loop.stream);
        a.connection='På enheten · Ingen AI-anslutning';
      } else {
        a.connection=(en()?'Connected · ':'Ansluten · ')+(e.model||'Codex')+' · '+a.voice+
          (en()?(e.detection==='semantic_vad'?' · Semantic VAD':' · Silence detection'):(e.detection==='semantic_vad'?' · Semantisk taldetektering':' · Tystnadsdetektering'));
      }
      if (onFrame) {
        show('connection','Ansluter till Steam Frame…');
        show('mic','Öppnar Frame-mikrofon');
        a.device.connect(a.session.id,()=>activate(a),code=>{
          if (current===a) void stop(explanations[code]||code);
        },ms=>{
          if (current===a) show('queue','Frame · Längsta uppspelningskö i ljudröret senaste sekunden '+ms+' ms');
        });
      } else activate(a);
      break;
    case 'measuring':
      a.working=e.job;
      if (e.source!=='manual' && a.pending) a.pending.tool=true;
      $('ram').disabled=true;
      show('value','Mäter…');
      show('job','Du kan fortsätta prata under mätningen.');
      break;
    case 'ram':
    case 'ramFailed':
      if (e.job!==a.working) break;
      a.working=null;
      $('ram').disabled=false;
      show('value',e.free?e.free+' GiB':'–');
      show('job',e.free?(e.source==='codex'?'Codex-agent':'Lokalt testverktyg')+' · Lägst '+e.min+' GiB':'Mätningen misslyckades.');
      break;
    case 'transcript': {
      if(e.role==='user'||!a.session?.quietReply)transcript(e.role,e.text);
      break;
    }
    case 'turnEnd': a.turnEnd=e.at; break;
    case 'cleared':
      a.acting=null;
      a.cleared=true;
      if (a.interrupt!=null && e.at>=a.interrupt && e.at-a.interrupt<2500) {
        a.stats[2].push(Math.round(e.at-a.interrupt));
        displayTimes(a);
      }
      a.interrupt=null;
      break;
    case 'playback':
      if(!e.responding&&!e.playing&&a.session?.director)a.session.director.initiated=false;
      a.responding=e.responding;
      a.playing=e.playing;
      if(e.newResponse)a.cleared=false;
      if (e.newResponse && a.output) {
        a.output.mute(!!a.session?.quietReply);
        if (a.input?.active) a.output.duck(true);
      }
      status(a);
      break;
    case 'warning': case 'agentError':
      if(e.code==='MEMORY_WRITE'||e.code==='MEMORY_READ'){
        show('memoryInfo','Kunde inte läsa eller spara minnet.');break;
      }
      if(e.code==='LANGUAGE_SESSION_ONLY'){
        show('problem','Kunde inte spara språkvalet. Det gäller bara i detta samtal.');break;
      }
      show('problem',(e.type==='warning'?'Röst':'Agent')+' · '+e.code); break;
    case 'error': void stop([e.stage,e.code,e.rpc,explanations[e.code]].filter(Boolean).join(' · ')); break;
  }
}
function activate(a) {
  if(a!==current) return;
  a.voiceReady=true;
  if(a.dog&&!a.dogReady){show('connection','Väntar på hunden…');return;}
  a.ready=true;
  if(a.dog?.reactions&&!a.session.director){
    const director=a.session.director=new Director(a,$);director.start();
    $('peace').disabled=false;
  }
  if(a.dog?.sight&&!a.closeSight)a.closeSight=startSight(a);
  a.stream.getAudioTracks()[0].enabled=true;
  if(a.session.senderTrack)a.session.senderTrack.enabled=true;
  $('mic').dataset.live='1';
  show('mic',onFrame?'Frame-mikrofon på':'Mikrofon på');
  show('connection',a.connection);
  $('ram').disabled=false;
  status(a);
}
const canTrace=standalone&&document.body.dataset.journal==='true';
$('traceControls').hidden=!canTrace;
$('clearTrace').onclick=async()=>{
  if(current||!canTrace)return;
  $('clearTrace').disabled=true;
  const r=await post('clear-trace',{id:crypto.randomUUID()}).catch(()=>null);
  if(!current){
    show('traceInfo',r?.ok?(en()?'Log deleted':'Logg raderad'):(en()?'Could not delete log':'Kunde inte radera logg'));
    $('clearTrace').disabled=false;
  }
};
function lockControls(on){
  $('traceOn').disabled=$('clearTrace').disabled=on;
  for(const id of ['quiet','talk','voice','style','companion'])$(id).disabled=on;
  const trial=!!current?.dog?.roomPilot;
  $('roomTrial').disabled=on&&!trial;
  show('roomTrial',trial?'Stoppa rumsläget':'Starta Bosse i rumsläge (tyst)');
  $('roomHelp').hidden=!trial;
  if(trial)show('roomHelp','Vanligt samtal avslutar rumsläget och startar mikrofonen'+
    ($('sight').checked?' med bilddelning till Codex.':' utan bilddelning.'));
  show('talk',trial?'Byt till vanligt samtal':'Prata med hunden');
  show('quiet',trial?'Byt till vanlig tyst visning':'Visa hunden tyst');
  for(const id of ['bodyAction','face','intensity','gaze','petArea','haptics'])$(id).disabled=trial;
  if(trial){
    show('roomStatus','Startar tyst · Stäng Steam-menyn för att se honom');
    show('gazeState','Ögonspårning är av i rumsläget.');
    show('gazeChoice','Av');
    show('toyState','Nallen finns i det vanliga läget.');
  }
  lockMemory(on);
  $('language').disabled=on;
  $('room').disabled=on;
  $('autoLook').disabled=on;
  $('weather').disabled=on;
  $('curiosity').disabled=on;
  $('reflect').disabled=on;
  $('autoSwap').disabled=$('extraFilter').disabled=on;
  $('explore').disabled=on;
  $('recent').disabled=on;
  $('activity').disabled=on;
  $('sourceRows').replaceChildren();$('contextSources').open=false;
  $('abortSearch').disabled=!on;
  show('thought','');
  show('identityState','');
  $('sight').disabled=on&&!current?.dog?.sight;
  $('teddy').disabled=$('stroke').disabled=$('center').disabled=true;
  $('peace').disabled=true;show('peace','Lugn i 5 min');show('reactionState','');
  show('visionJob','');show('bodyStatus','');delete $('bodyStatus').dataset.pose;
  show('petStatus','');show('strokeHint','');
  if(standalone&&!trial){gazeStatus(current);if(!on)toyStatus(null)}
}
function setExpression(a){
  a.expression=Number($('face').value);
  a.strength=Number($('intensity').value);
  a.acting=null;
  a.override=null;
}
async function start(pet='',startWithToy=false,resume=false) {
  if(current||$('start').disabled) return;
  const pace=$('mode').value==='quick'?'quick':'natural';
  const trial=pet==='roomTrial';
  const dog=pet?{locale:$('language').value,roomPilot:trial,haptics:trial?0:Number($('haptics').value),gaze:!trial&&$('gaze').checked,voice:$('voice').value.toLowerCase(),style:$('style').value,
    trace:pet==='talk'&&canTrace&&$('traceOn').checked,
    autoSwap:pet==='talk'&&$('autoSwap').checked,
    extraFilter:pet==='talk'&&$('extraFilter').checked,
    activity:pet==='talk'&&$('activity').checked,
    reflect:pet==='talk'&&$('reflect').checked,explore:pet==='talk'&&$('explore').checked&&$('curiosity').checked&&$('autoLook').checked&&$('sight').checked,
    autoLook:pet==='talk'&&$('autoLook').checked,recent:pet==='talk'&&$('recent').checked,
    curiosity:pet==='talk'&&$('curiosity').checked,weather:pet==='talk'&&$('weather').checked,room:pet==='talk'&&$('room').checked,reactions:pet==='talk',memory:pet==='talk'&&$('memoryOn').checked,sight:pet==='talk'&&$('sight').checked}:undefined;
  const mode=trial||pet==='silent'?'silent':!dog&&$('mode').value==='loop'?'loop':'codex';
  const book=trial?undefined:releaseBook(resume&&dog?.activity);
  if(resume&&!book){renderActivity();return}
  const a=current={mode,dog,startWithToy,stats:[[],[],[]]};
  renderActivity();
  if(dog){
    a.initiative=()=>Number($('initiative').value);
    a.searches=new Map();
    setExpression(a);move(a,Number($('bodyAction').value));
  }
  lockControls(true);
  show('split','Senaste svar · –');
  show('traceInfo','');
  show('switchStatus','');delete $('switchStatus').dataset.state;
  show('queue','');
  $('shutdown').disabled=$('mode').disabled=$('start').disabled=true;
  $('stop').disabled=false;
  $('chat').replaceChildren();
  show('problem',''); show('value','–'); show('job',ramLabel);
  displayTimes(a);
  show('state','Startar');
  if(mode==='silent'){
    show('connection','Placerar hunden…');
    a.session=new Session(e=>event(a,e),undefined,pace,dog);
    void a.session.open('silent');
    return;
  }
  show('connection',onFrame?'Förbereder ljudlänk…':'Väntar på mikrofonåtkomst…');
  show('mic','Begär åtkomst');
  try {
    a.context=new AudioContext(onFrame?{latencyHint:'interactive',sampleRate:24000}:{latencyHint:'interactive'});
    await a.context.resume();
    if (a!==current) return;
    if(standalone&&a.dog){
      a.spatial=createDogAudio(a.context,$('spatial').checked,mode=>{
        show('soundPosition',({off:'Centrerat ljud',waiting:'Väntar på position · Centrerat ljud',
          hrtf:'3D-ljud · Följer munnen',stereo:'Stereopanorering',mono:'Centrerat ljud · 3D saknas'})[mode]);
      });
    }
    if(a.dog?.reactions)void prepareSounds(a);
    if ((!onFrame && !navigator.mediaDevices?.getUserMedia) || (a.mode==='codex' && !window.RTCPeerConnection)) {
      return stop('Webbläsaren saknar stöd för mikrofon eller WebRTC på den här adressen.');
    }
    if (onFrame) {
      const {frameDevice}=await import('./frame.mjs');
      if (current!==a) return;
      a.device=await frameDevice(a.context);
    }
    const stream=onFrame?a.device.stream:await navigator.mediaDevices.getUserMedia({audio:{
      echoCancellation:true,noiseSuppression:true,autoGainControl:true
    },video:false});
    if (a!==current) { a.device?.close(); stream.getTracks().forEach(t=>t.stop()); return; }
    a.stream=stream;
    const track=stream.getAudioTracks()[0];
    track.enabled=false;
    track.onended=()=>{ if (a===current) void stop('Mikrofonen kopplades från.'); };
    show('mic','Mikrofon pausad');
    $('mic').classList.add('on');
    show('connection','Startar lokal session…');
    a.input=new Meter(a.context,stream,false,(active,t)=>inputLevel(a,active,t));
    draw();
    a.session=new Session(e=>event(a,e),undefined,pace,dog,book);
    a.session.busy=()=>!!(a.output?.active||a.input?.active||a.playing||a.responding||a.effect);
    void a.session.open(a.mode,stream);
  } catch(e) { if (a===current) await stop(explanations[e.name]||e.name); }
}
let leavingPage=false;
async function chooseDog(mode){
  if(current?.dog?.roomPilot){
    if(!current.dogReady)return;
    await stop();
    if(leavingPage||current||$('start').disabled)return;
  }
  return start(mode);
}
async function stop(reason='',pause=false) {
  const a=current;
  if(!a) return;
  current=null;
  if(a.dog?.roomPilot){
    $('roomTrial').disabled=$('talk').disabled=$('quiet').disabled=true;
    const result=a.trialFrames?a.trialFrames+' stereopar skickade'+(a.roomAccepted?' · SteamVR tog emot båda lagren':''):
      'Ingen bekräftad bild · '+(a.lastRoomPhase||'Stäng Steam-menyn under provet');
    show('roomStatus',reason?'Rumsläget avbröts · '+reason:'Rumsläget avslutat · '+result);
  }else pausedBook=a.session?.activity?.close(pause||!!reason);
  if(pausedBook&&!a.dog?.roomPilot){
    expiresAt=Date.now()+900000;
    expireBook=setTimeout(()=>{releaseBook();renderActivity()},900000);
  }
  renderActivity();
  clearTimeout(a.reconnect);
  clearTimeout(a.silence);
  cancelAnimationFrame(a.frame);
  a.session?.director?.stop();a.closeSight?.();
  a.face?.close();
  if(a.dog){lookupStatus(a,{status:'cancelled'});setChoice($('bodyAction'),'0')}
  a.device?.close();
  a.stream?.getTracks().forEach(t=>t.stop());
  a.input?.close(); a.output?.close(); a.loop?.close();
  if(a.spatial){a.spatial.close();show('soundPosition','Röst och hundljud under samtal')}
  void a.context?.close();
  $('mic').dataset.live='0';
  $('mic').classList.remove('on');
  show('mic','Mikrofon av');
  show('state','Avslutar…');
  $('stop').disabled=$('cancel').disabled=$('ram').disabled=true;
  if(a.working) {show('value','–'); show('job','Mätning avbruten');}
  show('problem',reason);
  $('chat').replaceChildren();
  draw();
  await a.session?.stop();
  lockControls(false);
  if(a.dog&&standalone)void memory();
  show('state',reason?'Samtalet avbröts':pausedBook?'Pausad i upp till 15 minuter':'Samtalet avslutat');
  show('connection','Frånkopplad');
  $('shutdown').disabled=$('mode').disabled=$('start').disabled=false;
  renderActivity();
}
$('shutdown').onclick=async()=>{
  if (current) return;
  $('shutdown').disabled=$('mode').disabled=$('start').disabled=true;
  const r=await post('shutdown',{id:crypto.randomUUID()}).catch(()=>null);
  if (!r?.ok) {
    $('shutdown').disabled=$('mode').disabled=$('start').disabled=false;
    show('problem',r?.status===409?'Stoppa aktivt samtal först.':'Kan inte nå den lokala servern.');
    return;
  }
  show('state','Testservern stängd');
  show('connection',onFrame?'Kör Starta-Frame.cmd i FrameAI-mappen för att börja igen.':'Kör node server.mjs i FrameAI-mappen och ladda om sidan för att börja igen.');
  show('hint',''); show('problem','');
};
if (standalone) {
  initMemory();
  $('sofa').hidden=false;
  $('quiet').onclick=()=>chooseDog('silent');
  $('spatial').onchange=()=>current?.spatial?.enable($('spatial').checked);
  $('roomTrial').onclick=()=>current?.dog?.roomPilot?stop():start('roomTrial');
  $('talk').onclick=()=>chooseDog('talk');
  $('pauseActivity').onclick=()=>stop('',true);
  $('resumeActivity').onclick=()=>start('talk',false,true);
  $('activityPanel').ontoggle=renderActivity;
  $('clearActivity').onclick=()=>{current?.session?.activity?.reset();releaseBook();renderActivity()};
  $('activity').onchange=()=>{if(!$('activity').checked){releaseBook();renderActivity()}};
  for(const id of ['sight','recent'])$(id).addEventListener('change',()=>{
    if(!pausedBook||$(id).checked)return;
    pausedBook.forgetSight();
    if(!pausedBook.rows.length)releaseBook();
    renderActivity();
  });
  try{
    const saved=localStorage.getItem('frameai.pet.vibration');
    if(saved!==null&&/^[0-3]$/.test(saved))$('haptics').value=saved;
  }catch{}
  $('haptics').onchange=()=>{
    if(current?.dog&&!current.dog.roomPilot)current.dog.haptics=Number($('haptics').value);
    try{localStorage.setItem('frameai.pet.vibration',$('haptics').value)}catch{}
  };
  $('gaze').onchange=()=>{
    if(current?.dog){current.dog.gaze=$('gaze').checked;current.sawGaze=false}
    gazeStatus(current);
  };
  $('teddy').onclick=()=>{
    if(!current)return void start('silent',true);
    if(current.dogReady&&!current.toyPending)presentToy(current);
  };
  $('stroke').onclick=()=>{
    if(!current?.dog||current.dog.roomPilot)return;
    const zone=Number($('petArea').value);
    if(zone===5&&current.session.body?.pose!==10){
      show('strokeHint','Välj Visa magen först och vänta tills han ligger på rygg.');return;
    }
    show('strokeHint','');
    current.strokeZone=zone;current.strokeUntil=performance.now()+1550;
  };
  $('petArea').onchange=()=>show('strokeHint','');
  $('center').onclick=()=>current?.face?.center();
  $('bodyAction').onchange=()=>{if(current?.dog)void current.session?.move(Number($('bodyAction').value))};
  $('peace').onclick=()=>{const d=current?.session?.director;if(d)d.pause(!d.quietUntil)};
  $('sounds').onchange=()=>{if($('sounds').value==='0')current?.effect?.stop()};
  $('abortSearch').onclick=()=>current?.session?.cancelSearch();
  $('face').onchange=$('intensity').onchange=()=>{if(current?.dog)setExpression(current);};
  $('mode').value='quick';
  show('start','Bara röst');
  $('companion').hidden=false;
  $('companion').onclick=()=>{
    if(current) {show('problem','Stoppa samtalet innan du öppnar Companion.');return;}
    location.assign('/companion');
  };
}
installMenus(document);
$('mode').onchange=hint;
$('start').onclick=()=>start();
$('stop').onclick=()=>stop();
$('cancel').onclick=()=>{
  const a=current;
  if(!a) return;
  a.output?.mute(true);
  a.interrupt=null;
  a.effect?.stop();a.session.cancel();
  a.pending=null;
  a.playing=a.responding=false;
  status(a);
};
$('ram').onclick=()=>current?.session.ram().catch(()=>show('problem','Ingen kontakt med den lokala servern.'));
window.addEventListener('pagehide',()=>{leavingPage=true;releaseBook();void stop()});
window.addEventListener('pageshow',()=>{leavingPage=false});
hint();
draw();
