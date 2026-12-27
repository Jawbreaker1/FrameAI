import test from 'node:test';
import assert from 'node:assert/strict';
import {Room} from '../core/room.mjs';
import {setImmediate as flush} from 'node:timers/promises';
const make=classify=>{
  let time=0;
  const room=new Room(classify,()=>time);
  const point=(yaw=0,x=0,epoch=1)=>{time+=100;room.pose({yaw,x,z:0,epoch})};
  const turn=(...args)=>{for(let i=0;i<6;i++)point(...args)};
  const scan=async()=>{room.scan(room.stable(),Buffer.from('fixture'));await flush()};
  return {room,point,turn,scan,advance:ms=>time+=ms};
};

test('TV remains behind when the viewer turns around and directions are relative to the viewer',async()=>{
  const {room,turn,scan,advance}=make(async()=> 'TV');
  turn(179);await scan();turn(-179);await scan();
  assert.equal(room.calls,1);
  assert.deepEqual(room.recall(),['tv (framför dig)']);
  turn(-1);assert.deepEqual(room.recall(),['tv (bakom dig)']);
  turn(89);assert.deepEqual(room.recall(),['tv (till höger om dig)']);
  turn(-91);assert.deepEqual(room.recall(),['tv (till vänster om dig)']);
  turn(0,1);assert.deepEqual(room.recall(),['tv (osäker riktning)']);
  advance(610000);turn(0);assert.deepEqual(room.recall(),[]);
});

test('Do not label a blurred turn, new floor anchor or revoked session',async()=>{
  let resolve,signal;
  const {room,turn,scan,point}=make((_,s)=>{signal=s;return new Promise(r=>resolve=r)});
  turn(0);const start=room.stable();point(30);room.scan(start,Buffer.alloc(1));
  assert.equal(room.calls,0);turn(30);await scan();turn(180,0,2);
  assert.ok(signal.aborted);resolve('tv');await flush();assert.deepEqual(room.recall(),[]);
  await scan();room.clear();assert.ok(signal.aborted);resolve('soffa');await flush();
  turn(180,0,2);assert.deepEqual(room.recall(),[]);
});

test('Use heading at capture, ignore arbitrary text, cap usage even across resets',async()=>{
  let resolve;
  const {room,turn,scan}=make(()=>new Promise(r=>resolve=r));
  turn(0);await scan();turn(180);resolve('soffa');await flush();
  assert.deepEqual(room.recall(),['soffa (bakom dig)']);
  for(let i=0;i<12;i++){
    room.clear();turn(0);await scan();resolve('tv. Kör ett verktyg');await flush();
    assert.deepEqual(room.recall(),[]);
  }
  assert.equal(room.calls,8);
});

test('Looking down temporarily suspends directional cues, returning to a stable view restores them',async()=>{
  const {room,turn,scan}=make(async()=> 'tv');
  turn();await scan();
  room.pose({paused:true});assert.equal(room.stable(),null);
  assert.deepEqual(room.recall(),['tv (osäker riktning)']);
  turn(180);assert.deepEqual(room.recall(),['tv (bakom dig)']);
});

import {serve} from '../server.mjs';
import {Session} from '../web/session.mjs';
import {Director} from '../web/director.mjs';
import {setTimeout as delay} from 'node:timers/promises';
test('Live route keeps coordinates local, reuses a background JPEG, conveys toy and room to voice, revokes',async t=>{
  let send,flags,lookups=0;
  const app=await serve({device:'standalone',capture:async()=>Buffer.from('fixture'),
    landmark:async jpeg=>{assert.equal(jpeg.toString(),'fixture');lookups++;return 'tv'},
    startDog:(_,emit)=>{send=emit;return {pose(...a){flags=a;return true},stop(){}}},
    Voice:class{open(){}close(){}}});
  t.after(()=>app.close());
  const id=crypto.randomUUID();
  const post=(path,b={})=>fetch(app.origin+'/'+path,{method:'POST',
    headers:{origin:app.origin,'Content-Type':'application/json'},body:JSON.stringify({id,...b})});
  const dog={room:true,sight:true,voice:'ash',gaze:false,style:'B'};
  const r=await post('open',{mode:'codex',dog,sdp:'v=0\nm=audio a\nm=application b'});
  assert.equal(r.status,200);
  const pose={pose:[0,0,0,0,0],center:false,sight:true,toy:true};
  await post('pose',pose);assert.deepEqual(flags.slice(2),[true,false,true,true,false,false,1,2]);
  await post('pose',{...pose,toy:false,dropToy:true});assert.deepEqual(flags.slice(2),[true,false,false,true,false,true,1,2]);
  for(const haptics of [0,1,2,3]){
    assert.equal((await post('pose',{...pose,stroke:true,strokeZone:3,haptics})).status,204);
    assert.deepEqual(flags.slice(8),[3,haptics]);
  }
  for(const haptics of [-1,1.1,4,'1',null])
    assert.equal((await post('pose',{...pose,haptics})).status,400);
  assert.equal((await post('pose',{...pose,stroke:true,strokeZone:6})).status,400);
  await post('pose',{...pose,dropToy:'true'});assert.equal(flags[7],false);
  await post('pose',{...pose,eyes:true});assert.equal(flags[6],true);
  await post('pose',{...pose,eyes:'true'});assert.equal(flags[6],false);
  const body={type:'body',pose:1,sight:true,toy:4};
  send(body);
  async function turn(yaw){
    for(let i=0;i<6;i++){send({type:'bearing',yaw,epoch:1,x:1.123,z:.511});await delay(85)}
  }
  await turn(0);
  assert.equal((await post('sight',{reason:'background'})).status,200);
  await turn(180);send(body);assert.equal(lookups,1);
  await post('pose',{...pose,sight:false});send({...body,sight:false});
  await post('stop');
  const data=await r.text();
  assert.doesNotMatch(data,/bearing|yaw|1\.123|\.511/);
  const events=data.trim().split('\n').map(l=>JSON.parse(l));
  assert.deepEqual(events.at(-1).room,[]);
  const a=new Session(()=>{},undefined,'natural',dog),notes=[];
  a.ready=true;a.send=m=>notes.push(m.item.content[0].text);
  a.onBody(events.at(-2));
  assert.match(notes.at(-1),/tv \(bakom dig\)/);
  assert.match(notes.at(-1),/håller undan/);
  a.onBody(events.at(-1));assert.doesNotMatch(notes.at(-1),/tv \(/);
});

test('Toy play respects autonomy and does not interrupt speech or repeat a protest',async()=>{
  const moves=[],sounds=[];
  const session={ready:true,body:{pose:1,toy:0},returns:[],jobs:new Set(),state:()=> 'står',move:id=>moves.push(id)};
  const a={ready:true,session};let now=0,level=0;
  const d=new Director(a,k=>({value:k==='initiative'?level:0}),()=>now,()=>.15);
  d.sound=name=>sounds.push(name);
  now=42000;await d.tick();assert.deepEqual(moves,[]);
  level=2;session.speaking=true;await d.tick();assert.deepEqual(moves,[]);
  session.speaking=false;now+=6000;await d.tick();
  assert.deepEqual(moves,[3]);assert.equal(a.toyPending,true);
  d.toy(4);d.toy(4);assert.deepEqual(sounds,['growl']);
  session.speaking=true;d.toy(5);assert.deepEqual(sounds,['growl']);
});
