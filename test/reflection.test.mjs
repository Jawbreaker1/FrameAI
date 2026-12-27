import test from 'node:test';
import assert from 'node:assert/strict';
import {setImmediate as flush} from 'node:timers/promises';
import {Reflection,parseReflection} from '../core/reflection.mjs';
import {Conversation} from '../web/reflection.mjs';
import {Session} from '../web/session.mjs';
import {Director} from '../web/director.mjs';
import {Curiosity,parseIdea} from '../core/curiosity.mjs';
import {SceneAttention,focusLine} from '../core/focus.mjs';
import {compareViews} from '../adapters/identify.mjs';
import {serve} from '../server.mjs';

const dog={style:'C',voice:'cedar',reactions:true,reflect:true,explore:true,curiosity:true,autoLook:true,gaze:false,sight:true,locale:'sv'};
const thought={angle:'Det modiga hade ju varit att lämna alltihop.',follow:false};
function fixture(){
  let time=0;
  const now=()=>time,sent=[],requests=[];
  const s=new Session(()=>{},null,'natural',{...dog});
  s.ready=true;s.body={pose:1,sight:true};s.state=()=>'står';s.send=m=>sent.push(m);
  const c=s.conversation=new Conversation(s,(path,payload)=>{
    requests.push({path,payload});
    return new Promise(()=>{}); // The background service never finishes.
  },now);
  const settings={attention:{value:2},initiative:{value:2},peace:{}};
  const d=s.director=new Director({session:s,dog:s.dog,sight:true,ready:true},k=>settings[k],now);
  const talk=(id,transcript)=>{
    s.control({type:'input_audio_buffer.speech_started',item_id:id});
    s.control({type:'input_audio_buffer.speech_stopped',item_id:id});
    s.control({type:'conversation.item.input_audio_transcription.completed',item_id:id,transcript});
  };
  const speak=(id,transcript)=>{
    s.control({type:'response.created',response:{id}});
    s.control({type:'output_audio_buffer.started',response_id:id});
    s.control({type:'response.output_audio_transcript.done',response_id:id,transcript});
    s.control({type:'response.done',response:{id,status:'completed',output:[]}});
  };
  return {s,c,d,sent,requests,talk,speak,settings,at:n=>time=n};
}
test('An unavailable Astra does not seize the voice turn. Only completed audio enters the next request',()=>{
  const {s,c,d,sent,requests,talk,speak,at}=fixture();
  talk('u1','Det var väl ett bra slut?');
  assert.equal(requests[0].path,'reflect');assert.equal(requests[0].payload.locale,'sv');
  assert.equal(s.jobs.size,0);assert.equal(s.waiting,undefined);
  speak('r1','Jag tyckte hon gav upp!');
  c.receive({turn:1,locale:'sv',note:thought});
  c.tick(d,6000,2);assert.equal(sent.length,0);
  s.control({type:'output_audio_buffer.stopped',response_id:'r1'});
  c.tick(d,6000,2);
  assert.equal(sent[0].type,'conversation.item.create');
  assert.ok(sent[0].item.content[0].text.includes(thought.angle));
  at(8100);talk('u2','Tycker du?');
  assert.equal(requests[1].payload.recent[0].dog,'Jag tyckte hon gav upp!');
  speak('r2','Det här blev avbrutet.');
  s.control({type:'output_audio_buffer.cleared',response_id:'r2'});
  at(16200);talk('u3','Byt ämne.');
  assert.ok(!requests[2].payload.recent[1].dog);
  c.receive({turn:2,locale:'sv',note:{...thought,follow:true}});
  c.tick(d,8000,2);assert.ok(!sent.some(x=>x.type==='response.create'));
  assert.ok(sent.some(x=>x.type==='conversation.item.delete'));
});
test('A genuine new angle waits for a pause, yields to speech and respects the attention setting',()=>{
  for(const frequency of [0,2]){
    const {s,c,d,talk,speak,sent,at}=fixture();
    talk('q','Var hon modig?');speak('r','Hon fick ju vara kvar.');
    s.control({type:'output_audio_buffer.stopped',response_id:'r'});
    c.receive({turn:1,locale:'sv',note:{...thought,follow:true}});
    at(3000);c.tick(d,3000,frequency);
    assert.ok(!sent.some(x=>x.type==='response.create'));
    s.speaking=true;at(5500);c.tick(d,5500,frequency);
    assert.ok(!sent.some(x=>x.type==='response.create'));
    s.speaking=false;c.tick(d,5500,frequency);c.tick(d,6600,frequency);
    assert.equal(sent.filter(x=>x.type==='response.create').length,frequency?1:0);
    if(frequency)assert.equal(sent[0].response.tool_choice,'none');
    d.pause(true);assert.deepEqual(c.rows,[]);
  }
});
test('HTTP session only allows reflection in opted-in conversation and cancels pending work on close',async t=>{
  let got,signal;
  const app=await serve({device:'standalone',startDog:()=>({pose(){return true},stop(){}}),
    Voice:class{open(){}close(){}},reflect:(data,s)=>{got=data;signal=s;return new Promise(()=>{})}});
  t.after(()=>app.close());
  const id=crypto.randomUUID();
  const post=async(path,b={})=>(await fetch(app.origin+'/'+path,{method:'POST',headers:{origin:app.origin,
    'Content-Type':'application/json'},body:JSON.stringify({id,...b})})).status;
  const sample={locale:'sv',recent:[{human:'Vad tyckte du om det?'}],turn:1};
  for(const mode of ['silent','codex']){
    await post('open',{mode,dog,sdp:'v=0\nm=audio foo\nm=application b'});
    assert.equal(await post('reflect',sample),mode==='codex'?202:409);
    assert.equal(await post('reflect',sample),409);
    await post('stop');
  }
  assert.equal(got.language,'sv');assert.ok(signal.aborted);
});
test('Reflection is bounded, language locked and keeps profile data out of optional memories',async()=>{
  let t=0;
  const out=[],data=[];
  const worker=new Reflection({emit:m=>out.push(m),memory:{recall:()=>[['namn','Privat'],['intresse','Stora hundar']]}},
    async x=>{data.push(x);return JSON.stringify(thought)},()=>t);
  const recent=[{human:'Should she leave?'}];
  assert.equal(worker.start(1,recent,'en',true),202);await flush();
  assert.equal(out[0].locale,'en');assert.deepEqual(out[0].note,thought);
  assert.deepEqual(data[0].memories,[['intresse','Stora hundar']]);
  assert.equal(worker.start(2,recent,'en',false),409);t=8000;
  assert.equal(worker.start(2,recent,'en',false),202);await flush();assert.deepEqual(data[1].memories,[]);
  assert.equal(parseReflection(JSON.stringify({...thought,action:'walk'})),undefined);
  assert.equal(parseReflection('{'),undefined);
});
test('Following one subject across full frames is conservative about depth, camera motion and identity',()=>{
  const base={requestedNow:true,same:true,object:'striped box',clue:'two white stripes',complete:true,
    stable:true,anchor:'window frame',similarPose:true,before:[.2,.2,.8,.8],now:[.35,.35,.65,.65]};
  const check=(patch={},age=3100)=>compareViews(JSON.stringify({...base,...patch}),age);
  assert.equal(check().range,'looks farther away');
  assert.equal(check({before:base.now,now:base.before}).range,'looks closer');
  assert.equal(check({now:[.36,.2,.96,.8]}).horizontal,'right');
  for(const p of [{stable:false},{similarPose:false},{anchor:''},{now:[.36,.3,.64,.7]}]){
    assert.equal(check(p).change,'apparent');
    assert.equal(check(p).range,null);
  }
  assert.equal(check({now:base.before}).change,'no_clear_shift');
  assert.deepEqual(check({requestedNow:false}),{change:'not_seen'});
  for(const p of [{requestedNow:undefined},{same:false},{complete:false},{stable:false,now:base.before},{now:[0,-1,.3,.5]}])
    assert.deepEqual(check(p),{change:'uncertain'});
  assert.deepEqual(check({},6500),{change:'uncertain'});
  assert.deepEqual(compareViews('{',3100),{change:'uncertain'});
});
test('Floor direction is withdrawn with sight and never applied to a screen or stale seed',()=>{
  const {s,d,c,sent,talk,speak}=fixture();
  const status=()=>sent.at(-1).item.content[0].text;
  s.body.looking=1;s.body.floorOrder=1;s.bodyContext();assert.match(status(),/mellan din vän och dig/);
  s.body.floorOrder=2;s.bodyContext();assert.match(status(),/längre bort/);
  s.body.sight=false;s.bodyContext();assert.doesNotMatch(status(),/längre bort|mellan din vän/);
  s.body.sight=true;s.body.looking=2;s.bodyContext();assert.doesNotMatch(status(),/längre bort|mellan din vän/);
  talk('u','Varför är han så arg?');speak('r','Han blev ju ensam kvar.');
  s.control({type:'output_audio_buffer.stopped',response_id:'r'});
  c.receive({turn:1,locale:'sv',note:{...thought,follow:true}});
  c.tick(d,12000,2);assert.ok(status().includes(thought.angle));
  assert.ok(!sent.some(m=>m.type==='response.create'));
});
test('An idle dog can look at a distinct object, wait for the renderer and ask about it once',async()=>{
  const {s,d,sent,at}=fixture();
  const lines=[],events=[];
  const job='idea_'+crypto.randomUUID();
  const view={id:'frameai_view_1',jpeg:Buffer.of(1),at:100,token:21};
  const spot={range:'floor',x:.4,y:.5,bottom:.72};
  const input={act:'explore',unique:true,spot,object:'randig låda',clue:'två vita band',idea:'Vad gömmer du där?'};
  assert.ok(!parseIdea(JSON.stringify(input),{}));
  assert.ok(!parseIdea(JSON.stringify({...input,unique:false}),{explore:true}));
  assert.ok(!parseIdea(JSON.stringify({...input,spot:{...spot,range:'screen'}}),{explore:true}));
  const server={canSee:Date.now(),view,sharing:true,sightAllowed:true,roam:true,lookups:{active:new Map()},
    pet:{focus:(...a)=>!!lines.push(focusLine(...a))},emit:e=>events.push(e)};
  const focus=server.focus=new SceneAttention(server,null,true,()=>500);
  focus.setAuto(true);
  const c=new Curiosity(server,async(jpeg,data)=>{assert.ok(data.explore);return JSON.stringify(input)},()=>500);
  assert.equal(c.start(job,[],false,view.id),202);await flush();
  assert.deepEqual(lines,['F 21 5 0.4 0.5 0.72']);
  s.turn=3;s.thinking={job,turn:3,at:performance.now(),visual:true};s.jobs.add(job);
  s.receiveIdea(events[0]);
  s.body.looking=3;at(8000);await d.tick();assert.equal(sent.length,0);
  s.body.looking=4;at(9600);await d.tick();assert.equal(sent.length,0);
  at(10900);await d.tick();
  assert.equal(sent.length,1);assert.match(sent[0].response.instructions,/två vita band/);
  assert.equal(sent[0].response.tool_choice,'none');assert.equal(s.exploring,null);
  focus.manual();assert.equal(lines.at(-1),'F disengage');
  assert.equal(focus.explore(view,spot),false);
});
