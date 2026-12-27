import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {setTimeout as wait} from 'node:timers/promises';
import {research,Lookups} from '../adapters/research.mjs';
import {Session} from '../web/session.mjs';
import {character} from '../web/dog.mjs';

class MockSearch extends EventEmitter{
  constructor(web=true,auth='chatgpt'){super();this.web=web;this.auth=auth;this.steps=[]}
  send(){}
  async close(){this.closed=true}
  async request(method,p){
    if(method==='initialize')return {};
    if(method==='account/read')return {account:{type:this.auth}};
    if(method==='thread/start'){
      assert.ok(p.ephemeral);
      assert.equal(p.approvalPolicy,'never');
      assert.equal(p.sandbox,'read-only');
      assert.deepEqual(p.environments,[]);
      assert.equal(p.model,'gpt-6.3-astra');
      return {model:p.model,modelProvider:'openai',thread:{id:'isolated'},sandbox:{type:'readOnly',networkAccess:false}};
    }
    assert.equal(method,'turn/start');
    this.steps.push(p.input[0].text);
    const id=String(this.steps.length);
    const notify=(method,values)=>this.emit('notification',method,{threadId:'isolated',...values});
    notify('turn/started',{turn:{id}});
    if(this.web&&id==='2')notify('item/completed',{turnId:id,item:{type:'webSearch'}});
    notify('item/completed',{turnId:'old',item:{type:'webSearch'}});
    notify('item/completed',{turnId:id,item:{type:'agentMessage',text:id==='3'?'Bekräftat. https://test.example/article':'Delsteg'}});
    notify('turn/completed',{turn:{id,status:'completed'}});
    return {turn:{id}};
  }
}

test('Research has distinct planning, evidence and review turns and retries a gap',async()=>{
  const mock=new MockSearch(),phases=[];
  const data=await research('Test',new AbortController().signal,e=>phases.push(e.stage),()=>mock);
  assert.deepEqual([...new Set(phases)],['plan','search','verify']);
  assert.equal(mock.steps.length,3);
  assert.match(mock.steps[2],/Sök igen med andra ord/);
  assert.equal(data.count,1);
  assert.deepEqual(data.sources,['https://test.example/article']);
  assert.equal(data.summary,'Bekräftat.');
  assert.ok(mock.closed);
});

test('A link without a search does not count and a non-ChatGPT login cannot start paid calls',async()=>{
  for(const [mock,expected] of [[new MockSearch(false),'NO_WEB'],[new MockSearch(true,'apiKey'),'CHATGPT_REQUIRED']]){
    await assert.rejects(research('Test',new AbortController().signal,()=>{},()=>mock),e=>e.info.code===expected);
    if(expected==='CHATGPT_REQUIRED')assert.equal(mock.steps.length,0);
    assert.ok(mock.closed);
  }
});

test('Searches finish out of order, deduplicate and discard late completions after cancellation',async()=>{
  const events=[],runs=[];
  const manager=new Lookups(e=>events.push(e),(q,signal)=>{
    const work=Promise.withResolvers();runs.push({...work,signal});return work.promise;
  });
  assert.equal(manager.start('1','Ett'),202);
  assert.equal(manager.start('2',' ETT'),409);
  assert.equal(manager.start('2','Två'),202);
  assert.equal(manager.start('3','Tre'),429);
  await wait(1);
  runs[1].resolve({summary:'andra',sources:[]});await wait(1);
  assert.equal(events.at(-1).job,'2');assert.equal(events.at(-1).status,'ready');
  const stop=manager.close();
  assert.ok(runs[0].signal.aborted);runs[0].resolve({summary:'första',sources:[]});
  await stop;
  assert.equal(events.filter(x=>x.status==='ready').length,1);
  assert.equal(manager.active.size,0);
});
test('Timeout terminates background work exactly once',async()=>{
  const events=[];
  const manager=new Lookups(e=>events.push(e),(q,signal)=>new Promise((resolve,reject)=>{
    signal.addEventListener('abort',()=>reject(Error('aborted')));
  }),20);
  manager.start('abc','Fråga');
  await wait(45);
  assert.deepEqual(events.map(x=>x.status),['started','failed']);assert.equal(events.at(-1).code,'TIMEOUT');
});
test('A result waits for user and avatar silence, then speaks once with tools disabled',async()=>{
  const messages=[];
  const s=new Session(()=>{},undefined,'quick',{style:'C'});
  s.send=m=>messages.push(m);
  s.jobs.add('q');
  s.control({type:'input_audio_buffer.speech_started'});
  s.receiveLookup({job:'q',status:'progress',stage:'verify'});
  assert.equal(s.returns.length,0);
  s.receiveLookup({job:'q',status:'ready',summary:'Resultat',query:'test',sources:[]});
  assert.equal(s.returns.length,1);assert.equal(messages.length,0);
  s.control({type:'input_audio_buffer.speech_stopped'});
  s.control({type:'output_audio_buffer.started'});
  await wait(1090);assert.equal(messages.length,0);
  s.control({type:'output_audio_buffer.stopped'});
  await wait(1090);
  s.control({type:'response.created'});s.control({type:'response.done'});
  assert.equal(messages.length,1);assert.equal(messages[0].response.tool_choice,'none');
  assert.match(messages[0].response.instructions,/Resultat/);
  assert.equal(s.returns.length,0);
});
test('Spoken style and local expressions leave the family profile intact',()=>{
  assert.match(character('C'),/vafan/);
  assert.doesNotMatch(character('A'),/vafan|jävel/);
  assert.match(character('A',{},'de'),/LOCK = German/);
  assert.match(character('C',{},'en'),/LOCK = English/);
  assert.match(character('C',{},'fr'),/Translate tool results/);
  assert.match(character('C'),/LOCK = Swedish/);
});
