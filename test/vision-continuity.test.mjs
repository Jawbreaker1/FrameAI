import test from 'node:test';
import assert from 'node:assert/strict';
import {setImmediate as flush} from 'node:timers/promises';
import {startSight} from '../web/social.mjs';
import {RecentSight} from '../core/recent.mjs';

test('120 Hz mirror sampled every seventh frame keeps both the newest image and 2.45 s of context',()=>{
  let t=0;
  const recent=new RecentSight(null,()=>t);
  for(let i=0;i<200;i++){
    t=i*7000/120;
    const jpeg=Buffer.from([255,216,i,255,217]);
    recent.add(jpeg);
    assert.equal(recent.previous([0])[0].jpeg,jpeg);
    assert.ok(recent.samples.length<=25);
    assert.equal(recent.bytes,5*recent.samples.length);
  }
  const offsets=[2450,1980,1420,910,390,0];
  const frames=recent.previous(offsets);
  assert.equal(frames.length,offsets.length);
  frames.forEach((f,i)=>assert.ok(t-f.at>=offsets[i]&&t-f.at<offsets[i]+250));
  recent.clear();
  assert.equal(recent.bytes,0);
});

test('A long spoken question still uses the available position before the move',()=>{
  let t=0;
  const recent=new RecentSight(null,()=>t);
  const old=Buffer.from('ffd801ffd9','hex'),now=Buffer.from('ffd802ffd9','hex');
  recent.add(old);
  assert.equal(recent.comparisonStart(0),undefined);
  for(t=230;t<=5290;t+=230)recent.add(t<460?old:now);
  const last=recent.samples.at(-1);
  assert.equal(recent.previous([4500],last.at)[0].jpeg,now);
  assert.equal(recent.comparisonStart(last.at).jpeg,old);
  t=6600;
  assert.equal(recent.comparisonStart(last.at).jpeg,now);
  recent.clear();
  assert.equal(recent.comparisonStart(last.at),undefined);
});

function setup(t, recent=true){
  const before={document:globalThis.document,createImageBitmap:globalThis.createImageBitmap,fetch:globalThis.fetch};
  const ui={sight:{checked:true},viewState:{dataset:{}}},images=[],deleted=[],requests=[];
  let now=100;
  t.mock.timers.enable({apis:['setTimeout']});
  t.mock.method(performance,'now',()=>now);
  globalThis.document={getElementById:id=>ui[id],createElement:()=>({
    getContext:()=>({drawImage(){}}),toDataURL:()=>'data:image/jpeg;base64,/9j/2Q=='
  })};
  globalThis.createImageBitmap=async()=>({width:480,height:240,close(){}});
  globalThis.fetch=async(path,o)=>{
    if(path==='/past')return new Response(null,{status:204});
    assert.equal(path,'/sight');
    requests.push(JSON.parse(o.body));
    return new Response('fake',{headers:{'X-View-Buffered-Ms':'130'}});
  };
  const s={id:'a',bodyAt:now,ready:true,speaking:true,turn:1,body:{sight:true,pose:0},dc:{readyState:'open',bufferedAmount:0},
    send(m){
      if(m.type==='conversation.item.create')images.push(m.item.id);
      else if(m.type==='conversation.item.delete')deleted.push(m.item_id);
      else assert.fail('Unexpected control message '+m.type);
    }};
  const cleanup=startSight({ready:true,session:s,dog:{sight:true,recent}});
  t.after(()=>{cleanup();Object.assign(globalThis,before)});
  const advance=async ms=>{
    now+=ms;s.bodyAt=now;t.mock.timers.tick(ms);await flush();
  };
  const ack=async id=>{s.imageEvent({type:'conversation.item.added',item:{id}});await flush()};
  return {s,images,deleted,requests,advance,ack,ui};
}

test('Long utterances keep a confirmed view until the replacement is acknowledged',async t=>{
  const {s,images,deleted,requests,advance,ack,ui}=setup(t);
  s.speechView(false);await flush();assert.equal(images.length,1);
  await ack(images[0]);
  assert.equal((await s.look()).age,130);
  for(let i=1;i<=4;i++){
    await advance(1100);
    assert.equal(images.length,i+1);
    assert.equal(deleted.length,i-1);
    await ack('wrong');
    assert.equal(deleted.length,i-1);
    await ack(images[i]);
    assert.deepEqual(deleted,images.slice(0,i));
  }
  assert.ok(requests.every(x=>x.reason==='speech'));
  s.speaking=false;s.speechView(true);
  await advance(1100);assert.equal(images.length,6);
  ui.sight.checked=false;ui.sight.onchange();await flush();
  await ack(images[5]);await advance(8000);
  assert.equal(await s.look(),undefined);
  assert.equal(images.length,6);
  assert.deepEqual(deleted,images);
});

test('changing voice keeps the capture cooldown but speech can still refresh the view',async t=>{
  const {s,images,advance,ack,requests}=setup(t,false);
  s.speaking=false;
  await advance(150);await ack(images[0]);
  assert.equal(requests.length,1);
  s.resetView();
  await advance(150);await advance(3200);
  assert.equal(requests.length,1);
  await advance(250);
  assert.equal(requests.length,2);
  assert.equal(requests[1].reason,'background');
  await ack(images[1]);
  s.resetView();await advance(650);
  s.speaking=true;s.speechView(false);await flush();
  assert.equal(requests.length,3);assert.equal(requests[2].reason,'speech');
  await ack(images[2]);
});

test('Failed handover never renews the old deadline or reuses its inspection id',async t=>{
  const {s,images,deleted,advance,ack}=setup(t);
  s.speechView(false);await flush();await ack(images[0]);
  await advance(1100);
  s.imageEvent({type:'error',error:{event_id:images[1]}});
  await flush();
  assert.deepEqual(deleted,[images[1]]);
  assert.equal(await s.look(),undefined);
  await advance(769);assert.equal(deleted.length,1);
  await advance(1);assert.deepEqual(deleted,[images[1],images[0]]);
});

test('Without recent sight no extra follow-up uploads run',async t=>{
  const {s,images,advance,ack}=setup(t,false);
  s.speechView(false);await flush();await ack(images[0]);
  await advance(2400);assert.equal(images.length,1);
});

test('A response defers extra images and the follow-up window ends even with the user still visible',async t=>{
  const {s,images,advance,ack}=setup(t);
  s.speechView(false);await flush();await ack(images[0]);
  s.speaking=false;s.speechView(true);s.responding=true;
  await advance(1100);assert.equal(images.length,1);
  s.responding=false;
  await advance(300);assert.equal(images.length,2);await ack(images[1]);
  await advance(1100);await ack(images[2]);
  await advance(1100);await ack(images[3]);
  await advance(1100);assert.equal(images.length,4);
  s.viewLost();s.body.sight=false;
  await advance(6500);assert.equal(images.length,4);
});
