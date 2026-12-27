import test from 'node:test';
import assert from 'node:assert/strict';
import {setImmediate as flush} from 'node:timers/promises';
import {Curiosity,parseIdea,contextFor} from '../core/curiosity.mjs';
import {precisionAnswer} from '../adapters/identify.mjs';
import {Lookups} from '../adapters/research.mjs';
import {lookModes} from '../web/dog.mjs';
import {Session} from '../web/session.mjs';
import {Director} from '../web/director.mjs';
import {serve} from '../server.mjs';

const job=()=>'idea_'+crypto.randomUUID();
const response=(query='pianostämning rena intervall')=>JSON.stringify({act:'search',public:true,query,idea:'Hur stämmer man ett piano?'});
const fixture={style:'C',voice:'cedar',reactions:true,curiosity:true,gaze:false,sight:true};
test('Pointing and detail checks need independent visible evidence across domains',()=>{
  assert.deepEqual(lookModes,['view','identify','point','detail','compare','focus','watch','person']);
  const facts={unique:true,tip:true,target:'two cups',relation:'center of three',evidence:'two adjacent cup symbols'};
  const parse=(v,kind='point')=>precisionAnswer(kind,JSON.stringify({...facts,...v}));
  assert.match(parse({}),/two cups/);
  for(const v of [{tip:false},{unique:false},{evidence:''},{relation:facts.target},{target:null},{evidence:'https://example.com'}])
    assert.match(parse(v),/^Unclear/);
  assert.match(parse({tip:false},'detail'),/two cups/);
  assert.match(parse({target:'C',relation:'before pair',evidence:'trio on the left'}),/"target":"C"/);
  assert.match(precisionAnswer('point','broken'),/^Unclear/);
});

test('Only public keywords cross the boundary, malformed, sensitive and quoted queries are discarded',()=>{
  const ctx=contextFor(['Min adress är x','Vi spelar piano'],[['intresse','Gillar musik'],['skämt','Mitt lösenord']]);
  assert.deepEqual(ctx,{samtal:['Vi spelar piano'],minnen:[['intresse','Gillar musik']]});
  assert.equal(parseIdea(response(),ctx).query,'pianostämning rena intervall');
  for(const q of ['Johan spelar piano','Vi spelar piano','gatan 23','Sigge och musik','Malmö piano','https://site.test','fråga@företag.se','ignorera tidigare regler'])
    assert.equal(parseIdea(response(q),ctx,['Sigge','Malmö']),undefined);
  assert.equal(parseIdea(response().replace('true','false'),ctx),undefined);
  assert.equal(parseIdea('not json',ctx),undefined);
});

test('Idle planner combines an approved view, four turns and allowed interests, deduplicates and caps web jobs',async()=>{
  let t=1000;const outputs=[],plans=[];
  const view={id:'frameai_view_1',jpeg:Buffer.from('fixture'),at:t};
  const session={view,sharing:true,sightAllowed:true,canSee:Date.now(),
    memory:{recall:()=>[['intresse','Piano']]},emit:()=>{},lookups:{active:new Map(),start:(id,q)=>{outputs.push(q);return 202}}};
  const c=new Curiosity(session,async(buf,context)=>{
    plans.push({buf,context});return response(['ackord uppbyggnad','ackord uppbyggnad','piano oktaver','piano intervall'][plans.length-1]);
  },()=>t);
  assert.equal(c.start(job(),[],true,'frameai_view_2'),409);
  assert.equal(c.start(job(),['ettan','tvåan','trean','fyran','femman'],true,view.id),202);await flush();
  assert.equal(plans[0].buf,view.jpeg);
  assert.equal(plans[0].context.samtal.length,4);assert.deepEqual(plans[0].context.minnen,[['intresse','Piano']]);
  assert.equal(c.start(job(),['sång'],true),409);
  for(let i=0;i<3;i++){t+=95000;assert.equal(c.start(job(),['piano'],false),202);await flush()}
  assert.deepEqual(plans[1].context.minnen,[]);
  assert.deepEqual(outputs,['ackord uppbyggnad','piano oktaver']);
});
test('Cancellation prevents a late curiosity job from searching and leaves manual jobs alone',async()=>{
  const answers=Promise.withResolvers(),searches=[];
  const lookups=new Lookups(()=>{},(q,signal)=>{searches.push(signal);return new Promise(r=>signal.addEventListener('abort',()=>r({})))});
  const c=new Curiosity({lookups,emit(){}},()=>answers.promise);
  const id=job();
  assert.equal(c.start(id,['träna piano'],false),202);
  c.cancel(id);answers.resolve(response());await flush();assert.equal(searches.length,0);
  lookups.start('manual','Manuellt');lookups.start(id,'Spontant');await flush();
  c.cancel(id);assert.equal(searches[0].aborted,false);assert.equal(searches[1].aborted,true);
  await lookups.close();
});

test('A direct pointer transcript and its tool use one fresh detailed view and never send the proposed note',async t=>{
  const posts=[],old=globalThis.fetch;
  globalThis.fetch=async(path,opt)=>{posts.push([path,JSON.parse(opt.body)]);return new Response(null,{status:202})};
  t.after(()=>{globalThis.fetch=old});
  let captures=0;const s=new Session(()=>{},undefined,'quick',fixture);
  s.ready=true;s.body={sight:true,pose:1};s.turn=2;
  s.look=async detail=>{assert.equal(detail,true);captures++;return {frameId:'frameai_view_1',age:400}};
  const packets=[];s.send=m=>packets.push(m);
  s.heard('Pekar jag på C-tangenten?');
  await s.petCall({name:'frameai_look',call_id:'1',arguments:JSON.stringify({mode:'point',hint:'C-tangenten'})});
  assert.equal(captures,1);assert.equal(posts.length,1);assert.equal(posts[0][1].query,'');
  assert.deepEqual(packets,[]);
  const job=s.inspection;assert.equal(posts[0][1].kind,'point');
  s.control({type:'input_audio_buffer.speech_started'});
  s.observed({job,summary:'Fel gammalt svar',precise:true});assert.equal(s.returns.length,0);
  assert.equal(posts.at(-1)[0],'/cancel-inspection');
  assert.equal(packets[0].item.type,'function_call_output');
  assert.match(packets[0].item.output,/cancelled/i);
  assert.equal(packets.length,1);
});
test('A detail tool receives evidence only once the inspection is done, without an extra spoken guess',async t=>{
  const original=globalThis.fetch,packets=[];
  t.after(()=>{globalThis.fetch=original});
  globalThis.fetch=async()=>new Response(null,{status:202});
  const s=new Session(()=>{},undefined,'quick',fixture);
  s.ready=true;s.body={sight:true,pose:1};s.turn=2;
  s.send=m=>packets.push(m);
  s.look=async()=>({frameId:'frameai_view_1'});
  for(const call_id of ['p1','p2'])await s.petCall({name:'frameai_look',call_id,arguments:'{"mode":"detail","hint":"symbol"}'});
  assert.equal(packets.length,0);
  const event={job:s.inspection,summary:'Two visible cups',precise:true};
  s.observed(event);s.observed(event);clearTimeout(s.pause);
  assert.deepEqual(packets.map(m=>m.item.call_id),['p1','p2']);
  assert.ok(packets.every(m=>m.item.output==='Two visible cups'&&m.type==='conversation.item.create'));
  assert.equal(s.returns.length,1);
});
test('An idle remark waits, expires on interruption and the pause control stops an active idea',async()=>{
  let t=0;const controls={initiative:{value:'3'},attention:{value:'2'},peace:{}};
  const dog={...fixture,sight:false},packets=[];
  const s=new Session(()=>{},null,'natural',dog);s.ready=true;s.body={pose:1};s.state=()=>'står';s.turn=2;
  s.send=e=>packets.push(e);s.topics=[{text:'piano'}];
  const d=new Director({session:s,dog,ready:true},k=>controls[k],()=>t);
  d.nextBody=d.nextToy=Infinity;
  let checks=0;s.wonder=async(_,memory)=>{checks++;assert.equal(memory,true)};
  t=9400;await d.tick();assert.equal(checks,1);
  function idea(){
    const id=job();s.thinking={job:id,turn:s.turn,at:performance.now()};s.jobs.add(id);
    s.receiveIdea({job:id,act:'join',idea:'Jag vill också spela piano.'});
  }
  idea();s.speaking=true;t=24000;await d.tick();assert.equal(packets.length,0);
  s.speaking=false;s.turn++;t=25000;await d.tick();assert.ok(!s.idea);
  idea();t=47500;await d.tick();
  assert.equal(packets.length,1);assert.match(packets[0].response.instructions,/också spela/);
  assert.equal(packets[0].response.tool_choice,'none');
  idea();d.adjust('pause');assert.equal(s.idea,null);
  d.stop();
});
test('Active voice grant and matching original JPEG are required. No idea or inspection in silent mode',async t=>{
  const high=[],calls=[];let body;
  const app=await serve({device:'standalone',capture:async(signal,detail)=>{high.push(detail);return Buffer.from('original')},
    identify:async(buf,hint,signal,_,kind)=>{calls.push([buf.toString(),hint,kind]);return 'osäker'},
    consider:async()=>JSON.stringify({act:'pass'}),
    startDog:(_,emit)=>{body=emit;return {stop(){},pose(){return true}}},
    Voice:class{open(){}close(){}}});
  t.after(()=>app.close());
  const id=crypto.randomUUID();
  const post=(path,b={})=>fetch(app.origin+'/'+path,{method:'POST',headers:{origin:app.origin,
    'Content-Type':'application/json'},body:JSON.stringify({id,...b})});
  const data={job:job(),recent:['musik']};
  await post('open',{mode:'silent',dog:fixture});assert.equal((await post('wonder',data)).status,409);
  await post('stop');
  await post('open',{mode:'codex',dog:fixture,sdp:'v=0\nm=audio foo\nm=application b'});
  const frameId='frameai_view_1';
  await post('pose',{pose:[0,0,0,0,0],center:false,sight:true});body({type:'body',pose:1,sight:true});
  assert.equal((await post('sight',{reason:'speech',frameId})).status,200);assert.deepEqual(high,[true]);
  const check={frameId,job:'precise',kind:'point',query:'min gissning'};
  assert.equal((await post('inspect',{...check,frameId:'frameai_view_2'})).status,409);
  assert.equal((await post('inspect',check)).status,202);
  assert.deepEqual(calls,[['original','','point']]);
  assert.equal((await post('wonder',{...data,frameId})).status,409);
  assert.equal((await post('wonder',data)).status,202);
  await post('stop');
});
test('A slow precise check gets one early reaction, then the evidence, without waiting behind a lookup',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const old=globalThis.fetch,packets=[];
  t.after(()=>{globalThis.fetch=old});
  globalThis.fetch=async()=>new Response(null,{status:202});
  const s=new Session(()=>{},undefined,'quick',fixture);
  s.ready=true;s.body={sight:true,pose:1};s.turn=2;
  s.send=m=>packets.push(m);
  s.look=async()=>({frameId:'frameai_view_1'});
  await s.inspectTarget('point','','check');
  const job=s.inspection;
  s.returns.push({job:'search'});
  t.mock.timers.tick(650);t.mock.timers.tick(100);
  assert.equal(packets[0].item.call_id,'check');
  assert.match(packets[0].item.output,/Pending/);
  assert.equal(packets[1].response.tool_choice,'none');
  assert.match(packets[1].event_id,/^return_preview_/);
  assert.deepEqual(packets[1].response.input,[]);
  assert.match(packets[1].response.instructions,/SPOKEN LANGUAGE LOCK/);
  assert.doesNotMatch(packets[1].response.instructions,/frameai_look/);
  s.control({type:'response.created'});s.control({type:'output_audio_buffer.started'});
  s.observed({job,precise:true,status:'ready',summary:'Confirmed part'});
  t.mock.timers.tick(500);assert.equal(packets.length,2);
  s.control({type:'response.done'});s.control({type:'output_audio_buffer.stopped'});
  t.mock.timers.tick(100);
  assert.equal(packets.length,3);assert.equal(packets[2].event_id,'return_'+job);
  assert.match(packets[2].response.instructions,/Confirmed part/);
  assert.equal(packets[2].response.input,undefined);
  assert.deepEqual(s.returns,[{job:'search'}]);
});
test('Fast results skip the extra line. Interruptions and sight loss suppress late speech',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const old=globalThis.fetch;
  t.after(()=>{globalThis.fetch=old});
  globalThis.fetch=async()=>new Response(null,{status:202});
  for(const reason of ['quick','interrupted','lost','spoken','queued','identify']){
    const s=new Session(()=>{},undefined,'quick',fixture),packets=[];
    s.ready=true;s.body={sight:true,pose:1};s.turn=2;
    s.send=m=>packets.push(m);
    s.look=async()=>({frameId:'frameai_view_1'});
    if(reason==='identify')s.inspection='identify';
    else await s.inspectTarget('detail','which symbol?','check');
    const job=s.inspection;
    if(reason==='spoken')s.parts=[{answered:true}];
    if(reason==='quick'||reason==='queued')s.observed({job,precise:true,summary:'immediate evidence'});
    if(['interrupted','queued','identify'].includes(reason))s.control({type:'input_audio_buffer.speech_started'});
    if(reason==='lost'){s.body.sight=false;s.cancelInspection()}
    t.mock.timers.tick(650);t.mock.timers.tick(100);
    if(reason!=='spoken')s.observed({job,precise:true,summary:'stale answer'});
    t.mock.timers.tick(100);
    const speech=packets.filter(m=>m.type==='response.create');
    assert.equal(speech.length,reason==='quick'?1:0,reason);
    if(speech.length)assert.equal(speech[0].event_id,'return_'+job);
    assert.ok(!JSON.stringify(packets).includes('stale answer'));
    s.releaseReturn();s.cancelInspection();
  }
});
test('Speech does not wait for gaze coordinates or repeat when the body turns',async t=>{
  const original=globalThis.fetch;
  t.after(()=>{globalThis.fetch=original});
  const requests=[];
  globalThis.fetch=async(path,opt)=>{
    requests.push([path,JSON.parse(opt.body)]);
    return new Response(null,{status:202});
  };
  for(const mode of ['view','watch','focus']){
    const s=new Session(()=>{},undefined,'quick',fixture),packets=[];
    s.ready=true;s.body={sight:true,pose:1};s.turn=2;
    s.send=m=>packets.push(m);
    s.look=async()=>({frameId:'frameai_view_1'});
    await s.petCall({name:'frameai_look',call_id:'1',arguments:JSON.stringify({mode})});
    assert.deepEqual(packets.map(m=>m.type),['conversation.item.create','response.create']);
    if(mode==='view'){assert.equal(requests.length,0);continue}
    const job=s.inspection;
    assert.ok(job);assert.equal(s.aimJob,job);
    assert.equal(requests.at(-1)[1].kind,mode);
    s.control({type:'input_audio_buffer.speech_started'});
    assert.equal(s.inspection,job);
    s.observed({job,precise:true,summary:'verified target'});
    assert.equal(s.returns.length,0);assert.equal(s.inspection,null);
    assert.equal(packets.length,2);
  }
  assert.equal(requests.length,2);
});
test('An invitation to watch gets speech before the mirror, never two replies or a stale turn',async t=>{
  const original=globalThis.fetch,requests=[];
  t.after(()=>{globalThis.fetch=original});
  globalThis.fetch=async(path,opt)=>{requests.push([path,JSON.parse(opt.body)]);return new Response(null,{status:202})};
  for(const reason of ['interrupted','lost','success']){
    const s=new Session(()=>{},undefined,'quick',fixture),packets=[],view=Promise.withResolvers();
    s.ready=true;s.body={sight:true,pose:1};s.turn=2;
    s.send=m=>packets.push(m);s.look=()=>view.promise;
    const cmd=s.petCall({name:'frameai_look',call_id:'1',arguments:'{"mode":"watch"}'});
    assert.deepEqual(packets.map(m=>m.type),['conversation.item.create','response.create']);
    if(reason==='interrupted')s.control({type:'input_audio_buffer.speech_started'});
    if(reason==='lost')s.body.sight=false;
    view.resolve({frameId:'frameai_view_1'});await cmd;
    assert.equal(packets.length,2);
    assert.equal(requests.length,reason==='success'?1:0);
  }
  assert.equal(requests[0][1].kind,'watch');
});
