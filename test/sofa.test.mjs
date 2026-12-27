import test from 'node:test';
import assert from 'node:assert/strict';
import {serve} from '../server.mjs';
import {character,mouth,attachFace} from '../web/dog.mjs';
import {Session} from '../web/session.mjs';
import {parseDogBinding} from '../frame/dog.mjs';
import {setTimeout as wait} from 'node:timers/promises';

test('Controller binding status accepts both installed formats and rejects bad output flags',()=>{
  assert.deepEqual(parseDogBinding('DOG_BIND 1 0'),{type:'binding',frame:true,code:0});
  assert.deepEqual(parseDogBinding('DOG_BIND 1 0 inputs=8 haptics=1'),
    {type:'binding',frame:true,code:0,inputs:8,haptics:true});
  assert.equal(parseDogBinding('DOG_BIND 0 0 inputs=7 haptics=0').haptics,false);
  assert.equal(parseDogBinding('DOG_BIND 1 0 inputs=8 haptics=2'),undefined);
});

test('Quiet Companion does not open a voice and accepts only local controls',async t=>{
  const id=crypto.randomUUID();
  let stopped=0,poses=0,voices=0;
  const app=await serve({device:'standalone',Voice:class {constructor(){voices++}},
    startDog:({gaze,talk},emit)=>{
      assert.equal(gaze,false);assert.equal(talk,false);
      emit({type:'dogReady'});
      return {pose:(data,c)=>{poses++;assert.equal(c,true);return true;},stop:()=>stopped++};
    }});
  t.after(()=>app.close());
  const post=(path,body,origin=app.origin)=>fetch(app.origin+'/'+path,{method:'POST',
    headers:{origin,'Content-Type':'application/json'},body:JSON.stringify({id,...body})});
  const dog={style:'B',voice:'ash',gaze:false};
  assert.equal((await post('open',{mode:'silent'})).status,400);
  assert.equal((await post('open',{mode:'silent',dog:{...dog,gaze:'on'}})).status,400);
  assert.equal((await post('open',{mode:'silent',dog:{...dog,voice:'other'}})).status,400);
  const started=await post('open',{mode:'silent',dog});
  assert.equal(started.status,200);
  const body={pose:[.4,0,0,-.8,0],center:true};
  assert.equal((await post('pose',body,'https://foreign.invalid')).status,403);
  assert.equal((await post('pose',{...body,id:crypto.randomUUID()})).status,404);
  assert.equal((await post('pose',{...body,pose:[2,0,0,0,0]})).status,400);
  assert.equal((await post('pose',{...body,pose:[0,null,0,0,0]})).status,400);
  assert.equal((await post('pose',body)).status,204);
  for(const [id,power] of [[7,1],[1.5,.9],[-1,.1],[4,1.01],[3,null]]){
    assert.equal((await post('pose',{...body,pose:[...body.pose,id,power]})).status,400);
  }
  assert.equal((await post('pose',{...body,pose:[...body.pose,3,.85]})).status,204);
  assert.equal((await post('lookup',{job:'j',query:'test'})).status,409);
  for(const [action,serial] of [[9,1],[1,.2],[-1,1],[1,65536]]){
    assert.equal((await post('pose',{...body,pose:[...body.pose,3,.85,action,serial]})).status,400);
  }
  assert.equal((await post('pose',{...body,pose:[...body.pose,3,.85,2,1]})).status,204);
  assert.equal((await post('stop',{})).status,204);
  assert.equal((await post('pose',body)).status,404);
  assert.match(await started.text(),/dogReady/);
  assert.deepEqual([voices,poses,stopped],[0,3,1]);
});

test('Vowel energy, silence and interruption drive only the mouth controls',async()=>{
  const bins=new Float32Array(256).fill(-100);
  bins[3]=-8;
  const low=mouth(.08,bins,48000);
  bins[3]=-100;bins[13]=-8;
  const mid=mouth(.08,bins,48000);
  assert.ok(low[1]>mid[1]&&low[2]<mid[2]);
  assert.deepEqual(mouth(.001,bins,48000),[0,0,0]);
  const poses=[];
  const a={session:{id:'test'},context:{sampleRate:48000},ready:true,mood:-.5,
    input:{active:true},output:{level:.08,analyser:{frequencyBinCount:256,getFloatFrequencyData:d=>d.set(bins)}}};
  const link=attachFace(a,async (path,packet)=>{assert.equal(path,'pose');poses.push(packet);return {ok:true};},assert.fail);
  try{
    link.center();
    await wait(85);
    assert.ok(poses[0].center&&poses[0].pose[0]>0);
    assert.equal(poses[0].haptics,2);
    a.dog={haptics:0};
    a.cleared=true;
    await wait(65);
    assert.equal(poses.at(-1).haptics,0);
    assert.deepEqual(poses.at(-1).pose,[0,0,0,-.5,1]);
    a.output.muted=true;a.cleared=false;
    await wait(65);
    assert.deepEqual(poses.at(-1).pose,[0,0,0,-.5,1]);
    assert.equal(poses.filter(p=>p.center).length,1);
  }finally{link.close();}
  const total=poses.length;await wait(65);assert.equal(poses.length,total);
});

test('Only the companion gets research, cancellation and motion tools',()=>{
  const sent=[];
  for(const dog of [undefined,{style:'C'}]){
    const s=new Session(()=>{},undefined,'quick',dog);
    s.send=m=>sent.push(m.session);
    s.configure();
  }
  assert.doesNotMatch(sent[0].instructions,/labrador/);
  assert.match(sent[1].instructions,/labrador/);
  assert.match(sent[1].instructions,/vafan/);
  assert.doesNotMatch(character('A'),/vafan/);
  assert.deepEqual(sent[0].tools.map(t=>t.name),['frameai_ram']);
  assert.deepEqual(sent[1].tools.map(t=>t.name),['frameai_ram','frameai_lookup','frameai_cancel','frameai_move','frameai_toy','frameai_language','frameai_expression','frameai_social','frameai_profile']);
  assert.equal(sent[1].audio.input.turn_detection.interrupt_response,true);
});

test('Expression calls are typed and independent of transcript language',async()=>{
  const events=[];
  const s=new Session(e=>events.push(e),undefined,'quick',{style:'C'});
  s.ready=true;s.send=()=>{};
  s.heard('Se inte arg ut.');s.heard('¿Puedes parecer feliz?');
  const act=(expression,strength)=>s.petCall({name:'frameai_expression',call_id:crypto.randomUUID(),arguments:JSON.stringify({expression,strength})});
  await act('unknown');await act('happy',2);await act('constructor');
  assert.equal(events.filter(e=>e.type==='acting').length,0);
  await act('skeptical',.7);await act('angry');
  assert.deepEqual(events.filter(e=>e.type==='acting'),[{type:'acting',id:3,strength:.7},{type:'acting',id:4,strength:.9}]);
});

test('A diagnostic result waits for the current voice and does not interrupt an active user',()=>{
  const sent=[];
  const s=new Session(()=>{},undefined,'quick',{style:'B'});
  s.send=m=>sent.push(m.type);
  s.control({type:'response.created'});
  s.control({type:'output_audio_buffer.started'});
  s.call='ram-test';
  s.finishTool({type:'ram',free:3.14});
  s.control({type:'response.done'});
  assert.deepEqual(sent,['conversation.item.create']);
  s.control({type:'output_audio_buffer.stopped'});
  assert.deepEqual(sent,['conversation.item.create','response.create']);
  s.control({type:'input_audio_buffer.speech_started'});
  s.call='ram-test-2';
  s.finishTool({type:'ram',free:3.12});
  s.control({type:'input_audio_buffer.speech_stopped'});
  s.control({type:'response.created'});
  s.control({type:'response.done'});
  assert.deepEqual(sent,['conversation.item.create','response.create','conversation.item.create']);
});

test('A temporary expression changes while the same reply continues',async()=>{
  const bins=new Float32Array(256).fill(-100);bins[2]=-10;
  const a={session:{id:'local'},ready:true,expression:0,strength:.85,
    context:{sampleRate:48000},override:{id:3,until:performance.now()+10000},
    output:{level:.08,analyser:{frequencyBinCount:256,getFloatFrequencyData:d=>d.set(bins)}}};
  const poses=[];
  const done=Promise.withResolvers();
  const link=attachFace(a,async (path,packet)=>{
    poses.push(packet.pose);
    if(poses.length===1)a.override.until=0;
    if(poses.length===2)done.resolve();
    return {ok:true};
  },assert.fail);
  try{
    await done.promise;
    assert.deepEqual(poses.slice(0,2).map(p=>p.slice(5)),[[3,.85],[0,.85]]);
    assert.ok(poses.every(p=>p[0]>.04));
  }finally{link.close()}
});
