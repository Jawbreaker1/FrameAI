import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {setTimeout as wait} from 'node:timers/promises';
import {CodexVoice, classify, handshake, Rpc} from '../adapters/codex.mjs';
import {Diagnostics, availableRam} from '../core/diagnostics.mjs';
import {summary} from '../web/audio.mjs';
import {Session} from '../web/session.mjs';
import {serve} from '../server.mjs';

class FakeRpc extends EventEmitter {
  calls=[];
  account='chatgpt';
  async request(method,p) {
    this.calls.push(method);
    switch(method) {
      case 'initialize':
        assert.equal(p.capabilities.experimentalApi,true);
        return {platformOs:'windows'};
      case 'account/read': return {account:{type:this.account,planType:'pro',email:'private'}};
      case 'thread/realtime/listVoices': return {voices:{v2:['marin'],defaultV2:'marin'}};
      case 'thread/start':
        assert.equal(p.ephemeral,true);
        assert.deepEqual(p.environments,[]);
        assert.equal(p.sandbox,'read-only');
        return {thread:{id:'t'},sandbox:{type:'readOnly'},modelProvider:'openai'};
      case 'thread/realtime/start':
        assert.equal(p.transport.type,'webrtc');
        assert.equal(p.outputModality,'audio');
        return {};
    }
  }
  send(m) {this.calls.push(m.method);}
  close() {this.calls.push('close');}
}

test('handshake is local and strips personal account fields',async()=>{
  const rpc=new FakeRpc();
  const result=await handshake(rpc);
  assert.equal(result.auth,'chatgpt');
  assert.equal(JSON.stringify(result).includes('private'),false);
  assert.deepEqual(rpc.calls,['initialize','initialized','account/read','thread/realtime/listVoices']);
});
test('refuse API keys and signed-out accounts before thread/start',async()=>{
  for (const type of ['apiKey',undefined,'amazonBedrock']) {
    const rpc=new FakeRpc();
    rpc.account=type;
    const voice=new CodexVoice(()=>{},null,rpc);
    await assert.rejects(voice.open('offer'),/CHATGPT_REQUIRED/);
    assert.ok(!rpc.calls.includes('thread/start'));
  }
});
test('timeout clears pending RPCs even when there is no response',async()=>{
  const rpc=Object.assign(Object.create(Rpc.prototype),{pending:new Map(),seq:0,send(){}});
  await assert.rejects(rpc.request('initialize',{},20),/TIMEOUT/);
  assert.equal(rpc.pending.size,0);
});
test('sanitize errors and do not infer missing entitlement from HTTP 403',()=>{
  for (const [msg,code] of [['HTTP 403','HTTP_403'],['not entitled','ENTITLEMENT'],
    ['realtime conversation requires API key auth','API_KEY_REQUIRED'],['dns error','NETWORK'],['invalid params','PROTOCOL'],['timeout','TIMEOUT'],
    ['400 model_not_found','MODEL_NOT_FOUND']]) {
    const e=classify('test',msg+' PRIVATE',-32000);
    assert.equal(e.info.code,code);
    assert.ok(!JSON.stringify(e).includes('PRIVATE'));
  }
});
test('only the correct thread may emit SDP, audio deltas are ignored and close is idempotent',async()=>{
  const rpc=new FakeRpc(), events=[];
  const voice=new CodexVoice(e=>events.push(e),null,rpc);
  await voice.open('offer');
  for(const threadId of ['wrong','t']) rpc.emit('notification','thread/realtime/sdp',{threadId,sdp:'answer'});
  rpc.emit('notification','thread/realtime/outputAudio/delta',{threadId:'t',audio:{}});
  rpc.emit('notification','thread/realtime/error',{threadId:'t',message:'HTTP 401 private'});
  await Promise.all([voice.close(),voice.close()]);
  rpc.emit('notification','thread/realtime/sdp',{threadId:'t',sdp:'late'});
  assert.deepEqual(events.map(e=>e.type),['local','thread','accepted','answer','error']);
  assert.equal(events.at(-1).code,'HTTP_401');
  assert.deepEqual(rpc.calls.slice(-3),['thread/realtime/stop','thread/unsubscribe','close']);
  assert.equal(rpc.calls.filter(m=>m==='close').length,1);
});
test('only a parameterless RAM call in the current thread is allowed',async()=>{
  const rpc=new FakeRpc(), events=[];
  const diag=new Diagnostics(e=>events.push(e),async()=>({free:'8,50',min:'8,49'}));
  const voice=new CodexVoice(()=>{},diag,rpc);
  await voice.open('offer');
  const p={threadId:'t',tool:'frameai_ram',arguments:{},callId:'1'};
  for(const invalid of [{threadId:'x'},{tool:'shell'},{arguments:{cmd:'test'}},{namespace:'other'}])
    assert.equal(await rpc.tool({...p,...invalid}),undefined);
  assert.equal(events.length,0);
  assert.match((await rpc.tool(p)).contentItems[0].text,/8,50 GiB/);
  assert.equal(events[0].job,events[1].job);
  await voice.close();
});
test('RAM window reads six values, can expire and rejects late results',async()=>{
  let count=0;
  const ac=new AbortController();
  const reading=await availableRam(ac.signal,{windowMs:5,read:()=>++count*2**30});
  assert.deepEqual(reading,{free:'6,00',min:'1,00',samples:6,unit:'GiB'});
  await assert.rejects(availableRam(ac.signal,{windowMs:500,timeoutMs:10}),{name:'AbortError'});
  const events=[];
  const diag=new Diagnostics(e=>events.push(e),async()=>{await wait(15);return reading;});
  const running=diag.measure('rtc');
  assert.equal(await diag.measure('rtc'),undefined);
  diag.close();
  assert.equal(await running,undefined);
  assert.deepEqual(events.map(e=>e.type),['measuring']);
});
test('a follow-up response can finish before the measurement, then the correct tool call resumes',()=>{
  const session=new Session(()=>{}), sent=[];
  session.send=m=>sent.push(m);
  session.call='call1';
  session.control({type:'response.created'});
  session.finishTool({type:'ram',free:'42,67'});
  assert.equal(sent[0].item.call_id,'call1');
  assert.match(sent[0].item.output,/42,67/);
  assert.equal(sent.length,1);
  session.control({type:'response.done'});
  assert.equal(sent[1].type,'response.create');
  session.closed=true;
  session.finishTool({type:'ram',free:'late'});
  assert.equal(sent.length,2);
});
test('median and nearest-rank p95',()=>{
  assert.equal(summary([]),null);
  assert.deepEqual(summary([1686,1455,1598,1427,1387,1626,1425,1856,1368,1497]),{n:10,median:1476,p95:1856});
});

async function fixture(t,opts={}) {
  const app=await serve(opts);
  t.after(()=>app.close());
  const id=crypto.randomUUID();
  const post=(path,p={},origin=app.origin)=>fetch(app.origin+'/'+path,{method:'POST',
    headers:{origin,'content-type':'application/json'},body:JSON.stringify({id,...p})});
  return {post,origin:app.origin};
}
test('loopback rejects foreign origins, invalid offers, simultaneous sessions and wrong IDs',async t=>{
  const {post,origin}=await fixture(t);
  assert.match(origin,/^http:\/\/127\.0\.0\.1:/);
  assert.equal((await post('open',{mode:'loop'},'https://elsewhere.invalid')).status,403);
  assert.equal((await post('open',{mode:'codex',sdp:'invalid'})).status,400);
  const r=await post('open',{mode:'loop'});
  assert.equal(r.status,200);
  assert.equal((await post('open',{mode:'loop'})).status,409);
  assert.equal((await post('stop',{id:crypto.randomUUID()})).status,404);
  assert.equal((await post('shutdown')).status,409);
  assert.equal((await post('ram')).status,202);
  assert.equal((await post('stop')).status,204);
  const result=await r.text();
  assert.match(result,/measuring/);
  assert.doesNotMatch(result,/GiB/);
});
test('no SDP triggers timeout and releases provider',async t=>{
  let closed=0;
  class Silent { open(){} close(){closed++;} }
  const {post}=await fixture(t,{Voice:Silent,handshakeMs:30});
  const r=await post('open',{mode:'codex',sdp:'v=0\r\nm=audio 1\r\nm=application 2'});
  assert.match(await r.text(),/TIMEOUT/);
  assert.equal(closed,1);
});
test('browser disconnect closes provider even without an explicit stop',async t=>{
  const ended=Promise.withResolvers();
  class Listening { open(){} close(){ended.resolve();} }
  const {post}=await fixture(t,{Voice:Listening,handshakeMs:8000});
  const r=await post('open',{mode:'codex',sdp:'v=0\r\nm=audio 1\r\nm=application 2'});
  await r.body.cancel();
  await Promise.race([ended.promise,wait(1000,null,{ref:false}).then(()=>assert.fail('provider left open'))]);
});

test('only the single approved WebRTC tool enables the microphone and playback events are portable',()=>{
  const events=[];
  const session=new Session(e=>events.push(e));
  session.control({type:'session.updated',session:{tools:[{name:'frameai_ram'}]}});
  session.control({type:'response.created'});
  session.control({type:'output_audio_buffer.started'});
  session.control({type:'output_audio_buffer.cleared'});
  session.control({type:'session.updated',session:{tools:[{name:'other'}]}});
  assert.equal(events[0].type,'ready');
  assert.equal(events[1].newResponse,true);
  assert.equal(events[2].playing,true);
  assert.equal(events[3].type,'cleared');
  assert.ok(Number.isFinite(events[3].at));
  assert.equal(events[4].playing,false);
  assert.equal(events[5].code,'UNEXPECTED_TOOLS');
});

test('idle test server can be stopped from the same origin',async t=>{
  const {post}=await fixture(t);
  assert.equal((await post('shutdown')).status,204);
});

test('dialogue starts with semantic turn detection and falls back only on rejection',()=>{
  const sent=[];
  const session=new Session(()=>{});
  session.send=m=>sent.push(m);
  session.configure();
  const first=sent[0].session.audio.input.turn_detection;
  assert.equal(first.type,'semantic_vad');
  assert.equal(first.interrupt_response,true);
  session.control({type:'error',error:{event_id:'frameai_dialog'}});
  assert.equal(sent[1].session.audio.input.turn_detection.type,'server_vad');
  assert.equal(sent[1].session.audio.input.turn_detection.interrupt_response,true);
});
test('a late RAM reading never starts a second reply over an active speaker',()=>{
  const sent=[];
  const session=new Session(()=>{});
  session.send=m=>sent.push(m);
  session.control({type:'input_audio_buffer.speech_started'});
  session.toolOutput('sample','42,00 GiB');
  assert.deepEqual(sent.map(e=>e.type),['conversation.item.create']);
  session.control({type:'input_audio_buffer.speech_stopped'});
  session.control({type:'response.created'});
  session.control({type:'response.done'});
  assert.equal(sent.length,1);
  session.control({type:'output_audio_buffer.started'});
  session.toolOutput('later','43,00 GiB');
  assert.equal(sent.length,2);
  session.control({type:'output_audio_buffer.stopped'});
  assert.equal(sent.at(-1).type,'response.create');
});
test('Frame audio accepts no socket for a wrong origin, wrong session or stopped session',async t=>{
  const {WebSocket}=await import('ws');
  let started=0;
  const {origin,post}=await fixture(t,{frame:()=>{started++; throw Error('unreachable');}});
  const id=crypto.randomUUID();
  const r=await post('open',{mode:'loop',id});
  const tryConnect=(key,site)=>new Promise(resolve=>{
    const ws=new WebSocket(origin.replace('http:','ws:')+'/audio/'+key,{origin:site});
    ws.once('error',()=>resolve(false));
    ws.once('open',()=>{ws.close();resolve(true);});
  });
  assert.equal(await tryConnect(id,'https://elsewhere.invalid'),false);
  assert.equal(await tryConnect(crypto.randomUUID(),origin),false);
  await post('stop',{id});
  await r.text();
  assert.equal(await tryConnect(id,origin),false);
  assert.equal(started,0);
});

test('quick replies use a shorter silence window, never disable interruptions',()=>{
  const messages=[];
  const session=new Session(()=>{},undefined,'quick');
  session.send=m=>messages.push(m);
  session.configure();
  const detect=messages[0].session.audio.input.turn_detection;
  assert.equal(detect.type,'server_vad');
  assert.equal(detect.silence_duration_ms,260);
  assert.equal(detect.interrupt_response,true);
});

test('headset does not queue silence until the audio service is ready',async t=>{
  const {WebSocket}=await import('ws');
  const {PassThrough}=await import('node:stream');
  const {once}=await import('node:events');
  const child=Object.assign(new EventEmitter(),{
    stdin:new PassThrough(),stdout:new PassThrough(),stderr:new PassThrough(),exitCode:0
  });
  const {post,origin}=await fixture(t,{frame:()=>child});
  const id=crypto.randomUUID();
  const r=await post('open',{mode:'loop',id});
  const socket=new WebSocket(origin.replace('http:','ws:')+'/audio/'+id,{origin});
  await once(socket,'open');
  const pong=once(socket,'pong');
  socket.send(Buffer.alloc(480));
  socket.ping();
  await pong;
  assert.equal(child.stdin.readableLength,0);
  const ready=once(socket,'message');
  child.stdout.write(Buffer.alloc(2));
  assert.equal((await ready)[0].toString(),'ready');
  socket.send(Buffer.alloc(480));
  await once(child.stdin,'readable');
  assert.equal(child.stdin.readableLength,480);
  socket.close();
  await post('stop',{id});
  await r.text();
  assert.ok(child.stdin.writableEnded);
});
