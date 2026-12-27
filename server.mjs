import { createServer } from 'node:http';
import { bosseIcon } from './web/icon.mjs';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { CodexVoice } from './adapters/codex.mjs';
import { Lookups } from './adapters/research.mjs';
import {RecentSight} from './core/recent.mjs';
import {SceneNotes} from './core/scene.mjs';
import {Visit} from './core/visit.mjs';
import {distillActivity} from './core/activity.mjs';
import { Reflection } from './core/reflection.mjs';
import { Curiosity } from './core/curiosity.mjs';
import { resolveProfile,verifySwitch } from './adapters/profile.mjs';
import {SceneAttention} from './core/focus.mjs';
import { localeTag } from './web/dog.mjs';
import { Presence } from './core/presence.mjs';
import { Room } from './core/room.mjs';
import { Diagnostics } from './core/diagnostics.mjs';
import {VoicePair,audioOffer} from './core/voice-pair.mjs';

const pages = new Map([['/i18n.mjs','i18n.mjs'],['/menus.mjs','menus.mjs'],['/handover.mjs','handover.mjs'],['/call-trace.mjs','call-trace.mjs'],['/reflection.mjs','reflection.mjs'],['/activity.mjs','activity.mjs'],['/moments.mjs','moments.mjs'],['/director.mjs','director.mjs'],['/canine.mjs','canine.mjs'],['/social.mjs','social.mjs'],['/vision-item.mjs','vision-item.mjs'],['/', 'index.html'], ['/app.mjs','app.mjs'], ['/dog.mjs','dog.mjs'], ['/audio.mjs','audio.mjs'],
  ['/frame.mjs','frame.mjs'],['/pcm.mjs','pcm.mjs'],['/style.css','style.css'], ['/session.mjs','session.mjs']]);
const types = {html:'text/html',mjs:'text/javascript',css:'text/css'};

export async function serve({port=0, Voice=CodexVoice, memory, journal, readProfile=resolveProfile, checkSwitch=verifySwitch, wifi=async()=>'', capture, streamMirror, readScene, distill=distillActivity, describeVisit, identify, landmark, consider, reflect, search, testRoute, route=testRoute, handshakeMs=35000, frame, startDog, device='pc'}={}) {
  let active, origin, weatherAfter=0;
  const server = createServer(async (req,res) => {
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Permissions-Policy','camera=(), microphone=(self)');
    res.setHeader('Content-Security-Policy',"default-src 'self'; connect-src 'self' ws://127.0.0.1:"+server.address().port+"; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; object-src 'none'");
    const reply = (status, data='') => { res.writeHead(status); res.end(data); };
    const navigation=req.method==='GET' && req.url==='/' && req.headers['sec-fetch-mode']==='navigate';
    if ('http://'+req.headers.host !== origin ||
        (req.headers.origin && req.headers.origin !== origin) ||
        (!navigation && req.headers['sec-fetch-site'] && !['same-origin','none'].includes(req.headers['sec-fetch-site']))) return reply(403);
    try {
      if (route && await route(req,res)) return;
      if (req.method === 'GET' && req.url === '/bosse.svg') {
        res.setHeader('Content-Type','image/svg+xml');
        return reply(200,bosseIcon());
      }
      if (req.method === 'GET' && pages.has(req.url)) {
        const name = pages.get(req.url);
        res.setHeader('Content-Type',types[name.split('.').at(-1)]+'; charset=utf-8');
        const file=await readFile(new URL('./web/'+name,import.meta.url),'utf8');
        const target=frame?'frame':device;
        return reply(200,name==='index.html'?file.replace('<body>','<body data-device="'+target+'"'+(journal&&target==='standalone'?' data-journal="true"':'')+'>'):file);
      }
      if (req.method !== 'POST' || req.headers.origin !== origin ||
          req.headers['content-type'] !== 'application/json') return reply(403);
      let body='';
      req.setEncoding('utf8');
      for await (const chunk of req) {
        body+=chunk;
        if (body.length>65536) return reply(413);
      }
      const {id,sdp,mode,source,dog,pose,center,job,query,sight,frameId,reason,stroke,strokeZone=1,haptics=2,toy,dropToy,eyes,change,kind,text,recent,includeMemory,autoLook,follow,turn,roam,locale,rows} = JSON.parse(body);
      if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/.test(id)) return reply(400);
      if(req.url==='/clear-trace'&&device==='standalone'&&journal){
        if(active)return reply(409);
        journal.remove();return reply(204);
      }
      if(req.url==='/memory'&&device==='standalone'&&memory){
        if(active&&change?.op!=='list')return reply(409);
        const data=memory.act(change);
        return reply(200,JSON.stringify({...data,places:data.places.map(({key,place})=>({key,place}))}));
      }
      if (req.url === '/shutdown') {
        if (active) return reply(409);
        res.once('finish',()=>server.close());
        return reply(204);
      }
      if (req.url === '/open') {
        if (active) return reply(409);
        if (dog!==undefined && (!startDog || device!=='standalone'||!dog||typeof dog.gaze!=='boolean'||
          (dog.locale!==undefined&&!localeTag(dog.locale))||!['ash','verse','cedar','echo','marin'].includes(dog.voice)||!['A','B','C','D'].includes(dog.style)||
          !['codex','silent'].includes(mode)))return reply(400);
        if (!['codex','loop'].includes(mode) && !(mode==='silent'&&dog)) return reply(400);
        if(dog?.roomPilot!==undefined&&(typeof dog.roomPilot!=='boolean'||
           (dog.roomPilot&&(mode!=='silent'||dog.gaze||dog.sight||dog.recent||dog.room||dog.activity))))return reply(400);
        if (mode === 'codex' && !audioOffer(sdp)) return reply(400);
        if(dog?.trace!==undefined&&typeof dog.trace!=='boolean')return reply(400);
        if(dog?.extraFilter!==undefined&&typeof dog.extraFilter!=='boolean')return reply(400);
        if(dog?.autoSwap!==undefined&&typeof dog.autoSwap!=='boolean')return reply(400);
        res.writeHead(200, {'Content-Type':'application/x-ndjson'});
        res.flushHeaders();
        const session = active = {id,mode};
        session.tracing=!!(journal&&device==='standalone'&&mode==='codex'&&dog?.trace===true);
        let startup;
        session.forgetView=()=>{
          clearTimeout(session.viewTimer);session.view=null;
        };
        session.cutSight=()=>{
          if(session.focus&&!session.focusCut){session.focus.release(true);session.focusCut=true}
          session.roam=false;
          session.camera?.abort();session.forgetView();
          if(session.recent){
            clearTimeout(session.lease);
            if(session.hasView)session.emit({type:'clearScene'});
            session.hasView=false;
            session.recent.clear();session.notes?.clear();
          }
          session.inspection?.abort();session.room?.clear();
          if(session.curiosity?.current?.fromView)session.curiosity.cancel();
        };
        function emit(event) {
          if (session.done || active !== session || res.destroyed) return;
          if (event.type === 'answer') clearTimeout(startup);
          // Drop superseded position samples rather than queueing motion
          // behind a slow dashboard. The renderer also refreshes at rest.
          if(event.type==='dogAudio'&&(mode!=='codex'||!dog||res.writableNeedDrain))return;
          if(event.type==='bearing'){
            if(session.sharing&&session.sightAllowed)session.room?.pose(event);
            return; // Local head position never leaves the server.
          }
          if(event.type==='body'){
            session.visit?.body(event,session.walkGoal,session.walkNoun);
            session.canSee=event.sight&&event.pose!==7?Date.now():0;
            if(!session.canSee)session.cutSight();
            if(session.room)event={...event,room:session.canSee&&session.sharing?session.room.recall():[]};
          }
          res.write(JSON.stringify(event)+'\n');
          if (event.type === 'error') session.stop();
        }
        session.diag = new Diagnostics(emit);
        session.stop = () => {
          if (session.done) return session.done;
          clearTimeout(startup);
          clearTimeout(session.expiry);
          try{session.trace?.end()}catch{}
          session.cutSight();
          session.audio?.stop();
          const petStopped=session.pet?.stop();
          session.diag.close();
          if(session.profile)session.profile.closed=true;
          session.profileReader?.abort();
          session.languageReader?.abort();
          session.activity?.reader?.abort();
          session.curiosity?.cancel();
          session.visit?.close();
          session.reflection?.close();
          void session.lookups?.close();
          session.done = Promise.allSettled([petStopped,Promise.resolve().then(()=>session.voice?.close())]).finally(()=>{
            if (active === session) active = undefined;
            res.end();
          });
          return session.done;
        };
        res.on('close',session.stop);
        session.touch = () => {
          clearTimeout(session.expiry);
          session.expiry = setTimeout(()=>emit({type:'error',stage:'client',code:'TIMEOUT'}),30000);
        };
        session.touch();
        if (dog) {
          session.style=dog.style;
          session.roomPilot=dog.roomPilot===true;
          try {session.pet=startDog({gaze:dog.gaze,talk:mode==='codex',roomPilot:session.roomPilot},emit);}
          catch {emit({type:'error',stage:'Companion',code:'DOG_START'});return;}
          if(mode==='silent')return;
          session.lookups=new Lookups(event=>{
            if(event.job?.startsWith('scene_'))session.notes?.result(event);
            else emit(event);
          },search);
          if(dog.activity===true)session.activity={count:0,next:0};
          session.sightAllowed=dog.sight===true&&!!capture;
          if(session.sightAllowed&&dog.recent===true&&streamMirror){
            session.recent=new RecentSight(streamMirror);
            if(readScene)session.notes=new SceneNotes(session,readScene);
          }
          if(session.sightAllowed&&identify&&session.pet.focus){
            session.focus=new SceneAttention(session,identify,dog.autoLook===true&&dog.reactions===true);
          }
          if(session.sightAllowed&&dog.room===true&&landmark)session.room=new Room(landmark);
          session.emit=emit;
          if(memory&&dog.memory===true){
            try{
              session.memory=memory;
              const visits=memory.visits?.();
              if(visits)session.visit=new Visit(memory,()=>emit({type:'warning',code:'MEMORY_WRITE'}),describeVisit);
              emit({type:'memories',items:memory.recall(),visits:!!visits,previous:visits?.previous});
            }catch{emit({type:'warning',code:'MEMORY_READ'});session.memory=null}
          }
          if(dog.reflect===true&&dog.reactions===true)session.reflection=new Reflection(session,reflect);
          session.profile=new Presence(session.memory,wifi,emit);
          session.explore=dog.explore===true&&dog.autoLook===true&&dog.curiosity===true&&dog.reactions===true;
          if(consider&&dog.curiosity===true&&dog.reactions===true)session.curiosity=new Curiosity(session,consider);
          session.weather=dog.weather===true&&dog.reactions===true;
          void session.profile.sync();
        }
        if (mode==='loop') return emit({type:'loop'});
        startup = setTimeout(()=>emit({type:'error',stage:'thread/realtime/sdp',code:'TIMEOUT'}),handshakeMs);
        try {
          session.voice = new VoicePair(Voice,emit,session.diag,dog);
          await session.voice.open(sdp);
        } catch(e) { emit({type:'error',...(e.info ?? {stage:'app-server',code:'FAILED'})}); }
        return;
      }
      if (active?.id !== id) return reply(404);
      if(req.url==='/trace'){
        if(!active.tracing||active.done)return reply(409);
        if(!Array.isArray(rows)||!rows.length||rows.length>20)return reply(400);
        try{
          if(!active.trace){
            if(rows[0]?.event!=='ready')return reply(409);
            active.trace=journal.start();
          }
          active.trace.append(rows);return reply(204);
        }catch{
          active.tracing=false;
          try{active.trace?.end()}catch{}
          return reply(503);
        }
      }
      if(['/voice-prepare','/voice-choose','/voice-discard'].includes(req.url)){
        const pair=active.voice;
        if(!pair||active.done||!pair.dog?.autoSwap)return reply(409);
        if(typeof job!=='string'||!/^[0-9a-f-]{36}$/.test(job))return reply(400);
        if(req.url==='/voice-prepare')return reply(pair.prepare(job,sdp,localeTag(locale)));
        if(req.url==='/voice-choose')return reply(pair.choose(job));
        pair.discard(job);return reply(204);
      }
      if(req.url==='/visit'){
        if(!active.visit||active.done)return reply(409);
        if(typeof text!=='string'||!text.trim()||text.length>4096)return reply(400);
        active.visit.hear(text);
        return reply(204);
      }
      if(req.url==='/activity'){
        const s=active,a=s.activity;
        if(!a||s.done||a.reader||a.count>=96||performance.now()<a.next)return reply(409);
        if(!Array.isArray(recent)||!recent.length||recent.length>6||!Array.isArray(change)||change.length>6)return reply(400);
        a.count++;a.next=performance.now()+120000;
        const controller=a.reader=new AbortController();
        const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(18000)]);
        const abort=()=>controller.abort();
        res.once('close',abort);
        try{
          const events=await distill(recent,change,signal);
          if(signal.aborted||s.done||s!==active)return reply(409);
          return reply(200,JSON.stringify(events));
        }catch{return reply(503)}
        finally{res.off('close',abort);a.reader=null}
      }
      if(req.url==='/profile'){
        const s=active;
        if(!s.profile||s.done||typeof text!=='string'||s.profileReader)return reply(409);
        const controller=s.profileReader=new AbortController();
        const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(10000)]);
        const abort=()=>controller.abort();
        res.once('close',abort);
        try{
          const update=await readProfile(text,signal);
          if(signal.aborted||s.done||s!==active||!update)return reply(400);
          return reply(await s.profile.sync(update)?204:400);
        }finally{
          res.off('close',abort);s.profileReader=null;
        }
      }
      if(req.url==='/language-consent'){
        const s=active,target=localeTag(text);
        if(!s.profile||s.done||s.languageReader||!target||!Array.isArray(recent)||recent.length!==2)return reply(409);
        delete s.approvedLocale;
        const controller=s.languageReader=new AbortController();
        const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(10000)]);
        const abort=()=>controller.abort();
        res.once('close',abort);
        try{
          const ok=await checkSwitch({target,request:recent[0],answer:recent[1]},signal);
          if(signal.aborted||s.done||s!==active||!ok)return reply(400);
          s.approvedLocale={target,until:performance.now()+5000};
          return reply(204);
        }finally{
          res.off('close',abort);s.languageReader=null;
        }
      }
      if(req.url==='/language'){
        if(!active.profile||active.done||!memory||!localeTag(text)||active.approvedLocale?.target!==text||
           performance.now()>active.approvedLocale.until)return reply(409);
        delete active.approvedLocale;
        memory.act({op:'language',text});
        return reply(204);
      }
      if(req.url==='/reflect'){
        if(!active.reflection||active.done)return reply(409);
        return reply(active.reflection.start(turn,recent,locale,includeMemory));
      }
      if(req.url==='/wonder'){
        if(!active.curiosity||active.done)return reply(409);
        return reply(active.curiosity.start(job,recent,includeMemory,frameId));
      }
      if(req.url==='/cancel-wonder'){
        if(!active.curiosity||active.done||typeof job!=='string'||!/^idea_[a-f0-9-]{36}$/.test(job))return reply(409);
        active.curiosity.cancel(job);
        return reply(204);
      }
      if(req.url==='/weather'){
        const s=active;
        if(!s.weather||s.done||!s.profile?.place||s.lookups.active.size||Date.now()<weatherAfter)return reply(409);
        await s.profile.sync();
        if(s.done||!s.profile.place||query!==s.profile.place||s.lookups.active.size||Date.now()<weatherAfter)return reply(409);
        const status=s.lookups.start(job,'Aktuellt observerat väder i '+s.profile.place,s.profile.place);
        if(status===202)weatherAfter=Date.now()+3600000;
        return reply(status);
      }
      if(req.url==='/remember'){
        if(!active.memory||active.done)return reply(409);
        active.memory.act({op:'add',kind,text});
        return reply(204);
      }
      if(req.url==='/corroborate'){
        if(!active.notes?.valid()||typeof text!=='string'||text.length>180)return reply(409);
        active.notes.corroborate(text);return reply(204);
      }
      if(req.url==='/scene')return reply(active.notes?.start(frameId,recent,Number.isSafeInteger(turn)?turn:0)??409);
      if(req.url==='/past'){
        const s=active,now=performance.now();
        if(!s.recent||!s.sharing||s.done||!s.hasView||Date.now()-s.canSee>=1500||
           Date.now()-s.lastPose>=1500||now-s.lastPast<950)return reply(409);
        s.lastPast=now;
        const frames=s.recent.previous([4300,1980,910,390],now);
        if(frames.length<2)return reply(204);
        res.setHeader('Content-Type','application/octet-stream');
        res.setHeader('X-Samples',JSON.stringify(frames.map(f=>[f.jpeg.length,Math.round(now-f.at)])));
        res.writeHead(200);
        for(const f of frames)res.write(f.jpeg);
        return res.end();
      }
      if(req.url==='/notice')return reply(active.focus?.notice(frameId)?202:409);
      if(req.url==='/refocus'){
        if(!active.focus||active.done)return reply(409);
        active.inspection?.abort();active.inspection=null;
        active.focus.release();
        return reply(204);
      }
      if(req.url==='/cancel-inspection'){
        if(!job||active.inspection?.key===job){active.inspection?.abort();active.inspection=null}
        return reply(204);
      }
      if(req.url==='/inspect'){
        const s=active,view=s.view;
        if(!identify||!s.sightAllowed||!s.sharing||s.done||s.inspection||
           !view||view.id!==frameId||performance.now()-view.at>2100||Date.now()-s.canSee>=1500)return reply(409);
        if(typeof job!=='string'||!/^[a-zA-Z0-9_-]{1,90}$/.test(job)||
           typeof query!=='string'||query.length>140||/[\u0000-\u001f@]|https?:|\d{6}/i.test(query))return reply(400);
        if(kind!==undefined&&!['identify','point','detail','compare','focus','watch','approach'].includes(kind))return reply(400);
        const walking=kind==='approach';
        if(walking&&(!s.focus||!view.token||!query?.trim()))return reply(409);
        const precise=walking||['point','detail','compare','focus','watch'].includes(kind);
        const old=kind==='compare'?s.recent?.comparisonStart(view.at):null;
        const earlier=old?{jpeg:old.jpeg,age:Math.round(view.at-old.at)}:undefined;
        s.focus?.manual();
        s.notes?.pause();
        const controller=s.inspection=new AbortController();
        controller.key=job;
        const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(24000)]);
        s.forgetView();
        let goal,reason='no_floor';
        const end=summary=>{
          if(s.inspection!==controller)return;
          s.inspection=null;
          const valid=!signal.aborted&&s.sharing;
          const failure=walking&&!goal?(valid?reason:'expired'):undefined;
          s.emit({type:'observed',job,precise,goal:valid?goal:undefined,reason:failure,summary:valid&&!walking?summary:undefined});
        };
        const direct=s.focus&&view.token?(spot,noun)=>{
          if(signal.aborted||s.inspection!==controller)return;
          if(walking){
            reason=performance.now()-view.at>8500?'expired':'invalid_target';
            goal??=s.focus.approach(view,spot);s.walkGoal=goal;
            s.walkNoun=s.visit?.subject(query,noun,[s.profile?.name,s.profile?.place]);
          }
          else s.focus.apply(view,spot);
        }:undefined;
        void Promise.resolve().then(()=>identify(view.jpeg,kind==='point'?'':query,signal,undefined,
          precise?kind:'identify',direct,earlier)).then(end,()=>{reason='vision_failed';end()});
        return reply(202);
      }
      if(req.url==='/sight'){
        const s=active;
        const valid=()=>active===s&&!s.done&&s.sharing&&s.sightAllowed&&Date.now()-s.canSee<1500;
        const urgent=reason==='speech'||reason==='question';
        if(!valid()||s.camera||performance.now()-s.lastCapture<(urgent?450:3500))return reply(409);
        s.lastCapture=performance.now();
        s.forgetView();
        const controller=s.camera=new AbortController();
        const abort=()=>controller.abort();
        res.once('close',abort);
        try{
          const heading=!urgent&&reason==='background'&&s.room?.stable();
          const stamp=s.focus?.begin();
          const frame=s.recent?await s.recent.latest(controller.signal,capture):null;
          const jpeg=frame?.jpeg??await capture(controller.signal,urgent);
          if(!valid()||controller.signal.aborted)return reply(409);
          if(heading&&!s.inspection)s.room.scan(heading,jpeg);
          if(identify&&typeof frameId==='string'&&/^frameai_view_[0-9]{1,12}$/.test(frameId)){
            s.view={id:frameId,jpeg,at:frame?.at??s.lastCapture,background:reason==='background',token:s.focus?.end(stamp)};
            s.viewTimer=setTimeout(s.forgetView,2200);
          }
          if(frame)res.setHeader('X-View-Buffered-Ms',String(Math.max(0,Math.ceil(s.lastCapture-frame.at))));
          res.setHeader('Content-Type','image/jpeg');
          return reply(200,jpeg);
        }catch(e){if(!res.destroyed)return reply(e.message==='BLACK_VIEW'?422:503)}
        finally{res.off('close',abort);s.camera=null}
        return;
      }
      if(req.url==='/lookup'||req.url==='/cancel-lookups'){
        if(!active.lookups||active.done)return reply(409);
        if(req.url==='/cancel-lookups'){active.curiosity?.cancel();active.notes?.stopSearch();void active.lookups.cancel();return reply(204)}
        if(typeof job==='string'&&(job.startsWith('idea_')||job.startsWith('scene_')))return reply(400);
        return reply(active.lookups.start(job,query));
      }
      if (req.url==='/pose') {
        if(active.roomPilot)return reply(409);
        if(!Number.isInteger(haptics)||haptics<0||haptics>3)return reply(400);
        if(!Number.isInteger(strokeZone)||strokeZone<1||strokeZone>5)return reply(400);
        if (!active.pet||active.done)return reply(409);
        if (!Array.isArray(pose)||![5,7,9].includes(pose.length)||typeof center!=='boolean'||
            (pose.length===9&&(!Number.isInteger(pose[7])||!Number.isInteger(pose[8])))||
            (pose.length>=7&&(!Number.isInteger(pose[5])||pose[5]<0||pose[5]>6))||
            !pose.every((v,i)=>Number.isFinite(v)&&v>=(i===3?-1:0)&&v<=(i===5?6:i===7?8:i===8?65535:1)))return reply(400);
        active.sharing=!!active.sightAllowed&&sight===true;
        if(!active.sharing||center)active.cutSight();
        else if(Date.now()-active.canSee<1500){
          const s=active;
          s.focusCut=false;
          if(s.recent){
            s.lastPose=Date.now();
            s.hasView=true;
            s.notes?.allow(follow===true);
            if(!s.camera)s.recent.renew();
            clearTimeout(s.lease);
            s.lease=setTimeout(()=>s.cutSight(),1500);
          }
        }else if(active.hasView)active.cutSight();
        active.focus?.setAuto(active.sharing&&autoLook===true);
        active.roam=active.explore&&active.sharing&&follow===true&&roam===true&&!center&&Date.now()-active.canSee<1500;
        if(!active.roam){
          active.focus?.stopExploring();
          if(active.curiosity?.current?.explore)active.curiosity.cancel();
        }
        if(active.focus&&pose.length===9&&pose[8]!==active.lastMotion){
          if([2,6,7,8].includes(pose[7])||(pose[7]===3&&toy===true)){
            active.focus.release();active.inspection?.abort();active.inspection=null;
          }
          active.lastMotion=pose[8];
        }
        return reply(active.pet.pose(pose,center,active.sharing,stroke===true,toy===true,!!active.room,eyes===true,dropToy===true,strokeZone,haptics)?204:409);
      }
      if (req.url === '/stop') { await active.stop(); return reply(204); }
      if (req.url === '/ping') {
        if(!active.done){
          active.touch();
          if(active.profile&&Date.now()>=(active.checkPlace||0)){
            active.checkPlace=Date.now()+15000;
            void active.profile.sync();
          }
        }
        return reply(204);
      }
      if (req.url === '/ram') {
        if (active.done || active.diag.running) return reply(409);
        void active.diag.measure(source==='rtc' && active.mode==='codex'?'rtc':'manual');
        return reply(202);
      }
      return reply(404);
    } catch { if (!res.headersSent) reply(400); else res.end(); }
  });
  if (frame) {
    const {attachAudio}=await import('./adapters/frame.mjs');
    attachAudio(server,()=>active,frame);
  }
  await new Promise((ok,fail)=>server.once('error',fail).listen(port,'127.0.0.1',ok));
  origin = 'http://127.0.0.1:'+server.address().port;
  return { origin, async close() {
    const stopped = new Promise(resolve=>server.close(resolve));
    await active?.stop();
    server.closeAllConnections();
    await stopped;
  }};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const frame=process.argv.includes('--frame');
  const openAudio=frame?(await import('./adapters/frame.mjs')).openAudio:undefined;
  const app = await serve(frame?{port:8766,frame:()=>openAudio(process.env.FRAMEAI_SSH_CONFIG)}:{port:8765});
  console.log('FrameAI  '+app.origin+'   •   Avsluta med Ctrl+C');
  for (const signal of ['SIGINT','SIGTERM']) process.once(signal,()=>app.close());
}
