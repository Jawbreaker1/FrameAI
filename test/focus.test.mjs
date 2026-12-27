import test from 'node:test';
import assert from 'node:assert/strict';
import {setImmediate as flush} from 'node:timers/promises';
import {EventEmitter} from 'node:events';
import {identify,readScene,consider,landmark} from '../adapters/identify.mjs';
import {reflect} from '../core/reflection.mjs';
import {summarize} from '../core/visit.mjs';
import {distillActivity} from '../core/activity.mjs';
import {privateTurn} from '../adapters/private-turn.mjs';
import {serve} from '../server.mjs';
import {SceneAttention,focusLine,location} from '../core/focus.mjs';
import {changedView,colourPatch} from '../web/social.mjs';
import {Session} from '../web/session.mjs';
import {parseWalkRejection} from '../frame/dog.mjs';
import {Director} from '../web/director.mjs';
const box={x:.25,y:.6,bottom:.8,range:'floor'};
const screen={x:.7,y:.28,range:'screen'};

test('Only bounded image-space observations can cross the pose pipe',()=>{
  assert.equal(focusLine('aim',3,box),'F 3 1 0.25 0.6 0.8');
  assert.equal(focusLine('aim',7,screen),'F 7 4 0.7 0.28 0.28');
  assert.equal(focusLine('begin',3),'F 3 0');
  assert.equal(focusLine('end',3),'F 3 -1');
  for(const item of [{x:-1},{x:NaN},{y:Infinity},{range:'lamp'},{bottom:.4},{bottom:1.2},{x:'0.3'}])
    assert.equal(location({...box,...item}),undefined);
  assert.equal(focusLine('aim',-1,box),undefined);
  assert.equal(focusLine('clear'),'F clear');
});
test('Local colour evidence is positional, independent of subject and limited to wide connected regions',()=>{
  const grid=new Uint8ClampedArray(16*9*4);
  const rect=(left,top,w,h,rgb)=>{
    for(let y=top;y<top+h;y++)for(let x=left;x<left+w;x++)grid.set([...rgb,255],4*(y*16+x));
  };
  rect(0,0,16,9,[128,128,128]);
  assert.equal(colourPatch(grid),undefined);
  for(const [color,hue] of [[[22,205,64],'green'],[[181,25,33],'red'],[[45,42,208],'blue'],[[208,210,47],'yellow']]){
    rect(2,1,6,6,color);
    assert.deepEqual(colourPatch(grid),{hue,area:25,x:31,y:44});
  }
  rect(0,0,16,9,[240,216,197]); // warm tint, no reliable coloured object
  rect(0,0,1,9,[255,0,0]);rect(15,0,1,9,[255,0,0]);
  assert.equal(colourPatch(grid),undefined); // opposite edges are not neighbours
  assert.equal(colourPatch(new Uint8Array(20)),undefined);
});
test('Static views, tiny noise and one changing pixel do not keep asking for screen checks',()=>{
  const a=new Uint8Array(144),b=a.slice();b.fill(5);b[0]=255;
  assert.ok(changedView(undefined,a));assert.ok(!changedView(a,b));
  b.fill(160,20,30);assert.ok(changedView(a,b));
});
test('Autonomous gaze is interruptible, screen-only, session-bound and capped',async()=>{
  let t=0,arrive,requests=0;
  const calls=[];
  const s={sharing:true,sightAllowed:true,canSee:Date.now(),pet:{focus:(...a)=>calls.push(a)}};
  const action=new SceneAttention(s,async(j,q,signal,_,mode,aim)=>{
    requests++;assert.equal(mode,'notice');assert.equal(q,'');
    await new Promise(resolve=>{arrive=spot=>{aim(spot);resolve()}});
  },true,()=>t);
  const notice=()=>{
    t+=20000;s.view={id:'frame1',at:t,background:true,token:action.end(action.begin()),jpeg:Buffer.of(1)};
    return action.notice('frame1');
  };
  assert.ok(!notice());action.setAuto(true);assert.ok(notice());await flush();
  action.manual();arrive(screen);await flush();
  for(let i=0;i<4;i++){assert.ok(notice());await flush();arrive(box);await flush()}
  assert.equal(calls.filter(a=>a[0]==='aim').length,0);
  assert.ok(notice());await flush();arrive(screen);await flush();
  assert.equal(calls.filter(a=>a[0]==='aim').length,1);
  t+=90000;assert.ok(!notice());assert.equal(requests,6);
  s.sharing=false;assert.ok(!action.apply(s.view,box));
});
test('A request binds an observation to its original frame and keeps all coordinates off the voice channel',async t=>{
  let send,complete;
  const cmd=[];
  const app=await serve({device:'standalone',capture:async()=>Buffer.from('fixture'),
    identify:async(buf,hint,signal,_,mode,aim)=>{
      assert.equal(mode,'focus');assert.equal(hint,'the box');assert.equal(buf.toString(),'fixture');
      return new Promise(resolve=>{complete=()=>{aim(box);resolve('Box.')}});
    },
    startDog:(_,emit)=>{send=emit;return {stop(){},pose:()=>true,focus:(...args)=>cmd.push(args)}},
    Voice:class{open(){}close(){}}});
  t.after(()=>app.close());
  const id=crypto.randomUUID();
  const post=(path,b={})=>fetch(app.origin+'/'+path,{method:'POST',headers:{origin:app.origin,
    'Content-Type':'application/json'},body:JSON.stringify({id,...b})});
  const dog={sight:true,autoLook:true,voice:'ash',gaze:false,style:'B'};
  const r=await post('open',{mode:'codex',dog,sdp:'v=0\nm=audio a\nm=application b'});
  const pose={pose:[0,0,0,0,0],center:false,sight:true};
  await post('pose',pose);send({type:'body',pose:1,sight:true});
  const frameId='frameai_view_1';
  await post('sight',{frameId,reason:'question'});
  assert.equal((await post('inspect',{frameId,job:'job',kind:'focus',query:'the box'})).status,202);
  complete();await flush();
  assert.deepEqual(cmd,[['begin',1],['end',1],['aim',1,box]]);
  await post('refocus');assert.deepEqual(cmd.at(-1),['clear']);
  await post('pose',{...pose,sight:false});assert.deepEqual(cmd.at(-1),['reset']);
  assert.equal((await post('notice',{frameId})).status,409);
  await post('stop');const data=await r.text();
  assert.match(data,/Box\./);assert.doesNotMatch(data,/0\.25|bottom|floor/);
});
test('Looking at the screen blocks idle locomotion, and a request to look back clears the target',async t=>{
  const posts=[],original=globalThis.fetch;
  globalThis.fetch=async(path,opt)=>{posts.push([path,JSON.parse(opt.body)]);return new Response(null,{status:204})};
  t.after(()=>{globalThis.fetch=original});
  const dog={style:'B',sight:true};
  const s=new Session(()=>{},undefined,'quick',dog);
  s.ready=true;s.body={pose:1,sight:true,looking:2};s.turn=2;s.send=()=>{};
  let now=0,moves=0;
  s.move=()=>moves++;
  const d=new Director({ready:true,session:s,dog},k=>({value:k==='initiative'?3:0}),()=>now,()=>0);
  now=42000;await d.tick();assert.equal(moves,0);
  await s.petCall({name:'frameai_look',call_id:'1',arguments:'{"mode":"person"}'});
  assert.equal(posts[0][0],'/refocus');
});

function reader(){
  class Reader extends EventEmitter{
    send(){}async close(){}
    async request(method,p){
      if(method==='initialize')return {};
      if(method==='account/read')return {account:{type:'chatgpt'}};
      if(method==='thread/start'){
        assert.equal(p.config.web_search,'disabled');assert.equal(p.ephemeral,true);
        this.model=p.model;
        return {model:this.override??p.model,modelProvider:'openai',thread:{id:'t'},sandbox:{type:'readOnly',networkAccess:false}};
      }
      this.turns=(this.turns||0)+1;
      this.effort=p.effort;
      this.emit('notification','item/completed',{threadId:'t',item:{type:'agentMessage',text:JSON.stringify(this.answer)}});
      this.emit('notification','turn/completed',{threadId:'t',turn:{status:'completed'}});
      return {turn:{id:'turn'}};
    }
  }
  return new Reader();
}
test('Only fast visual targeting uses Sol, including speaker-directed and background gaze',async()=>{
  const pic=Buffer.from('ffd8ffd9','hex'),signal=AbortSignal.timeout(3000);
  for(const mode of ['focus','approach','watch','notice','detail','point','compare','identify']){
    const rpc=reader();rpc.answer={};
    await identify(pic,'lamp',signal,()=>rpc,mode,()=>{},{jpeg:pic,age:900});
    const fast=['focus','approach','watch','notice'].includes(mode);
    assert.equal(rpc.model,fast?'gpt-6.2-sol':'gpt-6.3-astra',mode);
    assert.equal(rpc.effort,['detail','point','compare'].includes(mode)?'medium':'low',mode);
  }
  const rpc=reader();rpc.answer={};
  await landmark(pic,signal,()=>rpc);
  assert.equal(rpc.model,'gpt-6.2-sol');
});
test('Astra handles reflection, initiative, scene reading, activity and the next visit',async()=>{
  const signal=AbortSignal.timeout(3000),pic=Buffer.from('ffd8ffd9','hex');
  for(const [name,call] of [
    ['reflect',make=>reflect({style:'D'},signal,make)],
    ['consider',make=>consider(pic,{explore:true},signal,make)],
    ['read',make=>readScene(pic,null,signal,make)],
    ['visit',make=>summarize(['I enjoy playing guitar.'],signal,(p,s)=>privateTurn(p,s,make))],
    ['activity',make=>distillActivity(['We picked the blue one.'],[],signal,(p,s)=>privateTurn(p,s,make))]
  ]){
    const rpc=reader();rpc.answer={};
    await call(()=>rpc);
    assert.equal(rpc.model,'gpt-6.3-astra',name);
    assert.equal(rpc.effort,name==='reflect'?'medium':'low',name);
  }
});
test('Unexpected Codex model never receives the actual background input',async()=>{
  const rpc=reader();rpc.override='gpt-6.2-sol';
  await assert.rejects(reflect({style:'D'},AbortSignal.timeout(2000),()=>rpc),/UNEXPECTED_MODEL/);
  assert.ok(!rpc.turns);
});
test('Directed walking needs fresh, unambiguous floor contact even when curiosity is disabled',async()=>{
  const rpc=reader(),pic=Buffer.from('ffd8ffd9','hex'),targets=[];
  const request=async data=>{
    rpc.answer=data;
    await identify(pic,'crate',AbortSignal.timeout(2000),()=>rpc,'approach',p=>targets.push(p));
  };
  const valid={unique:true,onFloor:true,spot:box};
  for(const patch of [{unique:false},{onFloor:false},{spot:screen},{spot:{...box,range:'near'}},{}])
    await request({...valid,...patch});
  assert.deepEqual(targets,[box]);
  const commands=[];
  const s={sharing:true,sightAllowed:true,canSee:Date.now(),roam:false,pet:{focus:(...a)=>!!commands.push(focusLine(...a))}};
  const focus=new SceneAttention(s,null,false,()=>10000),view={token:8,at:4000};
  for(const invalid of [screen,{...box,bottom:1},{...box,bottom:.6},{...box,x:-1},{...box,range:'near'}])
    assert.equal(focus.approach(view,invalid),undefined);
  assert.equal(focus.approach({...view,at:100},box),undefined);
  assert.equal(focus.approach(view,box),8);
  assert.deepEqual(commands,['F 8 8 0.25 0.6 0.8']);
  s.sharing=false;
  assert.equal(focus.approach(view,box),undefined);
});

function walkSession(t){
  t.mock.timers.enable({apis:['setTimeout']});
  const requests=[],packets=[],views=[];
  t.mock.method(globalThis,'fetch',async(path,opt)=>{
    if(path==='/inspect')requests.push(JSON.parse(opt.body));
    return new Response(null,{status:202});
  });
  const s=new Session(()=>{},undefined,'quick',{style:'C',sight:true});
  s.body={pose:1,sight:true};s.turn=1;s.ready=true;
  s.send=m=>packets.push(m);
  s.look=async(detail,fresh)=>{views.push(fresh);return {frameId:'frameai_view_'+views.length}};
  const act=(name,args)=>s.petCall({name,call_id:crypto.randomUUID(),arguments:JSON.stringify(args)});
  t.after(()=>{s.releaseReturn();s.cancelInspection()});
  return {s,requests,packets,views,act};
}

test('Look then go to it uses a fresh target and never treats a gaze, old token or pipe write as a walk',async t=>{
  const {s,requests,packets,views,act}=walkSession(t);
  await act('frameai_look',{mode:'focus',hint:'la caisse'});
  s.observed({job:s.inspection,precise:true});
  s.turn++;
  await act('frameai_move',{action:'approach'});
  assert.deepEqual(requests.map(r=>[r.kind,r.query]),[['focus','la caisse'],['approach','la caisse']]);
  assert.deepEqual(views,[undefined,true]);
  const job=s.inspection;
  s.observed({job,precise:true,goal:8});
  const body=(goal,progress,pose)=>s.onBody({sight:true,pose,goal,progress});
  body(7,2,2);body(8,1,6);
  assert.ok(!s.precise.finished);
  body(8,2,2);t.mock.timers.tick(100);
  assert.equal(s.precise.finished,true);
  assert.equal(packets.at(-1).event_id,'return_'+job);
  assert.match(packets.at(-1).response.instructions,/börjat gå mot saken/);
  body(8,3,1);
  assert.match(packets.at(-1).item.content[0].text,/står nära det uppskattade golvmålet/);
});

test('Failed walk after an early reaction is reported once, never as object motion',async t=>{
  const {s,packets,act}=walkSession(t);
  await act('frameai_move',{action:'approach',target:'lådan'});
  t.mock.timers.tick(550);t.mock.timers.tick(100);
  assert.match(packets.at(-1).response.instructions,/avsikt/);
  s.releaseReturn();
  s.observed({job:s.inspection,precise:true,goal:4});
  t.mock.timers.tick(1600);t.mock.timers.tick(100);
  const responses=packets.filter(m=>m.type==='response.create');
  assert.equal(responses.length,2);
  assert.match(responses[1].response.instructions,/kunde inte gå fram/);
  assert.doesNotMatch(responses[1].response.instructions,/märkte ingen tydlig skillnad/);
});

test('Expired pronoun, disabled sight, blocked hands and a replacement posture never start a walk',async t=>{
  const {s,requests,act}=walkSession(t);
  s.lastObject={hint:'old',until:performance.now()-1};
  await act('frameai_move',{action:'approach'});
  for(const patch of [{sight:false},{touch:true},{toy:2},{pose:7}]){
    s.body={sight:true,pose:1,...patch};
    await act('frameai_move',{action:'approach',target:'box'});
  }
  assert.equal(requests.length,0);
  s.body={sight:true,pose:1};
  await act('frameai_move',{action:'approach',target:'box'});
  const job=s.inspection;
  s.control({type:'input_audio_buffer.speech_started',item_id:'stop'});
  void s.move(1,'tool');
  s.observed({job,precise:true,goal:9});
  assert.equal(s.precise,null);assert.deepEqual(s.returns,[]);
});

test('One request can combine walking and aiming without two inspections or replies in either order',async t=>{
  const {s,act,requests,packets}=walkSession(t);
  const look=()=>act('frameai_look',{mode:'focus',hint:'la lampe'});
  const walk=()=>act('frameai_move',{action:'approach',target:'la lampe'});
  for(const first of [look,walk]){
    s.turn++;
    await Promise.all([first(),first===walk?look():walk()]);
    assert.equal(s.precise.kind,'approach');
    assert.equal(s.inspection,s.precise.job);
    s.observed({job:s.inspection,goal:s.turn});
    s.onBody({pose:2,sight:true,goal:s.turn,progress:2});
    t.mock.timers.tick(150);s.releaseReturn();
  }
  assert.deepEqual(requests.map(r=>r.kind),['approach','approach']);
  assert.equal(packets.filter(m=>m.item?.type==='function_call_output').length,4);
  assert.equal(packets.filter(m=>m.type==='response.create').length,2);
});
test('An unrelated speech onset during localisation silences old answers without cancelling the walk',async t=>{
  const {s,packets,act}=walkSession(t);
  const calls=[];
  s.trace={control(){},report(){},add:(event,e)=>{if(event==='walk')calls.push(e.action)}};
  await act('frameai_move',{action:'approach',target:'le violoncelle'});
  const job=s.inspection;
  t.mock.timers.tick(650);s.releaseReturn();
  const before=packets.filter(m=>m.type==='response.create').length;
  s.control({type:'input_audio_buffer.speech_started',item_id:'other'});
  assert.equal(s.inspection,job);
  s.observed({job,precise:true,goal:91});
  for(const [pose,progress] of [[6,1],[2,2],[2,2],[1,3],[1,3]])s.onBody({sight:true,pose,goal:91,progress});
  s.control({type:'input_audio_buffer.speech_stopped'});
  t.mock.timers.tick(2000);
  assert.equal(s.precise,null);
  assert.deepEqual(calls,['sent','preparing','walking','arrived']);
  assert.equal(packets.filter(m=>m.type==='response.create').length,before);
});
test('Walking retries one unstable capture with a new stamp and ignores stale rejections',async t=>{
  const {s,requests,packets,act}=walkSession(t);
  await act('frameai_move',{action:'approach',target:'lamp'});
  const old=s.inspection;
  s.walkRejected(parseWalkRejection('DOG_WALK 7 unstable'));
  s.observed({job:old,goal:7});
  await s.precise.ready;
  assert.notEqual(s.inspection,old);
  assert.deepEqual(requests.map(r=>r.frameId),['frameai_view_1','frameai_view_2']);
  s.observed({job:s.inspection,goal:8});
  s.walkRejected({goal:7,reason:'range'});
  assert.ok(!s.precise.finished);
  s.walkRejected(parseWalkRejection('DOG_WALK 8 unstable'));
  t.mock.timers.tick(200);
  assert.equal(requests.length,2);
  assert.match(packets.at(-1).response.instructions,/nederkanten/);
  assert.equal(parseWalkRejection('DOG_WALK 8 arbitrary'),undefined);
  assert.equal(parseWalkRejection('DOG_WALK 0 range'),undefined);
});
test('Loss of sight still cancels a walk after the user continues speaking',async t=>{
  const {s,packets,act}=walkSession(t);
  await act('frameai_move',{action:'approach',target:'la lampe'});
  const job=s.inspection;
  s.control({type:'input_audio_buffer.speech_started',item_id:'unrelated'});
  s.viewLost=()=>s.cancelInspection();
  s.onBody({pose:7,sight:false});
  s.observed({job,goal:13});
  t.mock.timers.tick(2500);
  assert.equal(s.precise,null);
  assert.equal(s.inspection,null);
  assert.ok(!packets.some(m=>m.type==='response.create'));
});
test('A missing floor point cannot be reported as a measured distance',async t=>{
  const {s,packets,act}=walkSession(t);
  await act('frameai_move',{action:'approach',target:'stället'});
  s.observed({job:s.inspection,reason:'no_floor',precise:true});
  t.mock.timers.tick(150);
  assert.match(packets.at(-1).response.instructions,/nederkanten/);
  assert.doesNotMatch(packets.at(-1).response.instructions,/utom räckhåll/);
});
test('Only a matching physical range rejection gives an out-of-range answer',async t=>{
  const {s,packets,act}=walkSession(t);
  await act('frameai_move',{action:'approach',target:'lamp'});
  s.observed({job:s.inspection,goal:17});
  s.walkRejected(parseWalkRejection('DOG_WALK 17 range'));
  t.mock.timers.tick(150);
  assert.match(packets.at(-1).response.instructions,/utom räckhåll/);
});
test('An explicit watch needs an unambiguous physical display and always requests the screen turn',async()=>{
  const rpc=reader(),pic=Buffer.from('ffd8ffd9','hex'),targets=[];
  const request=async data=>{
    rpc.answer=data;
    return identify(pic,'titta på tv',AbortSignal.timeout(2000),()=>rpc,'watch',p=>targets.push(p));
  };
  const display={unique:true,display:'television',x:.7,y:.28,target:'TV on a stand'};
  for(const invalid of [{unique:true,target:'object',spot:{range:'near',x:.5,y:.5}},
    {...display,unique:false},{...display,display:'overlay'},{...display,x:1.02},{...display,y:'0.3'}]){
    assert.match(await request(invalid),/Unclear/);
  }
  assert.equal(targets.length,0);
  const result=await request({...display,spot:{range:'near',x:.5,y:.5}});
  assert.match(result,/TV on a stand/);assert.doesNotMatch(result,/0\.28|0\.7|near/);
  assert.deepEqual(targets,[screen]);
  assert.equal(focusLine('aim',50,targets[0]),'F 50 4 0.7 0.28 0.28');
});
test('Only a television showing visible content can request an autonomous glance',async()=>{
  const rpc=reader(),pic=Buffer.from('ffd8ffd9','hex'),targets=[];
  for(const [display,image] of [['other','content'],['television','uncertain'],['television','blank'],['ambiguous','content'],['television','content']]){
    rpc.answer={display,image,x:.7,y:.28};
    await identify(pic,'',AbortSignal.timeout(2000),()=>rpc,'notice',p=>targets.push(p));
  }
  assert.deepEqual(targets,[screen]);
});
test('General recognition keeps groups even without a unique gaze anchor',async()=>{
  const rpc=reader(),pic=Buffer.from('ffd8ffd9','hex'),targets=[];
  const request=async(data,mode='identify')=>{
    rpc.answer=data;
    return identify(pic,'what is here?',AbortSignal.timeout(2000),()=>rpc,mode,p=>targets.push(p));
  };
  const group={unique:false,summary:'Two parcels and scissors',spot:screen};
  assert.match(await request(group),/Two parcels and scissors/);
  assert.match(await request(group,'focus'),/^Unclear/);
  assert.equal(await request({...group,summary:''}),undefined);
  assert.equal(await request({...group,summary:'https://example.com/'}),undefined);
  assert.match(await request({...group,context:'keyboard',target:'F',tip:false},'point'),/^Unclear.*keyboard/);
  assert.equal(targets.length,0);
  assert.match(await request({unique:true,summary:'TV on a low stand',spot:screen}),/TV on a low stand/);
  assert.deepEqual(targets,[screen]);
});
