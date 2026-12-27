import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {setTimeout as wait} from 'node:timers/promises';
import {Session} from '../web/session.mjs';
import {character} from '../web/dog.mjs';
import {renderSound,sounds} from '../web/canine.mjs';
import {Director} from '../web/director.mjs';
import {startSight} from '../web/social.mjs';
import {identify} from '../adapters/identify.mjs';

test('Foreign speech and game titles cannot change the language',()=>{
  assert.match(character('C'),/rättelse ersätter/);
  for(const [locale,language] of [['sv','Swedish'],['en','English'],['es','Spanish']]){
    const sent=[];
    const s=new Session(()=>{},undefined,'quick',{style:'C',locale});
    s.send=m=>sent.push(m);s.ready=true;
    s.heard('World of Warcraft, The Burning Crusade');s.heard('¿Cuál es tu color favorito?');
    s.control({type:'response.output_audio_transcript.done',transcript:'It looks like a toy to me.'});
    assert.equal(s.locale,locale);assert.ok(s.instructions().includes('LOCK = '+language));assert.deepEqual(sent,[]);
  }
});
test('Recall targets the person, neither lateral walk nor a transition is an ACK',async()=>{
  const s=new Session(()=>{},undefined,'quick',{style:'C'});
  const request=s.move(6,'speech');
  s.onBody({serial:1,pose:6});assert.ok(s.motion);
  s.onBody({serial:1,pose:8});assert.ok(await request);
  s.onBody({serial:1,pose:9});assert.equal(s.state(),'står nära dig');
});
test('Direct dog sound is local, deduplicated and consumes no extra spoken reply',async()=>{
  for(const sound of sounds){
    const audio=renderSound(sound);
    assert.ok(audio.every(Number.isFinite)&&audio.some(x=>Math.abs(x)>.06)&&audio.every(x=>Math.abs(x)<.41));
  }
  const sent=[],effects=[];
  const s=new Session(()=>{},undefined,'quick',{style:'C',reactions:true});
  s.ready=true;s.send=m=>sent.push(m);
  s.director={input(){},sound(name){effects.push(name)},a:{}};
  s.control({type:'input_audio_buffer.speech_started'});
  s.heard('Kan du morra?');s.heard('Do not growl.');assert.equal(effects.length,0);
  for(const call_id of ['1','2'])await s.petCall({name:'frameai_sound',arguments:'{"sound":"growl"}',call_id});
  assert.deepEqual(effects,['growl']);assert.ok(s.quietReply);
  assert.ok(sent.every(m=>m.type!=='response.create'));
  s.control({type:'input_audio_buffer.speech_started'});assert.equal(s.quietReply,false);
});
test('Autonomy and initiative are independent. Wait for silence and honour a pause',async()=>{
  let t=0;
  const sent=[],moves=[];let stops=0;
  const controls={initiative:{value:'3'},attention:{value:'0'},sounds:{value:'0'},peace:{}};
  const s={cancel(){stops++},ready:true,turn:2,jobs:new Set(),returns:[],state:()=>'står',body:{pose:1},send:m=>sent.push(m),move:id=>moves.push(id)};
  const d=new Director({session:s,ready:true,dog:{style:'C'}},k=>controls[k],()=>t,()=>.2);
  t=8000;await d.tick();assert.equal(moves.length,1);assert.equal(sent.length,0);
  controls.attention.value='3';s.speaking=true;t=13000;await d.tick();assert.equal(sent.length,0);
  s.speaking=false;t=23500;await d.tick();assert.equal(sent.length,1);
  assert.equal(sent[0].response.tool_choice,'none');
  d.adjust('pause');t=115000;await d.tick();assert.equal(sent.length,1);
  assert.equal(controls.initiative.value,'3');assert.equal(stops,1);d.stop();
});
test('Vision helper requires subscription, isolated no-web configuration, no disk image and no history',async()=>{
 class R extends EventEmitter{
   send(){}async close(){}
   async request(m,p){
      if(m==='initialize')return {};
      if(m==='account/read')return {account:{type:this.auth}};
      if(m==='thread/start'){
        assert.equal(p.config.web_search,'disabled');assert.equal(p.ephemeral,true);
        assert.equal(p.model,'gpt-6.3-astra');
        return {model:p.model,modelProvider:'openai',thread:{id:'t'},sandbox:{type:'readOnly',networkAccess:false}};
      }
      assert.equal(p.input.length,2);assert.equal(p.input[1].type,'image');
      assert.match(p.input[1].url,/^data:image\/jpeg;base64,/);
      this.emit('notification','item/completed',{threadId:'t',item:{type:'agentMessage',text:'Färg.'}});
      this.emit('notification','turn/completed',{threadId:'t',turn:{status:'completed'}});
      return {turn:{id:'x'}};
   }
 }
 const rpc=new R(),pic=Buffer.from('ffd8ffd9','hex'),signal=AbortSignal.timeout(2000);
 rpc.auth='apiKey';await assert.rejects(identify(pic,'',signal,()=>rpc),/CHATGPT_REQUIRED/);
 rpc.auth='chatgpt';assert.equal(await identify(pic,'',signal,()=>rpc),'Färg.');
});
test('A spoken question refreshes the picture mid-speech, waits for ACK, expires and revokes',async t=>{
  const ui={sight:{checked:true},viewState:{dataset:{}}},ids=[],deleted=[];
  const old=Object.fromEntries(['document','fetch','createImageBitmap'].map(k=>[k,globalThis[k]]));
  let cleanup;
  t.after(()=>{cleanup?.();Object.assign(globalThis,old)});
  globalThis.document={getElementById:k=>ui[k],createElement:()=>({getContext:()=>({drawImage(){}}),toDataURL:()=>'data:image/jpeg;base64,/9j/2Q=='})};
  globalThis.createImageBitmap=async()=>({width:480,height:240,close(){}});
  globalThis.fetch=async(_,options)=>{ids.push(JSON.parse(options.body));return new Response('fake')};
  const s={id:'a',ready:true,body:{sight:true,pose:1},speaking:true,bodyAt:performance.now(),dc:{readyState:'open'},send(m){
    if(m.type==='conversation.item.delete')deleted.push(m.item_id);
    else setTimeout(()=>s.imageEvent({type:'conversation.item.added',item:{id:m.item.id}}),15);
  }};
  cleanup=startSight({ready:true,session:s,dog:{sight:true}});
  s.speechView(false);const first=await s.look();
  assert.equal(ids.length,1);assert.equal(ids[0].reason,'speech');assert.ok(first.age>=10);
  await wait(800);s.bodyAt=performance.now();const next=await s.look();
  assert.notEqual(next.frameId,first.frameId);assert.deepEqual(deleted,[first.frameId]);
  await wait(2060);assert.deepEqual(deleted,[first.frameId,next.frameId]);
  ui.sight.checked=false;ui.sight.onchange();assert.equal(await s.look(),undefined);
});
