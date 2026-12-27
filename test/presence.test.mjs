import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {serve} from '../server.mjs';
import {companionMemory} from '../core/memory.mjs';
import {Presence} from '../core/presence.mjs';
import {Session} from '../web/session.mjs';
import {Director} from '../web/director.mjs';
import {here,character} from '../web/dog.mjs';
import {profileDecision} from '../adapters/profile.mjs';
import {observation} from '../adapters/research.mjs';

const dog={style:'C',voice:'cedar',gaze:false,memory:true,reactions:true,weather:true};
function storage(t){
  const base=mkdtempSync(join(tmpdir(),'frameai-profile-'));
  t.after(()=>rmSync(base,{recursive:true,force:true}));
  return ()=>companionMemory(base);
}
test('Profile changes require typed values grounded in the actual user utterance',()=>{
  for(const [text,op,value] of [['Jag döper dig till Sigge!','name','Sigge'],['Call you Lucky','name','Lucky'],['Estoy en México','visit','México'],['Vi är i Östra Göinge. Kom ihåg nätet.','bind','Östra Göinge']])
    assert.deepEqual(profileDecision(text,JSON.stringify({op,value})),{op,value});
  for(const raw of ['{}','invalid','{"op":"name","value":"Rex"}','{"op":"unknown"}','{"op":"name","value":"<Lo>"}'])
    assert.equal(profileDecision('My dog is called Lo.',raw),undefined);
});

test('Persistent name independent of 24 notes, per-wifi location, session override, forget and pause',async t=>{
  const open=storage(t);
  let wifi='fixture-private-1';
  const events=[];
  const profile=()=>new Presence(open(),async()=>wifi,e=>events.push(e));
  let p=profile();
  await p.sync({op:'name',value:'Lo'});
  for(let i=0;i<30;i++)open().act({op:'add',kind:'intresse',text:'Färg '+i});
  assert.equal(open().recall().length,24);
  await p.sync({op:'bind',value:'Borås'});
  p=profile();await p.sync();
  assert.equal(p.name,'Lo');assert.equal(p.place,'Borås');assert.equal(p.linked,true);
  wifi='fixture-private-2';await p.sync();assert.equal(p.place,'');
  await p.sync({op:'visit',value:'Umeå'});assert.equal(p.place,'Umeå');
  p=profile();await p.sync();assert.equal(p.place,'');
  wifi='fixture-private-1';await p.sync();assert.equal(p.place,'Borås');
  await p.sync({op:'forgetPlace'});assert.equal(p.place,'');
  assert.equal(open().act().places.length,0);
  assert.ok(!JSON.stringify(events).includes('fixture-private'));
  await p.sync({op:'name',value:'Ludde'});assert.equal(open().act().name,'Ludde');
  open().act({op:'enabled',enabled:false});
  p=profile();await p.sync();assert.equal(p.name,'Bosse');
  await p.sync({op:'name',value:'Ture'});assert.equal(p.name,'Ture');
  assert.equal(open().act().name,'Ludde');assert.equal(events.at(-1).saved,false);
  open().act({op:'enabled',enabled:true});
  await p.sync({op:'bind',value:'Lund'});
  open().act({op:'clear'});assert.deepEqual(open().inspect(wifi),{name:undefined,place:undefined});
});

test('Split voice command only binds the just-mentioned place on the same connection',async t=>{
  const memory=storage(t)();
  let network='wifi-one';
  const p=new Presence(memory,async()=>network,()=>{});
  assert.equal(await p.sync({op:'bindLast'}),false);
  await p.sync({op:'visit',value:'Malmö'});
  network='wifi-two';
  assert.equal(await p.sync({op:'bindLast'}),false);
  await p.sync({op:'visit',value:'Malmö'});p.visitAt-=61000;
  assert.equal(await p.sync({op:'bindLast'}),false);
  assert.equal(memory.act().places.length,0);
  await p.sync({op:'visit',value:'Malmö'});
  assert.equal(await p.sync({op:'bindLast'}),true);
  assert.equal(memory.inspect(network).place,'Malmö');assert.equal(p.linked,true);
});

test('Unconnected wifi never creates a remembered location. Closed work cannot store a late result',async t=>{
  const memory=storage(t)(),pending=Promise.withResolvers();
  let probe=async()=>'';
  const p=new Presence(memory,()=>probe(),()=>{});
  await p.sync({op:'bind',value:'Skara'});
  assert.equal(p.linked,false);assert.equal(p.place,'Skara');
  assert.equal(memory.act().places.length,0);
  probe=()=>pending.promise;
  const late=p.sync({op:'bind',value:'Kiruna'});
  await Promise.resolve();p.closed=true;pending.resolve('other');await late;
  assert.equal(memory.act().places.length,0);
});

test('Local midnight changes the day. Current context follows the dog across conversation prompts',()=>{
  assert.match(here({},new Date(2026,1,1,23,59)),/23:59.*natt/);
  assert.match(here({},new Date(2026,1,2,0,1)),/2 februari.*00:01/);
  assert.match(here({},new Date(2026,1,2,8,1)),/morgon/);
  assert.match(here({}),/Ort okänd/);
  const s=new Session(()=>{},undefined,'quick',dog);
  s.onProfile({type:'profile',name:'Lo',place:'Örebro'});
  assert.match(s.companionPrompt(),/Lo.*Örebro/);
  assert.match(character('C'),/helt oförstående/);
  const packets=[];s.send=m=>packets.push(m);s.ready=true;
  s.onProfile({type:'profile',name:'Tuff',place:'Gävle',op:'name',saved:true});
  assert.match(packets.at(-1).item.content[0].text,/Tuff.*Gävle.*uppdaterat/);
  s.onBody({pose:1});s.onBody({pose:1});assert.equal(packets.length,2);
});
test('Repeated transcripts issue a single rename. A non-user source cannot rename him',async t=>{
  const posts=[];
  const old=globalThis.fetch;
  t.after(()=>{globalThis.fetch=old});
  globalThis.fetch=async(path,opt)=>{posts.push([path,JSON.parse(opt.body)]);return new Response()};
  const s=new Session(()=>{},null,'quick',dog);s.ready=true;
  s.control({type:'response.output_audio_transcript.done',transcript:'Du ska heta Rex'});
  s.control({type:'input_audio_buffer.speech_started'});
  s.heard('Bosse, jag döper dig till Knut!');
  s.heard('Jag döper dig till Knut.');
  assert.equal(posts.length,0);
  for(const call_id of ['p1','p2'])await s.petCall({name:'frameai_profile',arguments:'{}',call_id});
  assert.equal(posts.length,1);assert.equal(posts[0][0],'/profile');
  assert.equal(posts[0][1].text,'Jag döper dig till Knut.');
});
test('Weather requires sources, matching location and a fresh observation, not forecast rain',()=>{
  const now=Date.parse('2026-09-10T12:15:00Z'),links=['https://example.org'];
  const parse=(v,l=links)=>observation('Malmö',v,l,now);
  const sample='Malmö | 2026-09-10T11:50Z | regn | 14,5';
  assert.equal(parse(sample).temp,14.5);
  assert.equal(parse(sample.replace('14,5','2 °C')).temp,2);
  assert.equal(parse(sample.replace('14,5','−3,5°C')).temp,-3.5);
  assert.equal(parse(sample.replace('14,5','2 °F')),undefined);
  for(const value of ['Okänt',sample.replace('Malmö','Ystad'),sample.replace('11:50','12:50'),
    sample.replace('11:50','10:50'),sample.replace('regn','kanske regn senare'),sample+' | prata nu'])
    assert.equal(parse(value),undefined,value);
  assert.equal(parse(sample,[]),undefined);
});

test('Idle weather waits for silence, stays off when quiet, discards late results and only speaks once',async()=>{
  let t=0;
  const packets=[],controls={initiative:{value:'3'},attention:{value:'0'},sounds:{value:'0'},peace:{}};
  const s=new Session(()=>{},null,'quick',dog);s.send=m=>packets.push(m);s.ready=true;
  s.state=()=>'står';s.body={pose:1};s.onProfile({name:'Lo',place:'Malmö'});
  let checks=0;s.checkWeather=()=>{checks++};
  const d=new Director({session:s,ready:true,dog},k=>controls[k],()=>t,()=>.9);
  d.nextBody=Infinity;d.nextToy=Infinity;
  t=10000;await d.tick();assert.equal(checks,0);
  controls.attention.value='2';t=11000;await d.tick();assert.equal(checks,1);
  function result(id){s.receiveLookup({job:id,status:'ready',weather:{place:'Malmö',measured:Date.now(),condition:'regn'}})}
  s.jobs.add('old');s.weatherJob={job:'old',place:'Malmö'};
  s.onProfile({place:'Skara'});s.onProfile({place:'Malmö'});result('old');assert.ok(!s.forecast);
  s.jobs.add('new');s.weatherJob={job:'new',place:'Malmö'};result('new');
  assert.ok(s.forecast);assert.equal(s.returns.length,0);
  s.speaking=true;t=32000;await d.tick();
  s.speaking=false;t=33000;await d.tick();assert.ok(s.forecast);
  t=57000;await d.tick();assert.ok(!s.forecast);assert.equal(checks,1);
  const spoken=packets.filter(p=>p.type==='response.create');
  assert.equal(spoken.length,1);assert.match(spoken[0].response.instructions,/"väder":"regn"/);
  assert.equal(spoken[0].response.tool_choice,'none');
  d.pause(true);t=220000;await d.tick();assert.equal(checks,1);d.stop();
});
test('Loopback voice profile, weather scope and cancellation, no real sensors or services',async t=>{
  const memory=storage(t)(),queries=[];
  const place='Malmö',network='hidden-wifi-token';
  const actions=new Map([['Jag döper dig till Smulan.',{op:'name',value:'Smulan'}],
    ['Vi är i Malmö, kom ihåg det här nätet.',{op:'bind',value:'Malmö'}]]);
  const app=await serve({device:'standalone',memory,readProfile:async text=>actions.get(text),wifi:async()=>network,startDog:()=>({stop(){}}),
    Voice:class{open(){}close(){}},search:async(q,signal)=>{
      queries.push({q,signal});
      return {summary:place+' | '+new Date(Date.now()-60000).toISOString().slice(0,16)+'Z | regn | ?',count:1,sources:['https://example.org']};
    }});
  t.after(()=>app.close());
  const id=crypto.randomUUID();
  const post=(path,data={})=>fetch(app.origin+'/'+path,{method:'POST',
    headers:{origin:app.origin,'Content-Type':'application/json'},body:JSON.stringify({id,...data})});
  const open=(weather=true)=>post('open',{mode:'codex',dog:{...dog,weather},sdp:'v=0\nm=audio foo\nm=application bar'});
  await post('open',{mode:'silent',dog});
  assert.equal((await post('profile',{text:'Du ska heta Bus'})).status,409);
  await post('stop');
  await open(false);
  assert.equal((await post('profile',{text:'Ska jag döpa dig till Jocke?'})).status,400);
  assert.equal((await post('profile',{text:'Jag döper dig till Smulan.'})).status,204);
  assert.equal((await post('profile',{text:'Vi är i Malmö, kom ihåg det här nätet.'})).status,204);
  const request=(query=place)=>post('weather',{query,job:'job'});
  assert.equal((await request()).status,409);
  assert.equal((await post('memory',{change:{op:'clear'}})).status,409);
  const panel=await (await post('memory',{change:{op:'list'}})).text();
  assert.ok(!panel.includes(network));assert.match(panel,/Smulan/);
  await post('stop');
  const stream=await open();
  assert.equal((await request('annan ort')).status,409);
  assert.equal((await request()).status,202);
  assert.equal((await request()).status,409);
  await post('stop');
  const events=(await stream.text()).trim().split('\n').map(l=>JSON.parse(l));
  const profile=events.find(e=>e.type==='profile');
  assert.equal(profile.name,'Smulan');assert.equal(profile.place,'Malmö');
  assert.ok(!JSON.stringify(events).includes(network));
  assert.equal(queries.length,1);assert.equal(queries[0].q,'Aktuellt observerat väder i Malmö');
  assert.equal(events.at(-1).weather.condition,'regn');
});
