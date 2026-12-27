import test from 'node:test';
import assert from 'node:assert/strict';
import {Dialogue,Handover,SlowVoice} from '../web/handover.mjs';
import {VoicePair,audioOffer} from '../core/voice-pair.mjs';
import {Session} from '../web/session.mjs';
import {Moments} from '../web/moments.mjs';

test('latency excludes tools, interrupted speech, local pauses and proactive output',()=>{
  const a=new SlowVoice();
  const turn=(wait,tool=false)=>{a.start();a.stop(8000);a.tool=tool;return a.slow(8000+wait)};
  assert.equal(a.slow(60000),false);
  assert.equal(turn(2500),false);
  assert.equal(turn(11000,true),false);
  assert.equal(turn(2499),false);
  a.stop(8000);a.start();
  assert.equal(a.slow(17999),false);
  assert.equal(turn(4300),true);
  assert.deepEqual(a.recent,[2500,2499,4300]);
  assert.equal(turn(400),false);
  assert.equal(turn(220),false);
  assert.equal(turn(6000),true);
});

const human=(id)=>({type:'input_audio_buffer.speech_started',item_id:id});
const asr=(id,transcript)=>({type:'conversation.item.input_audio_transcription.completed',item_id:id,transcript});
function reply(d,transcript,interrupted=false){
  d.observe({type:'response.created',response:{id:'r'}});
  d.observe({type:'output_audio_buffer.started',response_id:'r'});
  d.observe({type:'response.output_audio_transcript.done',transcript,response_id:'r'});
  d.observe({type:'response.done',response:{id:'r',status:'completed'}});
  if(interrupted)d.observe({type:'output_audio_buffer.cleared'});
  d.observe({type:'output_audio_buffer.stopped',response_id:'r'});
}
test('history waits for late ASR, preserves order and ignores interruptions and tools',()=>{
  const d=new Dialogue();
  d.observe(human('x'));
  reply(d,'Not heard',true);
  d.observe(human('y'));
  d.observe(asr('y','Second'));
  d.observe({type:'response.function_call_arguments.done',arguments:'private'});
  d.observe({type:'conversation.item.created',item:{content:'unrelated'}});
  reply(d,'Answer');
  assert.equal(d.snapshot(),undefined);
  d.observe(asr('x','First'));
  const history=d.snapshot();
  assert.match(history,/First.*Second.*Answer/);
  assert.doesNotMatch(history,/Not heard|private|unrelated|item_id/);
  for(let i=0;i<30;i++){
    d.observe(human(i));d.observe(asr(i,'a'.repeat(1200)));reply(d,'b'.repeat(1600));
  }
  assert.equal(d.rows.length,24);
  assert.ok(d.snapshot().length<7600);
  assert.doesNotMatch(d.snapshot(),/First/);
  d.clear();
  assert.equal(d.snapshot(),undefined);
});

const offer='v=0\r\nm=audio 9 UDP\r\nm=application 9 SCTP\r\n';
function server(autoSwap=true){
  const events=[],voices=[];
  let now=0;
  class Voice{
    constructor(emit){this.emit=emit;voices.push(this)}
    open(sdp,dog){this.dog=dog}
    close(){this.closes=(this.closes||0)+1}
  }
  const pair=new VoicePair(Voice,e=>events.push(e),null,{autoSwap,voice:'original',locale:'sv'},()=>now);
  pair.open(offer);
  return {pair,voices,events,advance:()=>now+=120000};
}
test('only an opted-in voice can warm one silent peer, and only audio SDP is accepted',async()=>{
  assert.equal(audioOffer(offer+'m=video 9 RTP\r\n'),false);
  const off=server(false);
  assert.equal(off.pair.prepare('a',offer,'sv'),409);
  await off.pair.close();
  const {pair,voices,events}=server();
  assert.equal(pair.prepare('a','bad','en'),400);
  assert.equal(pair.prepare('a',offer,'en'),202);
  assert.equal(pair.prepare('b',offer,'en'),409);
  assert.deepEqual(voices[1].dog,{autoSwap:true,voice:'original',locale:'en'});
  voices[1].emit({type:'state'});
  assert.equal(events.length,0);
  assert.equal(pair.choose('a'),409);
  voices[1].emit({type:'answer',sdp:'reply'});
  voices[1].emit({type:'answer',sdp:'duplicate'});
  assert.deepEqual(events,[{type:'spareAnswer',job:'a',sdp:'reply'}]);
  assert.equal(pair.choose('stale'),409);
  assert.equal(pair.choose('a'),204);
  assert.equal(pair.choose('a'),204);
  assert.equal(pair.prepare('a',offer,'sv'),409);
  voices[0].emit({type:'error'});
  voices[1].emit({type:'current'});
  assert.deepEqual(events.slice(1),[{type:'current'}]);
  await pair.close();await pair.close();
  assert.deepEqual(voices.map(v=>v.closes),[1,1]);
});
test('failed and abandoned calls leave the primary alive, respect cooldown and stop with the session',async()=>{
  const {pair,voices,events,advance}=server();
  assert.equal(pair.prepare('a',offer,'sv'),202);
  voices[1].emit({type:'error',details:'hidden'});
  voices[0].emit({type:'alive'});
  assert.deepEqual(events,[{type:'spareFailed',job:'a'},{type:'alive'}]);
  assert.equal(pair.prepare('b',offer,'sv'),409);
  advance();
  assert.equal(pair.prepare('b',offer,'sv'),202);
  pair.discard('b');
  advance();
  assert.equal(pair.prepare('c',offer,'sv'),202);
  pair.discard('a');
  assert.equal(pair.spare.job,'c');
  pair.discard('c');advance();
  assert.equal(pair.prepare('d',offer,'sv'),409);
  await pair.close();
  assert.deepEqual(voices.map(v=>v.closes),[1,1,1,1]);
  const pending=server();
  pending.pair.prepare('x',offer,'sv');
  await pending.pair.close();
  pending.voices[1].emit({type:'answer'});
  assert.deepEqual(pending.events,[]);
  assert.deepEqual(pending.voices.map(v=>v.closes),[1,1]);
});

function fixture(post=async()=>({ok:true})){
  const events=[],messages=[],swaps=[];
  const s=new Session(e=>events.push(e),undefined,'quick',{autoSwap:true,locale:'sv'});
  const peer=(enabled)=>({
    job:'new',locale:'sv',
    pc:{connectionState:'connected',close(){this.connectionState='closed'}},
    dc:{readyState:'open',close(){this.readyState='closed';this.onclose?.()},send(t){messages.push(JSON.parse(t))}},
    track:{enabled,readyState:'live',stop(){this.readyState='ended'}},
    stream:{getAudioTracks:()=>[{readyState:'live'}]}
  });
  const a=peer(true),b=peer(false);
  s.inputTrack={enabled:true};
  s.ready=true;
  s.attach(a);
  const watch=new Handover(s,post,()=>900);
  watch.spare=b;watch.quietSince=50;
  watch.dialogue.observe(human('x'));watch.dialogue.observe(asr('x','first'));
  reply(watch.dialogue,'understood');
  const attach=s.attach.bind(s);
  s.attach=p=>{swaps.push([a.track.enabled,b.track.enabled]);attach(p)};
  return {a,b,s,watch,events,messages,swaps};
}
test('Companion turns off the additional service filter independently of handover and VAD',()=>{
  const {s}=fixture();
  const assistant=new Session(()=>{});
  for(const semantic of [true,false]){
    assert.equal('noise_reduction' in assistant.configuration(semantic).session.audio.input,false);
    for(const autoSwap of [true,false]){
      s.dog.autoSwap=autoSwap;
      s.dog.extraFilter=false;
      assert.equal(s.configuration(semantic).session.audio.input.noise_reduction,null);
      s.dog.extraFilter=true;
      assert.equal('noise_reduction' in s.configuration(semantic).session.audio.input,false);
    }
  }
});
test('a different filter on the spare keeps the original voice and live input',()=>{
  const {s,a,b,watch,events}=fixture();
  const session=s.configuration(false).session;
  s.control({type:'session.updated',session});
  assert.equal(s.filter,'off');
  b.configured=true;
  session.audio.input.noise_reduction={type:'near_field'};
  watch.message(b,{type:'session.updated',session});
  assert.equal(watch.spare,null);
  assert.equal(s.pc,a.pc);
  assert.equal(a.track.enabled,true);
  assert.equal(events.at(-1).state,'kept');
});
test('handover waits for a pause, no pending tools, and an acknowledged up-to-date transcript',async()=>{
  const {s,a,b,watch,events,messages,swaps}=fixture();
  for(const key of ['speaking','responding','playing','pendingTools','toyCommand','motion','inspection','call','waiting','deferred']){
    s[key]=true;watch.sync(b);s[key]=false;
  }
  s.busy=()=>true;watch.sync(b);s.busy=()=>false;
  s.imagePending=()=>true;watch.sync(b);s.imagePending=()=>false;
  s.returns.push({});watch.sync(b);s.returns.pop();
  assert.equal(messages.length,0);
  watch.sync(b);watch.sync(b);
  assert.equal(messages.length,1);
  assert.ok(messages[0].item.id.length<=32);
  assert.equal(b.track.enabled,false);
  watch.message(b,{type:'conversation.item.added',item:messages[0].item});
  watch.dialogue.observe(human('y'));watch.sync(b);
  assert.equal(s.pc,a.pc);
  watch.dialogue.observe(asr('y','new statement'));
  reply(watch.dialogue,'okay');
  watch.sync(b);
  assert.equal(messages[1].item_id,messages[0].item.id);
  assert.match(messages[2].item.content[0].text,/new statement/);
  watch.message(b,{type:'conversation.item.done',item:messages[0].item});
  watch.sync(b);
  assert.equal(s.pc,a.pc);
  watch.message(b,{type:'conversation.item.done',item:messages[2].item});
  s.jobs.add('lookup');
  watch.sync(b);await Promise.resolve();
  assert.equal(s.pc,b.pc);
  assert.equal(s.jobs.has('lookup'),true);
  assert.equal(watch.changes,1);
  assert.deepEqual(swaps,[[false,false]]);
  assert.equal(a.track.readyState,'ended');
  assert.equal(b.track.enabled,true);
  a.dc.onmessage({data:JSON.stringify(human('late'))});
  assert.ok(!s.speaking);
  assert.ok(!events.some(e=>e.type==='error'));
});
test('rejected switch restores the old sender and never enables two senders',async()=>{
  const {s,a,b,watch,events,swaps}=fixture(async()=>({ok:false,status:409}));
  watch.sync(b);
  b.context.acked=true;
  await watch.choose(b);
  assert.equal(s.pc,a.pc);
  assert.equal(watch.changes,0);
  assert.equal(b.track.readyState,'ended');
  assert.equal(a.track.enabled,true);
  assert.deepEqual(swaps,[[false,false],[false,false]]);
  assert.equal(events.at(-1).state,'kept');
});
test('rebind visual notes with their real age and deadline, never repeat image data',()=>{
  let t=1000,visible=true;
  const packets=[],m=new Moments({send:e=>packets.push(e)},()=>visible,()=>t);
  try{
    m.put('past',{content:[{type:'input_image',image_url:'data'}]},3000);
    m.text('note_x','earlier',{ageAtUpdateMs:1300,subject:'box'},6000);
    m.text('facts','facts',{subject:'box'},1000);
    t+=2000;m.detach();packets.length=0;
    m.republish();
    const writes=packets.filter(e=>e.type==='conversation.item.create');
    assert.equal(writes.length,1);
    assert.match(writes[0].item.content[0].text,/3300/);
    assert.equal(m.items.get('note_x').context.end,7000);
    assert.equal(m.items.has('past'),false);
    assert.equal(m.items.has('facts'),false);
    m.detach();packets.length=0;visible=false;
    m.republish();
    assert.equal(packets.some(e=>e.type==='conversation.item.create'),false);
    assert.equal(m.items.size,0);
  }finally{m.clear()}
});
test('standby audio, protocol failure or changed language cancels only the standby',()=>{
  for(const type of ['response.created','error','output_audio_buffer.started','locale']){
    const {s,a,b,watch,events}=fixture();
    if(type==='locale'){s.dog.locale='en';watch.sync(b)}else watch.message(b,{type});
    assert.equal(watch.spare,null);
    assert.equal(s.pc,a.pc);
    assert.equal(a.track.enabled,true);
    assert.equal(b.track.readyState,'ended');
    assert.equal(events.at(-1).state,'kept');
    watch.close();
    assert.equal(watch.dialogue.rows.length,0);
  }
});
