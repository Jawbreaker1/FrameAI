import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {serve} from '../server.mjs';
import {companionMemory} from '../core/memory.mjs';
import {Session} from '../web/session.mjs';
test('Multilingual transcripts and reported speech do not trigger commands by themselves',()=>{
  const events=[],s=new Session(e=>events.push(e),undefined,'quick',dog);
  s.ready=true;
  for(const text of ['Kom hit!','Lägg dig inte','Stand up','He said sit','¿Puedes caminar?','おすわり'])s.heard(text);
  assert.deepEqual(events,[]);assert.ok(!s.motion);
});
const dog={style:'C',voice:'cedar',gaze:false,sight:true,memory:true};
test('No invented motion, same-turn transcript/tool dedup, intermediate pose, stale ACK and supersession',async()=>{
  const events=[],packets=[];
  const s=new Session(e=>events.push(e),undefined,'quick',dog);
  s.send=e=>packets.push(e);s.ready=true;
  const calls=()=>packets.filter(e=>e.item?.type==='function_call_output').map(e=>e.item.output);
  const call=(action,call_id)=>s.petCall({call_id,name:'frameai_move',arguments:JSON.stringify({action})});
  s.heard('Lägg dig ner.');
  const result=call('lie','one');
  const body=(serial,pose)=>s.onBody({type:'body',serial,pose,sight:false,touch:false});
  assert.equal(events.filter(x=>x.type==='move').length,1);
  body(0,5);body(1,6);await Promise.resolve();
  assert.equal(calls().length,0);
  body(1,5);await result;
  assert.match(calls()[0],/Bekräftat · ligger/);
  const interrupted=call('stand','two');
  const next=call('walk','three');
  await interrupted;
  assert.match(calls()[1],/inte bekräftad/);
  body(3,2);await next;body(3,1);
  await call('status','four');
  assert.match(calls()[3],/står/);
  s.bodyAt-=2000;await call('status','five');
  assert.match(calls()[4],/saknar bekräftat läge/);
});
test('One companion across restarts, bounded categories, edit, dedup, expiry, pause and clear',t=>{
  const dir=mkdtempSync(join(tmpdir(),'frameai-notes-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  let time=Date.now();
  const open=()=>companionMemory(dir,()=>time);
  const {act}=open();
  const kind='skämt';
  act({op:'policy',kind,days:7});
  const data=act({op:'add',kind,text:'Dörren heter Leffe.'});
  const key=data.items[0].key;
  act({op:'add',kind,text:'Dörren heter Leffe!!'});
  act({op:'edit',key,text:'Dörren heter Lo.'});
  assert.deepEqual(open().recall().map(r=>r[1]),['Dörren heter Lo.']);
  act({op:'enabled',enabled:false});
  assert.equal(open().recall().length,0);
  assert.throws(()=>act({op:'add',kind,text:'Avbrott'}));
  act({op:'enabled',enabled:true});
  assert.throws(()=>act({op:'add',kind,text:'Mitt lösenord är x'}));
  assert.throws(()=>act({op:'add',kind:'plats',text:'Gatan'}));
  act({op:'policy',kind:'intresse',days:-1});
  assert.throws(()=>act({op:'add',kind:'intresse',text:'Hockey'}));
  time+=8*86400000;
  assert.equal(open().act().items.length,0);
  const note=act({op:'add',kind,text:'Hej du'}).items[0];
  act({op:'delete',key:note.key});
  assert.equal(open().recall().length,0);
  act({op:'add',kind,text:'Hej igen'});
  act({op:'clear'});assert.equal(open().recall().length,0);
});

test('Shared view requires an active opted-in conversation, fresh native indicator and same origin',async t=>{
  let report,pictures=0;
  const app=await serve({device:'standalone',capture:async()=>{pictures++;return Buffer.from('fake')},
    startDog:(_,emit)=>{report=emit;return {pose:()=>true,stop(){}}},
    Voice:class{open(){}close(){}}});
  t.after(()=>app.close());
  const id=crypto.randomUUID();
  const post=(path,body={},origin=app.origin)=>fetch(app.origin+'/'+path,{method:'POST',
    headers:{origin,'Content-Type':'application/json'},body:JSON.stringify({id,...body})});
  const pose={pose:[0,0,0,0,0],center:false,sight:true};
  const frame={type:'body',sight:true,pose:0};
  assert.equal((await post('sight')).status,404);
  await post('open',{mode:'silent',dog});
  await post('pose',pose);report(frame);
  assert.equal((await post('sight')).status,409);
  await post('stop');
  await post('open',{mode:'codex',dog,sdp:'v=0\nm=audio foo\nm=application bar'});
  await post('pose',pose);
  assert.equal((await post('sight')).status,409);
  report({...frame,pose:7});
  assert.equal((await post('sight')).status,409);
  report(frame);
  assert.equal((await post('sight',{},'https://invalid.invalid')).status,403);
  assert.equal(pictures,0);
  assert.equal((await post('sight')).status,200);
  assert.equal((await post('sight')).status,409);
  assert.equal(pictures,1);
  await post('stop');
});

test('Stop waits for the OpenXR lock to be released before a new dog launches',async t=>{
  const closing=Promise.withResolvers(),unlock=Promise.withResolvers();
  const app=await serve({device:'standalone',startDog:()=>({
    stop(){closing.resolve();return unlock.promise}
  })});
  t.after(()=>app.close());
  const id=crypto.randomUUID();
  const post=path=>fetch(app.origin+'/'+path,{method:'POST',
    headers:{origin:app.origin,'Content-Type':'application/json'},body:JSON.stringify({id,mode:'silent',dog})});
  await post('open');
  const stop=post('stop');
  await closing.promise;
  try{assert.equal((await post('open')).status,409)}finally{unlock.resolve()}
  assert.equal((await stop).status,204);
  assert.equal((await post('open')).status,200);
  assert.equal((await post('stop')).status,204);
});

test('Fetch and drop require physical acknowledgement and cannot steal a held toy',async()=>{
  const events=[],s=new Session(e=>events.push(e),undefined,'quick',dog);
  s.ready=true;s.send=()=>{};
  const body=(toy,pose=1)=>s.onBody({type:'body',serial:s.serial||0,pose,sight:false,touch:false,toy});
  body(0);
  let result;
  const fetch=s.playToy('fetch_toy').then(text=>result=text);
  assert.equal(events.at(-1).action,3);
  body(1,3);await Promise.resolve();assert.equal(result,undefined);
  body(2,3);await fetch;assert.match(result,/i munnen/);
  const drop=s.playToy('drop_toy');
  body(6);assert.match(await drop,/släppt/);
  body(4);assert.match(await s.playToy('fetch_toy'),/Din vän håller/);
  assert.equal(events.filter(x=>x.type==='move').length,1);
  assert.ok(!s.toyCommand);
});
test('The TV is shared context for opinions, exact observations still require evidence',()=>{
  const s=new Session(()=>{},undefined,'quick',dog);
  s.ready=true;
  const sent=[];s.send=m=>sent.push(m);
  s.onBody({type:'body',pose:1,looking:2,sight:true,toy:0});
  assert.match(sent.at(-1).item.content[0].text,/åsiktsfråga/);
  assert.match(s.instructions(),/Questions about your taste/);
  assert.match(s.instructions(),/Pekning och små detaljer kräver extra granskning/);
  const choices=name=>s.tools.find(t=>t.name===name).parameters.properties.action.enum;
  assert.ok(choices('frameai_move').includes('lie'));
  assert.ok(!choices('frameai_move').includes('drop_toy'));
  assert.deepEqual(choices('frameai_toy'),['fetch_toy','drop_toy']);
});
test('Lie while carrying the plush releases speech early, never the toy. Only a matching body update confirms lying',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const events=[],packets=[],s=new Session(e=>events.push(e),undefined,'quick',dog);
  s.send=m=>packets.push(m);s.ready=true;
  const body=(serial,pose)=>s.onBody({serial,pose,toy:5});
  body(0,1);
  s.control({type:'input_audio_buffer.speech_started'});
  s.control({type:'input_audio_buffer.speech_stopped'});
  s.control({type:'response.created'});
  const request=s.petCall({name:'frameai_move',call_id:'1',arguments:'{"action":"lie"}'});
  body(1,6);
  t.mock.timers.tick(150);await request;
  assert.equal(s.motion.action,5);assert.equal(s.body.toy,5);assert.ok(!s.toyCommand);
  assert.match(packets.find(m=>m.item?.call_id==='1').item.output,/ännu inte bekräftad/);
  const responses=()=>packets.filter(m=>m.type==='response.create').length;
  assert.equal(responses(),0);
  s.control({type:'response.done'});assert.equal(responses(),1);
  body(0,5);assert.ok(s.motion);
  body(1,5);assert.equal(s.motion,null);
  assert.equal(responses(),1);assert.equal(s.state(),'ligger');
  assert.equal(events.filter(x=>x.type==='move').length,1);
});
test('Toy release requires an explicit object, has no pose side effect, and a new turn prevents delayed speech',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const events=[],packets=[],s=new Session(e=>events.push(e),undefined,'quick',dog);
  s.send=m=>packets.push(m);s.ready=true;
  s.onBody({serial:0,pose:1,toy:2});
  const invoke=(name,action,object,reference)=>s.petCall({name,call_id:crypto.randomUUID(),arguments:JSON.stringify({action,object,reference})});
  await invoke('frameai_move','drop_toy');
  await invoke('frameai_toy','drop_toy');
  await invoke('frameai_toy','drop_toy','dog');
  assert.ok(!s.toyCommand);packets.length=0;
  s.control({type:'input_audio_buffer.speech_started',item_id:'a'});
  s.heard('Lägg dig ner.','a');
  await invoke('frameai_toy','drop_toy','toy','nallen');
  assert.equal(s.toyCommand,undefined);
  s.control({type:'input_audio_buffer.speech_started',item_id:'b'});
  s.heard('Släpp nallen!','b');packets.length=0;
  const req=invoke('frameai_toy','drop_toy','toy','nallen');
  await Promise.resolve();
  assert.equal(s.toyCommand.action,'drop_toy');
  s.control({type:'input_audio_buffer.speech_started'});
  t.mock.timers.tick(200);await req;
  assert.ok(!packets.some(m=>m.type==='response.create'));
  s.onBody({serial:0,pose:1,toy:6});
  assert.equal(s.toyCommand,null);assert.ok(!events.some(e=>e.type==='move'));
});
test('A slow mirror allows a brief reaction before capture, then exactly one detail result',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const packets=[],s=new Session(()=>{},undefined,'quick',dog);
  const view=Promise.withResolvers();s.body={sight:true,pose:1};s.turn=2;
  s.look=()=>view.promise;s.send=m=>packets.push(m);s.ready=true;
  const req=s.inspectTarget('point','','check');
  t.mock.timers.tick(550);t.mock.timers.tick(100);
  assert.match(packets[1].event_id,/^return_preview_/);
  s.control({type:'response.created'});s.control({type:'response.done'});
  view.resolve(null);await req;t.mock.timers.tick(100);
  assert.equal(packets.length,3);assert.match(packets[2].response.instructions,/No reliable detail/);
  assert.ok(!s.inspection);s.releaseReturn();
});
