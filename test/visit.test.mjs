import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {companionMemory} from '../core/memory.mjs';
import {Visit,summarize} from '../core/visit.mjs';
import {sensitive,publicKeywords} from '../core/privacy.mjs';
import {parseIdea} from '../core/curiosity.mjs';
import {Session} from '../web/session.mjs';
import {character,lastVisit,here} from '../web/dog.mjs';
import {localize,ui} from '../web/i18n.mjs';

function fixture(t){
  const dir=mkdtempSync(join(tmpdir(),'frameai-visit-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  let now=Date.now();
  const open=()=>companionMemory(dir,()=>now);
  return {open,advance:days=>now+=days*86400000,json:()=>readFileSync(join(dir,'companion-01','memory.json'),'utf8')};
}

test('Confirmed events and a paraphrase survive reload, unspoken visits do not overwrite history',async t=>{
  const {open,json}=fixture(t);
  const v=new Visit(open(),assert.fail,async()=> 'We discussed the blue box.');
  const e={pose:1,sight:true,goal:51,progress:3};
  v.body(e,51);
  v.hear('   ');
  assert.equal(open().visits().previous,undefined);
  const speech='I made a box out of some blue cardboard.';
  v.hear(speech);
  v.body(e,50);v.body({...e,progress:2},51);v.body({...e,pose:2},51);
  assert.equal(open().visits().previous.arrived,undefined);
  v.body(e,51);v.body({pose:1,touch:true});
  await v.digest();
  v.close();
  assert.ok(!json().includes(speech));
  const saved=open().visits().previous;
  assert.equal(saved.arrived,true);assert.equal(saved.petted,true);
  assert.equal(saved.text,'We discussed the blue box.');
  assert.ok(saved.at<=Date.now());
  const silent=new Visit(open(),assert.fail);
  silent.close();silent.hear('Already gone');
  assert.deepEqual(open().visits().previous,saved);
  const session=new Session(()=>{},null,'natural',{memory:true,style:'C',locale:'en',activity:true});
  session.previous=saved;
  assert.match(session.instructions(),/We discussed the blue box/);
  assert.match(session.instructions(),/Never infer current location/);
  session.dog.memory=false;
  assert.doesNotMatch(session.instructions(),/We discussed the blue box/);
  const next=new Visit(open(),assert.fail);
  next.hear('Hello again');next.close();
  assert.equal(open().visits().previous.text,undefined);
  assert.equal(open().visits().previous.arrived,undefined);
});

test('The previous visit honours pause, retention, edits and deletion without losing language',t=>{
  const {open,advance}=fixture(t);
  const {act,saveVisit}=open(),at=Date.now();
  act({op:'language',text:'en'});
  saveVisit({at,text:'An old joke.',petted:true});
  act({op:'enabled',enabled:false});
  assert.equal(open().visits(),undefined);
  saveVisit({at,text:'Never save this.'});
  act({op:'enabled',enabled:true});
  assert.equal(open().visits().previous.text,'An old joke.');
  act({op:'policy',kind:'upplevelse',days:-1});
  assert.equal(open().visits(),undefined);
  saveVisit({at,text:'Never save this.'});
  act({op:'policy',kind:'upplevelse',days:7});
  assert.equal(open().visits().previous.text,'An old joke.');
  act({op:'editVisit',text:'We played chess.'});
  assert.equal(open().visits().previous.text,'We played chess.');
  assert.equal(open().visits().previous.petted,undefined);
  assert.throws(()=>act({op:'editVisit',text:'My password is terrible.'}));
  advance(8);
  assert.equal(open().visits().previous,undefined);
  for(const op of ['forgetVisit','clear']){
    saveVisit({at:at+8*86400000,text:'We watched a film.'});
    assert.ok(open().visits().previous);
    act({op});
    assert.equal(open().visits().previous,undefined);
    assert.equal(act().locale,'en');
  }
});

test('Only matched real user input items update a call once, without waiting for the summary',async t=>{
  const events=[];
  t.mock.method(globalThis,'fetch',async(path,init)=>events.push([path,JSON.parse(init.body).text]));
  const s=new Session(()=>{},null,'natural',{memory:true});
  s.visits=true;s.ready=true;s.parts=[{id:'one'}];
  s.heard('Hi there');s.heard('Unknown','wrong');s.heard(' ','one');
  s.heard('Look at the box','one');s.heard('Duplicate','one');
  s.visits=false;s.parts=[{id:'two'}];s.heard('Ignored','two');
  assert.deepEqual(events,[['/visit','Look at the box']]);
});

test('A cancelled summarizer cannot resurrect deleted history or overwrite a later call',async t=>{
  const {open}=fixture(t);
  const deferred=Promise.withResolvers();
  const v=new Visit(open(),assert.fail,()=>deferred.promise);
  v.hear('We made a rocket.');
  const running=v.digest();v.close();
  open().act({op:'forgetVisit'});
  deferred.resolve('Rocket launch.');await running;
  assert.equal(open().visits().previous,undefined);
});

test('Private, malformed and verbatim text stay out of automatic notes',async()=>{
  for(const value of ['My passWORD is abc','Mitt lösenord','My API_key','Mi contraseña','パスワード','秘密','비밀번호','كلمة المرور','１２３ ４５６','my p\u200bassword']){
    assert.ok(sensitive(value),value);
    assert.equal(await summarize([value],null,assert.fail),undefined);
  }
  const input='I found a new song.';
  for(const response of ['bad JSON','{"note":"My secret"}','{"note":"I found a new song"}','{"note":null}'])
    assert.equal(await summarize([input],null,async()=>response),undefined);
  assert.equal(await summarize(['My address',input],null,async({text})=>{
    assert.deepEqual(JSON.parse(text).utterances,[input]);
    return '{"note":"A new song was discovered."}';
  }),'A new song was discovered.');
});

test('Public searches use Unicode words and reject identifying phrasing in multiple languages',()=>{
  const idea=query=>parseIdea(JSON.stringify({act:'search',public:true,query,idea:'How to tune a guitar?'}),{samtal:[],minnen:[]},['Bosse']);
  for(const q of ['my home town','your-name search','our personal photos','Bosse music','Johan and piano','min hemstad','mon adresse','meine Nummer','my account','private messages'])assert.equal(idea(q),undefined,q);
  assert.ok(idea('guitar string tuning'));
  assert.ok(publicKeywords('ピアノ 調律',[],[]));
  assert.ok(!publicKeywords('Rock music',[],['Rock music!']));
});

test('Object names need spoken evidence, the chosen destination and confirmed arrival',t=>{
  const {open}=fixture(t);
  const v=new Visit(open(),assert.fail);
  let now=100;
  t.mock.method(performance,'now',()=>now);
  v.hear('Look at my green backpack and the lamp.');
  const noun=v.subject('the backpack','backpack');
  assert.equal(noun,'backpack');
  assert.equal(v.subject('the backpack','lamp'),undefined);
  assert.equal(v.subject('the crate','crate'),undefined);
  assert.equal(v.subject('the lamp','lamp',['Lamp']),undefined);
  assert.equal(v.subject('the lamp','the lamp'),undefined);
  v.hear('my secret password and headphones');
  assert.equal(v.subject('headphones','headphones'),undefined);
  const body={pose:1,sight:true,goal:3,progress:3};
  v.body(body,2,noun);
  assert.equal(open().visits().previous.noun,undefined);
  v.body(body,3,noun);
  assert.equal(open().visits().previous.noun,'backpack');
  assert.match(lastVisit(open().visits().previous,'en'),/backpack/);
  now+=31000;
  assert.equal(v.subject('the backpack','backpack'),undefined);
  v.hear('Gå fram till stolen.');
  assert.equal(v.subject('stolen','stolen'),'stolen');
  v.body({...body,goal:4},4,undefined);
  assert.equal(open().visits().previous.noun,undefined);
  v.close();
});

test('Time, tone and controls respect locale and never invent a future visit',()=>{
  const at=new Date(2026,1,2,9,10).getTime();
  assert.match(here({},new Date(at),'en-US'),/February/);
  assert.match(lastVisit({at},'en',at+7200000),/2 hours ago/);
  assert.match(lastVisit({at},'sv',at+3*86400000),/3 dagar/);
  assert.equal(lastVisit({at},'en',at-1),'');
  assert.equal(lastVisit({at,until:at+100},'en',at+200),'');
  assert.match(character('C',{},'en-GB'),/bite back/);
  assert.doesNotMatch(character('A',{},'en'),/fucking|vafan/);
  assert.doesNotMatch(character('C',{},'en'),/vafan|jävlar/);
  assert.match(character('C',{},'sv'),/vafan/);
  localize('en-US');assert.equal(ui('Prata med hunden'),'Talk to your dog');
  localize('ja');assert.equal(ui('Glöm'),'Forget');
  localize('sv-SE');assert.equal(ui('Glöm'),'Glöm');
});
