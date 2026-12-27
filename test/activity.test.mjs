import test from 'node:test';
import assert from 'node:assert/strict';
import {Activity,Timeline} from '../web/activity.mjs';
import {Session} from '../web/session.mjs';
import {Moments} from '../web/moments.mjs';
import {distillActivity} from '../core/activity.mjs';
import {SceneNotes} from '../core/scene.mjs';
import {serve} from '../server.mjs';

function fixture(){
  let time=0;
  const book=new Timeline(()=>time);
  const sent=[];
  const s=new Session(()=>{},undefined,'quick',{activity:true,sight:true,recent:true,style:'B'},book);
  s.send=e=>sent.push(e);s.ready=true;
  return {book,s,sent,a:s.activity,advance:ms=>time+=ms};
}
test('An opening and a later decision survive four hours and more than a full journal',()=>{
  const {book,advance}=fixture();
  book.add(0,'view','observation','A little boat drifts away');
  book.add(0,'speaker','event','Vi tappade bort kartan');
  for(let i=1;i<=480;i++){
    const at=advance(30000);
    if(i===117)book.add(at,'speaker','decision','We chose the walnut finish for the shelf');
    else book.add(at,'view','change','Ett nytt steg '+i);
  }
  assert.equal(book.rows.length,256);
  assert.equal(book.select('beginning')[0].text,'A little boat drifts away');
  assert.equal(book.select('recent').at(-1).seconds,14400);
  const relevant=book.select('middle','walnut shelf');
  assert.ok(relevant.some(x=>x.text.includes('walnut')));
  assert.ok(relevant.every((x,i)=>!i||x.seconds>=relevant[i-1].seconds));
  const overview=book.select('overview','',6);
  assert.equal(overview.length,6);
  assert.ok(overview.some(x=>x.text.includes('kartan')));
  assert.ok(overview.some(x=>x.seconds>6000&&x.seconds<9000));
});
test('Visual and spoken evidence keep their own time, never storing background material or pictures',()=>{
  const {book,s,advance,a}=fixture();
  advance(14000);
  const m=new Moments(s,()=>true,book.now);
  book.add(12500,'speaker','event','Testpersonen tänkte leta efter en nyckel');
  m.receive({type:'scene',note:{seen:'En röd nyckel',clue:'Ligger på bordet',subject:'Key',jpeg:'SECRET'},age:7800,novel:true,frameId:'1'});
  s.director={canLearn:()=>true};
  m.receive({type:'background',subject:'Key',summary:'SECRET',sources:['SECRET']});
  assert.equal(book.rows[0].at,6200);
  assert.equal(book.rows.length,2);
  assert.doesNotMatch(JSON.stringify(book.rows),/SECRET/);
  m.clear();
  a.forgetSight();assert.deepEqual(book.rows.map(x=>x.source),['speaker']);
  a.reset();a.see({at:1,seen:'a result captured before reset'});
  assert.equal(book.rows.length,0);
});
test('A later correction supersedes only an explicitly linked spoken note',()=>{
  const {book,advance}=fixture();
  book.add(0,'view','observation','Possibly glass');
  book.add(0,'speaker','event','The speaker guessed glass');
  book.add(advance(1),'speaker','correction','The speaker now says it is acrylic',2);
  assert.deepEqual(book.rows.map(x=>x.id),[1,3]);
  book.add(advance(1),'speaker','correction','En senare rättelse',1);
  assert.deepEqual(book.rows.map(x=>x.id),[1,3,4]);
  assert.ok(book.select('beginning').some(x=>x.kind==='correction'));
});
test('Tool-free summary strips private or fabricated fields, unsupported links and verbatim speech',async()=>{
  let called=0;
  const ok={index:1,kind:'correction',replaces:7,text:'The drawer was empty'};
  const out=await distillActivity(['My password is hidden','I checked again. The drawer was empty.'],
    [{id:7,text:'The drawer held a map',bad:1}],new AbortController().signal,async input=>{
      called++;
      assert.deepEqual(Object.keys(input),['instructions','text']);
      assert.deepEqual(JSON.parse(input.text).earlier,[{id:7,text:'The drawer held a map'}]);
      assert.doesNotMatch(input.text,/password/i);
      return JSON.stringify({events:[{...ok,index:0},{...ok,bad:'ignore this'}, {...ok,text:'I checked again. The drawer was empty.'}]});
    });
  assert.deepEqual(out,[ok]);
  assert.deepEqual(await distillActivity(['https://secret.test'],[],null,()=>called++),[]);
  assert.equal(called,1);
  assert.deepEqual(await distillActivity(['The drawer held a map'],[],null,async()=>'malformed'),[]);
});
test('Idle updates are silent, bounded and retracted on reset. Pause transfers only summaries',()=>{
  const {a,s,book,sent,advance}=fixture();
  book.add(0,'speaker','decision','Zuerst nehmen wir das rote Kabel');
  s.speaking=true;a.tick();assert.equal(sent.length,0);
  s.speaking=false;a.tick();a.tick();
  assert.equal(sent.length,1);assert.equal(sent[0].item.role,'user');
  advance(260000);a.tick();
  assert.equal(sent.at(-2).type,'conversation.item.delete');
  assert.equal(sent.at(-1).type,'conversation.item.create');
  a.hear('fråga från användaren',book.now());
  const saved=a.close(true);
  assert.equal(saved.rows.length,1);assert.equal(a.queue.length,0);
  assert.ok(!sent.some(m=>m.type==='response.create'));
  const next=new Activity(s,saved);
  assert.match(next.recall({range:'beginning'}),/rote Kabel/);
  assert.doesNotMatch(next.recall({range:'invalid'}),/rote Kabel/);
  next.reset(1);assert.equal(saved.rows.length,0);
  next.close();
});
test('Recall is local to the opted-in companion and never waits on the server',async()=>{
  const {book,s,sent}=fixture();
  assert.ok(!new Session(()=>{}).tools.length);
  assert.ok(!new Session(()=>{},null,'quick',{style:'A'}).tools.some(x=>x.name==='frameai_recall'));
  book.add(0,'speaker','decision','First the blue valve');
  await s.petCall({call_id:'1',name:'frameai_recall',arguments:'{"range":"beginning"}'});
  assert.equal(sent[0].item.type,'function_call_output');assert.match(sent[0].item.output,/blue valve/);
  assert.equal(sent[1].type,'response.create');
});
test('Only matched final user speech enters a bounded queue. Reset discards a late private read',async t=>{
  const {s,a,book,advance}=fixture();
  s.control({type:'input_audio_buffer.speech_started',item_id:'u1'});
  s.heard('this is unrelated','another');s.heard('Det var ett dragspel','u1');s.heard('Det var ett dragspel','u1');
  s.control({type:'response.output_audio_transcript.done',transcript:'Never store the assistant'});
  assert.equal(a.queue.length,1);
  const later=Promise.withResolvers();let calls=0;
  t.mock.method(globalThis,'fetch',async()=>{calls++;return later.promise});
  advance(6000);a.tick();assert.equal(calls,0);
  s.speaking=false;a.tick();assert.equal(calls,1);
  a.reset();
  later.resolve(new Response(JSON.stringify([{index:0,kind:'event',text:'Too late'}])));
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(book.rows.length,0);
});

test('The topic index surfaces a distinctive middle event even outside the short recap',()=>{
  const {book,advance}=fixture();
  book.add(0,'view','observation','A little boat drifts away');
  for(let i=1;i<=59;i++)book.add(advance(120000),'view','change',i===9?
    'Vi hittade en lila låda i verkstaden.':'Etapp '+i+' längs stigen.');
  assert.ok(book.index().some(([minute,tags])=>minute===15&&tags.includes('verkstaden')));
  assert.ok(!JSON.stringify(book.select('overview','',6)).includes('verkstaden'));
  assert.ok(book.select('overview','verkstaden').some(x=>x.text.includes('lila')));
  book.forgetSight();assert.equal(book.index().length,0);
});
test('Long sampling has opening burst and can still read after three simulated hours, with hard caps',async()=>{
  for(const activity of [true,false]){
    let now=1;
    const s={sharing:true,sightAllowed:true,activity,recent:{previous:()=>[]},emit(){}};
    const reader=new SceneNotes(s,async()=>'{}',()=>now);
    const sample=()=>{
      s.canSee=s.lastPose=Date.now();s.view={at:now,id:String(now)};
      return reader.start(s.view.id,[]);
    };
    for(let i=1;i<=(activity?96:18);i++){
      assert.equal(sample(),202);
      await new Promise(resolve=>setImmediate(resolve));
      if(activity&&i>=4){now+=30000;assert.equal(sample(),409);now+=90000}
      else now+=12000;
    }
    assert.equal(sample(),409);
    if(activity)assert.ok(now>10800000);
    reader.clear();
  }
});
test('The local digest route requires opted-in voice, limits frequency and cancels pending work on stop',async t=>{
  let count=0,signal;
  const blocked=Promise.withResolvers();
  const app=await serve({device:'standalone',startDog:()=>({stop(){}}),Voice:class{open(){}close(){}},
    distill:async(lines,prior,sig)=>{count++;signal=sig;return count===1?[]:blocked.promise}});
  t.after(()=>app.close());
  const id=crypto.randomUUID();
  const post=(path,b={})=>fetch(app.origin+'/'+path,{method:'POST',
    headers:{origin:app.origin,'Content-Type':'application/json'},body:JSON.stringify({id,...b})});
  const open=(mode,activity)=>post('open',{mode,dog:{style:'C',voice:'cedar',activity,gaze:false},sdp:'v=0\nm=audio foo\nm=application b'});
  const request=()=>post('activity',{recent:['A long time ago'],change:[]});
  for(const [mode,activity] of [['silent',true],['codex',false]]){
    await open(mode,activity);
    assert.equal((await request()).status,409);await post('stop');
  }
  await open('codex',true);
  assert.equal((await post('activity',{recent:[],change:[]})).status,400);
  assert.equal((await request()).status,200);assert.equal((await request()).status,409);
  await post('stop');
  await open('codex',true);
  const late=request();
  for(let i=0;i<60&&count!==2;i++)await new Promise(r=>setTimeout(r,5));
  assert.equal(count,2);await post('stop');assert.ok(signal.aborted);
  blocked.resolve([{text:'late'}]);assert.equal((await late).status,409);
});

test('One filtered topic can be corroborated after a sparse interval, never across sight loss or opt-out',async()=>{
  for(const action of ['continuous','lost','disabled','expired','intervening']){
    let now=10,calls=0;
    const s={sharing:true,sightAllowed:true,activity:true,recent:{previous:()=>[]},emit(){},
      curiosity:{searches:0,topics:[]},lookups:{active:new Map(),cancel(){},start(id,q){
        assert.equal(q,'Interstellar premise characters spoiler free');calls++;return 202;
      }}};
    let subject='Interstellar';
    const reader=new SceneNotes(s,async()=>JSON.stringify({
      public:true,clear:true,kind:'work',subject,seen:'a clear title',clue:'a second visible clue'
    }),()=>now);
    reader.allow(true);
    reader.count=4;
    async function read(){
      s.canSee=s.lastPose=Date.now();s.view={at:now,id:String(now)};
      assert.equal(reader.start(s.view.id,[]),202);
      await new Promise(resolve=>setImmediate(resolve));
    }
    await read();
    if(action==='lost'){reader.clear();reader.allow(true)}
    if(action==='disabled'){reader.allow(false);reader.allow(true)}
    if(action==='intervening'){subject='Arrival';now+=121000;await read();subject='Interstellar'}
    now+=action==='expired'?180000:121000;
    await read();
    assert.equal(calls,action==='continuous'?1:0);
    assert.equal(reader.history.length,1);
    reader.clear();
  }
});
test('Distinctive inflected terms find the relevant event and its neighbours among common words',()=>{
  const {book,advance}=fixture();
  for(let i=1;i<=80;i++)book.add(advance(121000),'view','change',i===21?
    'Svart spak nära en ventil':'Verkstad med bänk på plats '+i);
  const hits=book.select('recent','verkstad spaken');
  assert.ok(hits.some(e=>e.text.includes('ventil')));
  assert.ok(hits.some(e=>e.text.endsWith('plats 20')));
  assert.ok(hits.some(e=>e.text.endsWith('plats 22')));
});
