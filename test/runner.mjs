import {Session} from '/session.mjs';
import {Meter, estimateOutput, loopback, summary} from '/audio.mjs';
const mode=document.body.dataset.mode;
const log=body=>fetch('/result',{method:'POST',body});
const ctx=new AudioContext({latencyHint:'interactive'});
const send=ctx.createMediaStreamDestination();
const wait=ms=>new Promise(r=>setTimeout(r,ms));
let loopIn, loopOut;
let connected=false, failure, output, local, session, reading, measuring, ended, firstAudio;
let cleared=0, during=false;
let turns=0, replies=0, transcripts=0, cancelled=0, delegates=0, words='', playing=false;
const simple=[], withTool=[];
let pace='natural', vadAt, detection, overlapAt, clearedAt, duckAt;
const input=new Meter(ctx,send.stream,false,(active,t)=>{
  if (active) loopIn ??= t; else ended=t;
  if (mode!=='dialog') return;
  if (active && playing && output.active && !overlapAt) {
    overlapAt=t;
    const poll=setInterval(()=>{
      if (output.gain.gain.value<0.12) duckAt=performance.now();
      if (duckAt || performance.now()-t>1000) clearInterval(poll);
    },5);
  }
  output?.duck(active);
});
function receive(stream) {
  output=new Meter(ctx,stream,true,(active,t)=>{
    if (active) loopOut ??= t;
    if (active && ended && t>ended && !firstAudio) firstAudio=estimateOutput(ctx,t);
  });
}
function event(e) {
  switch (e.type) {
    case 'turnEnd': vadAt=e.at; break;
    case 'ready': detection=e.detection; log('detection '+detection); connected=true; break;
    case 'loop': local=loopback(ctx,send.stream); receive(local.stream); connected=true; break;
    case 'track': receive(e.stream); break;
    case 'error': failure=[e.stage,e.code,e.rpc].filter(Boolean).join(' '); break;
    case 'measuring': measuring=e.source; log('measuring '+e.source); break;
    case 'ram': reading=e; log('RAM '+e.source+' '+e.free+' GiB'); break;
    case 'delegated': delegates++; log('delegated'); break;
    case 'agentError': log('agent '+e.code); break;
    case 'turnDone': log('turn '+e.status); break;
    case 'transcript': {
      if (e.role==='assistant') {transcripts++; words+=' '+e.text;}
      break;
    }
    case 'data': {
      const m=e.m;
      if (m.type==='session.created') log('session.created '+m.session.model);
      if (m.type==='response.done') {
        turns++;
        if (m.response?.status==='cancelled') cancelled++;
      }
      if (m.type==='output_audio_buffer.started') playing=true;
      if (['output_audio_buffer.stopped','output_audio_buffer.cleared'].includes(m.type)) playing=false;
      if (m.type==='output_audio_buffer.cleared') {
        cleared++; if (overlapAt) clearedAt=performance.now();
      }
      if (mode==='dialog' && ['input_audio_buffer.speech_started','input_audio_buffer.speech_stopped','response.created','response.done'].includes(m.type)) log(m.type);
      if (m.type==='input_audio_buffer.speech_started') {
        replies++;
        if (measuring && !reading) during=true;
      }
      if (m.type==='error') log('dc error '+String(m.error?.code).replace(/[^a-z_]/gi,''));
      if (m.type?.endsWith('audio_transcript.done')) { words+=' '+m.transcript; transcripts++; }
      break;
    }
  }
}
async function until(test,ms,step) {
  const end=performance.now()+ms;
  while (!test()) {
    if (failure) throw Error(failure);
    if (performance.now()>end) throw Error('timeout '+step);
    await wait(40);
  }
}
async function speak(i) {
  const clip=await ctx.decodeAudioData(await (await fetch('/clip/'+i)).arrayBuffer());
  const source=ctx.createBufferSource();
  source.buffer=clip;
  source.connect(send);
  ended=firstAudio=null;
  words='';
  source.start();
  await new Promise(r=>source.onended=r);
  source.disconnect();
}
async function start() {
  connected=false;
  session=new Session(event,m=>event({type:'data',m}),pace);
  session.open(mode==='loop'?'loop':'codex',send.stream);
  await until(()=>connected,43000,'channel');
  await wait(350);
  if (failure) throw Error(failure);
  await log('connected '+mode);
}
async function stop() {
  output?.close();
  local?.close();
  await session?.stop();
}
const expected=[/fem|5/i,/vit/i,/stockholm/i,/tisdag/i,/hej/i,/tre|3/i,/grön/i,/elva|11/i,/maj/i,/valp/i];
async function live() {
  let matches=0;
  for (let i=0;mode==='live' && i<10;i++) {
    const n=turns;
    await speak(i);
    await until(()=>firstAudio,12000,'audio '+i);
    const ms=Math.round(firstAudio-ended);
    await until(()=>turns>n && !playing && !output.active,15000,'reply '+i);
    await wait(350);
    const match=expected[i].test(words);
    if (match) matches++;
    simple.push(ms);
    await log('q'+(i+1)+' '+ms+' ms match='+match+' vad='+replies+' transcripts='+transcripts);
  }
  if (simple.length) await log('simple '+JSON.stringify(summary(simple))+' matches='+matches);
  await speak(10);
  await until(()=>firstAudio && ended,17000,'RAM audio');
  withTool.push(Math.round(firstAudio-ended));
  await until(()=>reading && words.length>0 && !playing && !output.active,20000,'RAM reply');
  const sameValue=()=>!!reading && (words.match(/\d+[,.]\d+/g)||[]).some(n=>
    Number(n.replace(',','.'))===Number(reading.free.replace(',','.')));
  const exact=sameValue();
  await log('RAM single '+JSON.stringify(summary(withTool))+' match='+exact);
  await wait(500);
  reading=measuring=null;
  during=false;
  await speak(10);
  await until(()=>measuring,14000,'tool');
  const before=replies;
  await speak(11);
  await until(()=>reading && sameValue() && !playing && !output.active,26000,'concurrent result');
  await log('during='+during+' followupHeard='+(replies>before)+' match='+sameValue()+' delegates='+delegates);
  await wait(700);
  await speak(12);
  await until(()=>firstAudio,10000,'long reply');
  await wait(600);
  const interrupted=!!output.active;
  const c=cancelled, prior=cleared;
  await speak(13);
  await until(()=>firstAudio,13000,'barge-in');
  await wait(2200);
  const cut=cancelled>c || cleared>prior;
  const hello=/hej/i.test(words);
  await log('interrupted='+interrupted+' cancelled='+(cancelled>c)+' cleared='+(cleared>prior)+' hello='+hello);
  await stop();
  await start();
  await log('reconnected');
  if (matches!==simple.length || !exact || !during || replies<=before || !cut || !interrupted || !hello) throw Error('checks');
}
// Trim only the generated test clips, so the gap is relative to speech, not WAV padding.
async function dialogue() {
  const clips=await Promise.all([14,15,16,17,18].map(async i=>{
    const clip=await ctx.decodeAudioData(await (await fetch('/clip/'+i)).arrayBuffer());
    const samples=clip.getChannelData(0);
    const start=samples.findIndex(x=>Math.abs(x)>0.008)/clip.sampleRate;
    const end=samples.findLastIndex(x=>Math.abs(x)>0.008)/clip.sampleRate;
    return {clip,start,duration:end-start};
  }));
  function say(i,at=ctx.currentTime+0.03) {
    const {clip,start,duration}=clips[i];
    const node=ctx.createBufferSource();
    node.buffer=clip;
    node.connect(send);
    node.start(at,start,duration);
    node.onended=()=>node.disconnect();
    return at+duration;
  }
  function reset() { words=''; ended=firstAudio=null; }

  const beginning=say(0);
  say(1,beginning+0.65);
  await until(()=>ctx.currentTime>beginning+0.65,12000,'pause');
  const premature=!!firstAudio || turns>0 || playing;
  reset();
  await until(()=>firstAudio && !playing && !output.active,18000,'Oslo');
  const single=turns===1 && replies===1;
  const oslo=/oslo/i.test(words);
  await log('pause=650ms premature='+premature+' oneTurn='+single+' Oslo='+oslo+' latency='+Math.round(firstAudio-ended));
  reset();
  say(2);
  await until(()=>firstAudio && !playing && !output.active,15000,'Copenhagen');
  const context=/köpenhamn|copenhagen/i.test(words);
  await log('context='+context+' latency='+Math.round(firstAudio-ended));
  reset();
  say(3);
  await until(()=>playing && output.active,13000,'counting');
  await wait(600);
  reset();
  say(4);
  await until(()=>/danmark/i.test(words) && firstAudio,18000,'correction');
  await log('overlap='+!!overlapAt+' duckMs='+Math.round(duckAt-overlapAt)+' bufferClearMs='+Math.round(clearedAt-overlapAt)+' cancelled='+cancelled+' Denmark=true');
  if (premature || !single || !oslo || !context || !overlapAt || !duckAt || !clearedAt) throw Error('checks');
}
async function paceTest() {
  for (const profile of ['natural','quick']) {
    if (profile==='quick') {
      await stop();
      pace=profile;
      await start();
    }
    const total=[],vad=[],reply=[];
    for(const i of [0,2,7]) {
      vadAt=0;
      const n=turns;
      await speak(i);
      await until(()=>firstAudio && vadAt,14000,'audio');
      await until(()=>turns>n && !playing && !output.active,14000,'end');
      if(!expected[i].test(words)) throw Error('checks');
      total.push(Math.round(firstAudio-ended));
      vad.push(Math.round(vadAt-ended));
      reply.push(Math.round(firstAudio-vadAt));
      await wait(300);
    }
    const reports=[...(await session.pc.getStats()).values()];
    const received=reports.find(r=>r.type==='inbound-rtp' && r.kind==='audio')?.packetsReceived;
    const sent=reports.find(r=>r.type==='outbound-rtp' && r.kind==='audio')?.packetsSent;
    await log(JSON.stringify({profile,detection,total,vad,reply,stats:summary(total),received,sent}));
  }
}
let success=false;
try {
  await log('start '+mode);
  await ctx.resume();
  // Keep the synthetic stream live between clips, as with a physical microphone.
  const background=ctx.createOscillator(),quiet=ctx.createGain();
  quiet.gain.value=0.0005;
  background.connect(quiet).connect(send);
  background.start();
  await start();
  if (mode==='pace') await paceTest();
  if (mode==='dialog') await dialogue();
  if (mode==='live'||mode==='tools') await live();
  if (mode==='loop') {
    await speak(0);
    await until(()=>loopOut && loopIn,2000,'loop');
    const delay=Math.round(loopOut-loopIn);
    await log('loop audio '+delay+' ms');
    if (delay<160 || delay>650) throw Error('loop');
    await session.ram();
    await until(()=>reading,6000,'ram');
  }
  success=!failure;
} catch (e) {
  await log('failed '+(failure || (e.message==='checks'||e.message.startsWith('timeout')?e.message:e.name))+' replies='+replies+' turns='+turns+' transcripts='+transcripts+' inEnd='+!!ended+' out='+!!output);
} finally {
  await stop();
  input.close();
  send.stream.getTracks().forEach(t=>t.stop());
  await ctx.close();
  await log(success?'PASS':'FAIL');
}
