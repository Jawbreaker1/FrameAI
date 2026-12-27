import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,mkdtempSync,readFileSync,statSync,rmdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {lastCall} from '../core/last-call.mjs';
import {CallTrace} from '../web/call-trace.mjs';
import {Session} from '../web/session.mjs';
import {Reflection,parseReflection} from '../core/reflection.mjs';
import {Conversation} from '../web/reflection.mjs';
import {Handover} from '../web/handover.mjs';
import {serve} from '../server.mjs';

function fixture(t){
  const dir=mkdtempSync(join(tmpdir(),'bosse-log-'));
  const journal=lastCall(dir),file=join(dir,'bosse-last.jsonl');
  t.after(()=>{journal.remove();rmdirSync(dir)});
  return {journal,file,read:()=>readFileSync(file,'utf8').trim().split('\n').map(s=>JSON.parse(s))};
}
const row=(event,extras)=>({event,at:Date.now(),...extras});
test('only one private local text log, bounded fields without media, SDP or tool arguments',t=>{
  const {journal,file,read}=fixture(t);
  const a=journal.start();
  a.append([row('ready',{locale:'sv',model:'gpt-realtime-1.5',filter:'off'}),
    row('heard',{turn:3,text:'Röd cykel\nmed gul sadel. sk-test1234567890'}),
    row('image_ack',{frame:6,ageMs:96,text:'not allowed',data:'data:image/jpeg;base64,abc'}),
    row('tool',{tool:'frameai_look',action:'compare',arguments:'secret',hint:'private'}),
    row('completed',{reply:2,imageTokens:230}),row('unknown',{text:'private'})]);
  assert.throws(()=>journal.remove());
  a.end();
  const lines=read();
  if(process.platform!=='win32')assert.equal(statSync(file).mode&0o777,0o600);
  assert.equal(lines.length,6);
  assert.ok(lines.every(r=>Number.isFinite(Date.parse(r.time))));
  assert.equal(lines[0].filter,'off');
  assert.match(lines[1].text,/Röd cykel/);
  assert.doesNotMatch(JSON.stringify(lines),/secret|private|not allowed|data:image|sk-test/);
  assert.equal(lines[2].ageMs,96);assert.equal(lines[4].imageTokens,230);
  const b=journal.start();
  assert.throws(()=>a.append([row('heard',{text:'late'})]));
  b.append([row('ready',{locale:'en'})]);b.end();
  assert.equal(read().length,2);
  assert.equal(read()[0].locale,'en');
  journal.remove();assert.equal(existsSync(file),false);
});
test('interrupted or silent generation cannot become a spoken line, even with late ASR',async()=>{
  const rows=[];
  const s={turn:0,locale:'sv',dog:{voice:'cedar',style:'D'}};
  const trace=new CallTrace(s,async(path,m)=>{assert.equal(path,'trace');rows.push(...m.rows);return {ok:true}});
  trace.report({type:'ready'});
  for(let n=1;n<=2;n++){
    trace.control({type:'input_audio_buffer.speech_started',item_id:'u'+n});s.turn++;
    trace.control({type:'input_audio_buffer.speech_stopped'});
    trace.control({type:'response.created',response:{id:'r'+n}});
    trace.control({type:'output_audio_buffer.started',response_id:'r'+n});
    trace.control({type:'response.output_audio_transcript.done',transcript:n===1?'unfinished':'Gul'});
    if(n===1)trace.control({type:'output_audio_buffer.cleared'});
    trace.control({type:'response.done',response:{id:'r'+n,status:'completed',usage:{input_token_details:{image_tokens:305}}}});
    trace.control({type:'output_audio_buffer.stopped'});
  }
  trace.control({type:'conversation.item.input_audio_transcription.completed',item_id:'u1',transcript:'First'});
  trace.control({type:'conversation.item.input_audio_transcription.completed',item_id:'u1',transcript:'Duplicate'});
  trace.control({type:'response.created',response:{id:'x'}});
  trace.control({type:'response.done',response:{id:'x',status:'cancelled'}});
  await trace.close();
  assert.deepEqual(rows.filter(e=>e.text).map(e=>[e.turn,e.text]),[[2,'Gul'],[1,'First']]);
  assert.equal(rows.filter(e=>e.event==='completed')[0].imageTokens,305);
  assert.ok(rows.some(e=>e.event==='cancelled'));
  assert.ok(rows.some(e=>e.event==='cleared'));
});
test('only the active and opted-in Companion session can write, no log read endpoint',async t=>{
  const {journal,file,read}=fixture(t);
  const app=await serve({journal,device:'standalone',Voice:class{open(){}close(){}},startDog:()=>({stop(){}})});
  const id=crypto.randomUUID();
  const post=async(path,data={})=>(await fetch(app.origin+'/'+path,{method:'POST',
    headers:{origin:app.origin,'Content-Type':'application/json'},body:JSON.stringify({id,...data})})).status;
  const open=(trace,mode='codex')=>post('open',{mode,dog:{style:'D',gaze:false,voice:'cedar',trace},
    sdp:'v=0\nm=audio foo\nm=application b'});
  const data={rows:[row('ready'),row('heard',{text:'Isolated'})]};
  try{
    assert.equal(await open('yes'),400);
    for(const [trace,mode] of [[false,'codex'],[true,'silent']]){
      assert.equal(await open(trace,mode),200);
      assert.equal(await post('trace',data),409);
      await post('stop');
    }
    assert.equal(existsSync(file),false);
    assert.equal(await open(true),200);
    assert.equal(await post('trace',{...data,id:crypto.randomUUID()}),404);
    assert.equal(await post('trace',data),204);
    assert.equal(await post('clear-trace'),409);
    assert.ok(!(await fetch(app.origin+'/state/bosse-last.jsonl')).ok);
    assert.equal(await post('stop'),204);
    assert.equal(read().at(-1).event,'closed');
    assert.equal(await post('clear-trace'),204);
    assert.ok(!existsSync(file));
  }finally{await app.close()}
});
test('logging failure does not close the call or start another one',async()=>{
  const signals=[],s={report:e=>signals.push(e)};
  const log=new CallTrace(s,async()=>({ok:false}));
  log.add('ready');await log.flush();await log.close();
  assert.deepEqual(signals,[{type:'traceFailed'}]);
});

test('one language lock on ordinary and tool replies, same rules for each configured language',()=>{
  for(const locale of ['sv','en','fr']){
    const s=new Session(()=>{},null,'quick',{locale,style:'D',sight:true});
    const messages=[];
    s.dc={readyState:'open',send:raw=>messages.push(JSON.parse(raw))};
    const prompt=s.instructions();
    assert.equal(prompt.split('SPOKEN LANGUAGE LOCK').length,2);
    assert.match(prompt,locale==='sv'?/vanliga ord/:/familiar words/);
    s.send({type:'response.create',response:{instructions:s.voiceRole()+' Next.'}});
    assert.equal(messages[0].response.instructions.split('SPOKEN LANGUAGE LOCK').length,2);
  }
});
test('speech repair requires two recent replies and the same opted-in voice at review completion',async()=>{
  for(const [enabled,n,switching] of [[false,2,false],[true,1,false],[true,2,true],[true,2,false]]){
    const events=[];
    const voice={dog:{autoSwap:enabled},main:{}};
    const worker=new Reflection({voice,emit:e=>events.push(e)},async data=>{
      if(switching)voice.main={};
      return '{"speech":"repair"}';
    });
    const recent=Array.from({length:n},()=>({human:'Question',dog:'reply'}));
    assert.equal(worker.start(1,recent,'sv',false),202);
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(events[0].note?.speech==='repair',enabled&&n===2&&!switching);
  }
  assert.equal(parseReflection('{"speech":"repair","angle":"oops"}'),undefined);
});
test('flagged speech is not passed on, human context and the new clean reply survive',()=>{
  const s=new Session(()=>{},undefined,'quick',{locale:'sv',style:'D'});
  s.ready=true;let now=0,attempts=0;
  const c=s.conversation=new Conversation(s,async()=>{},()=>now);
  const h=s.handover=new Handover(s,async()=>{},()=>now);
  h.prepare=()=>{attempts++};
  for(let i=1;i<=3;i++){
    now+=9000;
    s.control({type:'input_audio_buffer.speech_started',item_id:'u'+i});
    s.control({type:'input_audio_buffer.speech_stopped'});
    s.control({type:'conversation.item.input_audio_transcription.completed',item_id:'u'+i,transcript:'Question '+i});
    s.control({type:'response.created',response:{id:'r'+i}});
    s.control({type:'output_audio_buffer.started',response_id:'r'+i});
    s.control({type:'response.output_audio_transcript.done',response_id:'r'+i,transcript:i===3?'clean':'garbled'});
    s.control({type:'response.done',response:{id:'r'+i,status:'completed'}});
    s.control({type:'output_audio_buffer.stopped',response_id:'r'+i});
  }
  // A new speech fragment invalidates the conversational idea but not the
  // quality review of two earlier replies on the same connection.
  c.event({type:'input_audio_buffer.speech_started'});s.turn++;
  c.receive({turn:3,locale:'fr',note:{speech:'repair'}});
  assert.equal(attempts,0);
  c.receive({turn:3,locale:'sv',note:{speech:'repair'}});
  assert.equal(attempts,1);
  assert.match(h.dialogue.snapshot(),/Question 1.*Question 2.*Question 3.*clean/);
  assert.doesNotMatch(h.dialogue.snapshot(),/garbled/);
  assert.ok(c.rows.every(r=>r.dog!=='garbled'));
  assert.equal(h.repair(['r1','r2']),false);
  h.close();
});
