// On-device Codex + WebRTC test, synthetic Swedish speech, muted Qt, no physical XR input.
const $=id=>document.getElementById(id);
const start=performance.now();
const report=body=>fetch('/result',{method:'POST',body});
const log=line=>report(Math.round(performance.now()-start)+'ms '+line);
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function until(test,ms,label){
 const limit=performance.now()+ms;
 while(!test()){
  if(performance.now()>limit||$('problem').textContent)throw Error(label+' '+$('problem').textContent);
  await wait(60);
 }
}
let failed=false;
const ctx=new AudioContext(),dest=ctx.createMediaStreamDestination();
navigator.mediaDevices.getUserMedia=async()=>dest.stream;
try{
 const {Session}=await import('/session.mjs');
 let active=false,overlap=false,moved=false,ready=false,returned=false,spoken=false,reply='',interim='',stand=false;
 const receive=Session.prototype.receiveLookup,control=Session.prototype.control,send=Session.prototype.send;
 Session.prototype.receiveLookup=function(e){
   void log(e.status+' '+(e.stage||'')+' '+(e.count??0)+' '+(e.sources?.length??0)+' '+(e.code||''));
   if(e.status==='failed')$('problem').textContent='search failed';
   active=e.status==='started'||e.status==='progress';
   ready=e.status==='ready'&&e.sources.length>0;
   return receive.call(this,e);
 };
 Session.prototype.send=function(m){
   if(m.event_id?.startsWith('return_')){returned=true;void log('return requested')}
   return send.call(this,m);
 };
 Session.prototype.control=function(m){
   if(['response.output_audio_transcript.done','response.audio_transcript.done'].includes(m.type)){
     if(returned)reply+=m.transcript;
     else if(active&&moved)interim+=m.transcript;
   }
   if(m.type==='response.function_call_arguments.done'){
     if(m.name==='frameai_move'){
       moved=true;stand=JSON.parse(m.arguments).action==='stand';
     }
     void log('called '+m.name);
   }
   if(m.type==='output_audio_buffer.started'){
     if(active&&moved)overlap=true;
     if(returned&&ready)spoken=true;
     void log('audio playing');
   }
   if(m.type==='error')void log('rtc error '+m.error?.code);
   return control.call(this,m);
 };
 await import('/app.mjs');
 $('sight').checked=false;$('talk').click();
 await until(()=>$('mic').textContent==='Mikrofon på',35000,'startup');
 await log($('connection').textContent);
 async function speak(n){
  const node=ctx.createBufferSource();
  node.buffer=await ctx.decodeAudioData(await (await fetch('/clip/'+n)).arrayBuffer());
  node.connect(dest);node.start();await new Promise(r=>node.onended=r);node.disconnect();
 }
 await speak(0);
 await until(()=>active,16000,'tool');
 await until(()=>$('cancel').disabled,10000,'ack');
 await wait(450);
 await speak(2);
 await until(()=>overlap,15000,'no parallel response and movement');
 await until(()=>spoken,125000,'no autonomous spoken follow-up');
 await until(()=>$('cancel').disabled,22000,'return playback');
 await until(()=>!!reply,3000,'no audio transcript');
 const topic=/vasa|skepp|1628|sextonhundra|bärga/i.test(reply);
 await log('cat topic '+/katt|jam|spinn|misse|klor/i.test(interim)+' stand '+stand+' return topic '+topic);
 if(!stand||!topic)throw Error('wrong motion or return topic');
 await log('parallel voice, pose command and sourced return OK');
}catch(e){
 failed=true;await report(String(e).slice(0,160));
}finally{
 if(!$('stop').disabled)$('stop').click();
 await wait(800);
 await ctx.close();
 await report(failed?'FAIL':'PASS');
}
