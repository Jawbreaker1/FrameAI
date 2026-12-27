// An isolated WebRTC experiment. Does not expose a video option in Companion.
// Run from project root on Windows. --frame uses the installed Qt and Codex
// via the pinned SSH host. Synthetic canvas with silent audio (v2) or a known Windows TTS question (v3).
import {spawn,execFileSync} from 'node:child_process';
import {once} from 'node:events';
import {ssh,sshArgs} from '../frame/peer.mjs';

async function challenge(control,modern) {
  const post=async(path,data)=>fetch('/'+path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)});
  const log=(stage,data={})=>post('metric',{stage,...data});
  const sleep=ms=>new Promise(r=>setTimeout(r,ms));
  const pc=new RTCPeerConnection({iceServers:[]});
  const audio=new AudioContext(),silence=audio.createMediaStreamDestination();
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
  canvas.width=640;canvas.height=360;
  let shade,code,step=0,timer,stream,finish,ready=false,model,err;
  const draw=()=>{
    ctx.fillStyle=modern?['#ee1010','#0948eb','#12af37','#ffed00'][shade]:'white';ctx.fillRect(0,0,640,360);
    ctx.fillStyle='black';ctx.font='bold 174px sans-serif';ctx.textAlign='center';
    ctx.fillText(code,320,236);
    ctx.fillRect(++step%60*10,320,30,18);
  };
  const next=()=>{const prior=shade;do{shade=crypto.getRandomValues(new Uint8Array(1))[0]%4}while(shade===prior);const old=code;do{code=String(1000+crypto.getRandomValues(new Uint32Array(1))[0]%9000)}while(old===code);draw()};
  let success=false,said='',heard=0,delegated=false,kinds=new Set();
  const number=words=>words.toLowerCase().replace(/\b(?:noll|ett|en|två|tre|fyra|fem|sex|sju|åtta|nio)(?=[\s,.!?:]|$)/g,
    w=>String(({noll:0,ett:1,en:1,två:2,tre:3,fyra:4,fem:5,sex:6,sju:7,åtta:8,nio:9})[w])).replace(/[^0-9]/g,'');
  try {
    await audio.resume();
    pc.addTrack(silence.stream.getAudioTracks()[0],silence.stream);
    next();
    if(!control){
      stream=canvas.captureStream(10);
      pc.addTransceiver(stream.getVideoTracks()[0],{direction:'sendonly',streams:[stream]});
      timer=setInterval(draw,100);
    }
    const dc=pc.createDataChannel('oai-events');
    const send=m=>dc.send(JSON.stringify(m));
    dc.onmessage=({data})=>{
      const m=JSON.parse(data);
      const safe=k=>typeof k==='string'&&/^[a-zA-Z0-9._-]{1,60}$/.test(k)?k:undefined;
      if(modern&&safe(m.type)&&!kinds.has(m.type)&&kinds.size<14){
        kinds.add(m.type);void log('event',{type:m.type,fields:Object.keys(m).filter(safe).join(',').slice(0,160)});
      }
      if(m.type==='delegation.created')delegated=true;
      if(m.type==='session.usage.updated'){
        const keys=JSON.stringify(m.usage||{}).match(/"(?:\w*(?:video|image)\w*)":\d+/ig)||[];
        void log('usage',{media:keys.join(',').replaceAll('"','').slice(0,100)});
      }
      if(m.type==='session.started')model=safe(m.session?.model);
      if(m.type==='session.output_transcript.delta')said+=m.delta;
      if(m.type==='session.input_transcript.delta'||m.type==='input_transcript.added')heard++;
      if(m.type==='output_transcript.added'){
        const words=m.transcript?.text??m.transcript??m.text??m.delta??m.item?.text;
        if(typeof words==='string')said+=words;
      }
      if(['session.created','session.updated','session.started','error'].includes(m.type)){
        void log('protocol',{type:m.type,code:safe(m.error?.code),param:safe(m.error?.param),model:safe(m.session?.model),
          fields:Object.keys(m.session||{}).filter(safe).join(',').slice(0,180)});
      }
      if(m.type==='session.created'||m.type==='session.updated'){
        model=m.session.model;
        if(m.type==='session.updated'&&m.session.tools?.length===0)ready=true;
      }
      if(m.type==='error')err=String(m.error?.code||'events').replace(/[^a-zA-Z0-9_-]/g,'').slice(0,60);
      if(m.type==='response.done'){
        const words=m.response.output.flatMap(o=>o.content||[]).map(c=>c.text||c.transcript||'').join('');
        const digits=words.replace(/[^0-9]/g,'');
        finish?.({hit:m.response.status==='completed'&&digits===code&&/^[\s0-9.!]+$/.test(words),
          result:/^x[.\s]*$/i.test(words.trim())?'no_image':digits.length===4?'digits':words?'other':'empty',
          status:m.response.status});
      }
    };
    const offer=await pc.createOffer();
    await pc.setLocalDescription(offer);
    const codecs=s=>[...new Set([...s.matchAll(/^a=rtpmap:\d+ (H264|VP8|VP9|AV1)\//gmi)].map(m=>m[1]))].join(',');
    await log('offer',{control,codecs:codecs(offer.sdp)});
    const res=await post('offer',{sdp:offer.sdp});
    const {sdp}=await res.json();
    if(!sdp)return;
    const video=sdp.split(/^m=/m).find(s=>s.startsWith('video '));
    const direction=video?.match(/^a=(sendonly|recvonly|sendrecv|inactive)/m)?.[1];
    const accepted=!!video&&!/^video 0 /.test(video)&&!['sendonly','inactive'].includes(direction);
    await log('answer',{video:!!video,accepted,direction,codecs:codecs(sdp)});
    if(!control&&!accepted)return;
    await pc.setRemoteDescription({type:'answer',sdp});
    for(let i=0;i<100&&dc.readyState!=='open';i++)await sleep(100);
    await sleep(900);
    if(modern){
      if(dc.readyState!=='open')return;
      const clip=await audio.decodeAudioData(await (await fetch('/clip')).arrayBuffer());
      ready=true;
      for(let i=0;i<2;i++){
        if(i)next();
        await sleep(2800);
        const stats=await pc.getStats();
        const video=[...stats.values()].find(x=>x.type==='outbound-rtp'&&x.kind==='video');
        const frames=video?.framesEncoded||0;
        await log('sent',{frames,bytes:video?.bytesSent||0,rtcp:!!stats.get(video?.remoteId)});
        if(!control&&(!video?.bytesSent||!frames))return;
        said='';heard=0;delegated=false;
        const source=audio.createBufferSource();
        source.buffer=clip;source.connect(silence);source.start();
        await sleep(Math.round(clip.duration*1000));
        const start=performance.now();
        for(let j=0;j<90&&!err&&!/(röd|blå|grön|gul|saknas)/i.test(said);j++)await sleep(100);
        const digits=number(said);
        const colors=[/röd|\bred\b/i,/blå|blue/i,/grön|green/i,/gul|yellow/i].map(p=>p.test(said));
        const hit=heard>0&&colors[shade]&&colors.filter(Boolean).length===1;
        await log('response',{delegated,colors:colors.filter(Boolean).length,wait:/kollar|sekund|ögonblick|vänta|kika|tittar|ska se/i.test(said),vision:/bild|kamera|video|syns|färg/.test(said)});
        await log('spoken',{trial:i+1,hit,ms:Math.round(performance.now()-start),heard,chars:said.length,digits:digits.length,noImage:/saknas|ser (?:inte|ingen)|ingen (?:bild|vy)|inte se|kan inte|har ingen|ingen tillgång/i.test(said),err,model});
        if(!hit)ready=false;
        if(err)break;
      }
      success=ready&&!control;
      return;
    }
    send({type:'session.update',session:{type:'realtime',tools:[],instructions:'Läs det aktuella fyrsiffriga talet. Svara endast med fyra siffror. Om ingen bild syns, svara X. Använd aldrig verktyg.'}});
    for(let i=0;i<40&&!ready&&!err;i++)await sleep(100);
    await log('connected',{model:/^[a-zA-Z0-9_.-]{1,60}$/.test(model)?model:'unknown',ready,err});
    if(!ready||err)return;
    let hits=0,previous=0;
    for(let i=0;i<2;i++){
      if(i)next();
      if(!control){
        await sleep(2700);
        const report=await pc.getStats();
        const stats=[...report.values()].find(x=>x.type==='outbound-rtp'&&x.kind==='video');
        const frames=stats?.framesEncoded||0;
        await log('sent',{frames,bytes:stats?.bytesSent||0,rtcp:!!report.get(stats?.remoteId)});
        if(frames<=previous||!stats.bytesSent)return;
        previous=frames;
      }
      // Never send a still in streaming mode, or include the target in text.
      const content=control?[{type:'input_image',image_url:canvas.toDataURL('image/jpeg',.85)}]:[];
      content.push({type:'input_text',text:'Vilket fyrsiffrigt tal syns just nu? Svara bara med siffrorna.'});
      const answer=new Promise(resolve=>{finish=resolve});
      const start=performance.now();
      send({type:'conversation.item.create',item:{type:'message',role:'user',content}});
      send({type:'response.create',response:{output_modalities:['text']}});
      const result=await Promise.race([answer,sleep(10000).then(()=>null)]);
      finish=null;
      await log('read',{trial:i+1,...result,err,ms:Math.round(performance.now()-start)});
      if(result===null||err)return;
      if(result.hit)hits++;
    }
    success=hits===2;
  }catch(e){await log('browser',{error:e.name})}
  finally{
    clearInterval(timer);pc.close();
    for(const s of [stream,silence.stream])s?.getTracks().forEach(t=>t.stop());
    await audio.close();await post('end',{success});
  }
}

async function probe({frame,modern,control,live},script,clip) {
  const {Rpc,handshake,classify}=await import('./adapters/codex.mjs');
  const {serve}=await import('./server.mjs');
  const {spawn}=await import('node:child_process');
  const {existsSync}=await import('node:fs');
  const {mkdtemp,readFile,writeFile,rm}=await import('node:fs/promises');
  const {join}=await import('node:path');
  const {tmpdir}=await import('node:os');
  const {once}=await import('node:events');
  const done=Promise.withResolvers(),answer=Promise.withResolvers();
  let rpc,threadId,offered=false,browser,exit;
  const fail=e=>{console.log('failed',e.info||{code:'LOCAL_ERROR'});answer.resolve({})};
  async function connect(sdp){
    rpc=new Rpc({vision:modern});
    rpc.on('notification',(method,p)=>{
      if(!threadId||p?.threadId!==threadId)return;
      if(method==='thread/realtime/sdp')answer.resolve({sdp:p.sdp});
      if(method==='thread/realtime/error'){
        const words=String(p.message).toLowerCase().split(/[^a-z0-9_]+/);
        const known='http https failed failure status not ok no transport connect connection websocket avas or require v3 options configuration do support webrtc sdp offer audio video frame track voice realtime unknown parameter tool tools input output modalities instructions session type prompt turn_detection call start create error parsing parse response request backend unsupported unsupported_model disabled denied rejected entitlement required version v2 v1 remote server closed close session model experimental feature invalid access token login network disallowed unavailable gpt live codex 1 2 bad json body send sending'.split(' ');
        console.log('category',words.filter(w=>known.includes(w)||/^[45]\d\d$/.test(w)).slice(0,20).join(' '));
        fail(classify(method,p.message));
      }
    });
    rpc.on('lost',e=>{if(threadId)fail(e)});
    const {auth,voices}=await handshake(rpc);
    console.log('login',auth,modern?'0.179':'default','target',live?'gpt-live-1.2':'default');
    const result=await rpc.request('thread/start',{modelProvider:'openai',ephemeral:true,sandbox:'read-only',
      approvalPolicy:'never',environments:[],config:{project_doc_max_bytes:0},
      developerInstructions:'Endast ett bildprov. Inga verktyg eller åtgärder.'});
    if(result.modelProvider!=='openai'||result.sandbox?.type!=='readOnly'||result.sandbox.networkAccess)
      throw Error('sandbox');
    threadId=result.thread.id;
    await rpc.request('thread/realtime/start',{threadId,outputModality:'audio',
      ...(modern?{version:'v3',clientManagedHandoffs:false,includeStartupContext:false,...(live?{model:'gpt-live-1.2'}:{})}:{}),
      transport:{type:'webrtc',sdp},voice:modern?(voices.defaultV3||voices.defaultV2):voices.defaultV2,prompt:modern?'Du utför ett enkelt synprov själv. Svara direkt på svenska med färgen som fyller videobilden eller ordet saknas om du inte ser bilden. Delegera inte. Vänta på frågan.':'Läs siffrorna på testbilden, en siffra i taget på svenska, bara fyra siffror, säg saknas om du inte ser någon bild. Vänta på frågan. Inga verktyg.'},25000);
  }
  const app=await serve({testRoute:async(req,res)=>{
    res.setHeader('Permissions-Policy','camera=(), microphone=()');
    const end=(status,body='')=>{res.statusCode=status;res.end(body);return true};
    if(req.url==='/test'){
      res.setHeader('Content-Type','text/html');
      return end(200,'<!doctype html><script type="module" src="/fixture.mjs"></script>');
    }
    if(req.url==='/clip'&&modern)return end(200,Buffer.from(clip,'base64'));
    if(req.url==='/fixture.mjs'){
      res.setHeader('Content-Type','text/javascript; charset=utf-8');
      return end(200,'('+script+')('+control+','+modern+')');
    }
    if(req.method!=='POST'||req.headers.origin!==app.origin||req.headers['content-type']!=='application/json')return end(403);
    let data='';
    for await(const part of req){data+=part;if(data.length>60000)return end(413)}
    const m=JSON.parse(data);
    if(req.url==='/offer'&&!offered&&/^v=0/.test(m.sdp)&&/^m=audio /m.test(m.sdp)&&
        /^m=application /m.test(m.sdp)&&/^m=video /m.test(m.sdp)===!control){
      offered=true;
      void connect(m.sdp).catch(fail);
      return end(200,JSON.stringify(await answer.promise));
    }
    if(req.url==='/metric'){
      if(/^[a-zA-Z0-9_.:",{}-]{1,350}$/.test(data))console.log(data);
      return end(204);
    }
    if(req.url==='/end'){done.resolve(m.success===true);return end(204)}
    return end(404);
  }});
  const temp=await mkdtemp(join(tmpdir(),'frameai-video-'));
  const timeout=setTimeout(()=>{console.log('timeout');done.resolve(false)},55000);
  for(const s of ['SIGINT','SIGTERM','SIGHUP'])process.once(s,()=>done.resolve(false));
  try{
    if(frame){
      const qml=(await readFile('frame/FrameAI.qml','utf8')).replace('http://127.0.0.1:8765',app.origin).replace('testOnly: false','testOnly: true');
      const file=join(temp,'test.qml');
      await writeFile(file,qml,{flag:'wx',mode:0o600});
      browser=spawn('qml6',[file],{stdio:'ignore',env:{...process.env,XDG_CACHE_HOME:temp,XDG_CONFIG_HOME:temp,XDG_DATA_HOME:temp}});
    }else{
      const exe=[join(process.env.ProgramFiles,'Google/Chrome/Application/chrome.exe'),
        join(process.env['ProgramFiles(x86)'],'Microsoft/Edge/Application/msedge.exe')].find(existsSync);
      browser=spawn(exe,['--headless=new','--no-first-run','--disable-background-networking','--mute-audio',
        '--autoplay-policy=no-user-gesture-required','--disable-extensions','--user-data-dir='+temp,app.origin+'/test'],{stdio:'ignore',windowsHide:true});
    }
    exit=once(browser,'exit').catch(()=>{});
    exit.then(()=>done.resolve(false));
    const success=await done.promise;
    console.log(success?'PASS':'NOT_VERIFIED');
    process.exitCode=success?0:1;
  }finally{
    clearTimeout(timeout);answer.resolve({});
    if(browser?.exitCode===null&&!browser.signalCode)browser.kill();
    if(threadId){
      const params={threadId};threadId=null;
      await rpc.request('thread/realtime/stop',params,1800).catch(()=>{});
      await rpc.request('thread/unsubscribe',params,900).catch(()=>{});
    }
    await rpc?.close();await app.close();await exit;
    await rm(temp,{recursive:true,force:true,maxRetries:10,retryDelay:150}).catch(()=>console.warn('test temp kvar'));
  }
}

const args=process.argv.slice(2);
if(args.some(x=>!['--frame','--modern','--live','--control'].includes(x)))throw Error('Ogiltigt val');
const options={frame:args.includes('--frame'),control:args.includes('--control'),live:args.includes('--live'),modern:args.includes('--modern')||args.includes('--live')};
if(options.modern&&!options.frame)throw Error('Nyare Codex finns på Frame');
const clip=options.modern?execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-ExecutionPolicy','RemoteSigned','-File','test/speech.ps1'],{
  input:JSON.stringify(['Vad ser du för färg i bilden?']),encoding:'utf8',windowsHide:true
}).trim():'';
const source='await ('+probe.toString()+')('+JSON.stringify(options)+','+JSON.stringify(challenge.toString())+','+JSON.stringify(clip)+')';
if(options.frame){
  const cmd='set -eu; cd "$HOME/.frameai"; test "$(cat .frameai-owner)" = frameai-arm64-v1; umask 077; ulimit -c 0; '+
    'export HOME=$PWD CODEX_HOME=$PWD/codex-home PATH=$PWD:$PATH TMPDIR=$PWD/tmp QT_QPA_PLATFORM=offscreen QT_QUICK_BACKEND=software LANG=C.UTF-8; exec ./node --input-type=module';
  const child=spawn(ssh,[...sshArgs(),'-o','ClearAllForwardings=yes','frame',cmd],{stdio:['pipe','inherit','inherit'],windowsHide:true,timeout:72000});
  child.stdin.on('error',()=>{});
  child.stdin.end(source);
  process.exitCode=(await once(child,'exit'))[0]??1;
}else{
  const child=spawn(process.execPath,['--input-type=module'],{stdio:['pipe','inherit','inherit'],windowsHide:true,timeout:72000});
  child.stdin.end(source);
  process.exitCode=(await once(child,'exit'))[0]??1;
}
