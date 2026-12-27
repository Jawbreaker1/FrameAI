// End-to-end test of a static C key and synthetic speech only, offscreen and muted.
const $=id=>document.getElementById(id);
const report=body=>fetch('/result',{method:'POST',body});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function until(test,ms,label){
 const limit=performance.now()+ms;
 while(!test()){
  if(performance.now()>limit||$('problem').textContent)throw Error(label);
  await wait(60);
 }
}
const ctx=new AudioContext(),dest=ctx.createMediaStreamDestination();
navigator.mediaDevices.getUserMedia=async()=>dest.stream;
let ended,firstAudio,finalAudio;
let passed=false,completed=0,detail=false,returned=false,correct=false,wrong=false,early=false,heard=false;
try{
 const {Session}=await import('/session.mjs');
 const {control,observed,send}=Session.prototype;
 Session.prototype.observed=function(e){
   if(e.precise){detail=true;correct=!!e.summary?.startsWith('Tentative')&&/\bC(?:\d+)?\b/.test(JSON.parse(e.summary.slice(e.summary.indexOf('{'))).target)}
   return observed.call(this,e);
 };
 Session.prototype.send=function(m){
   if(m.event_id?.startsWith('return_')&&!m.event_id.startsWith('return_preview_'))returned=true;
   return send.call(this,m);
 };
 Session.prototype.control=function(m){
   if(m.type==='input_audio_buffer.speech_stopped')ended=performance.now();
   if(m.type==='output_audio_buffer.started'&&ended){
     firstAudio??=performance.now();
     if(returned)finalAudio=performance.now();
   }
   if(m.type==='response.function_call_arguments.done')
     void report('call '+m.name+' mode '+(JSON.parse(m.arguments).mode||'-'));
   if(['response.output_audio_transcript.done','response.audio_transcript.done'].includes(m.type)){
     completed++;
     const line=m.transcript||'';
     void report((returned?'Answer ':'Reaction ')+line.slice(0,180));
     if(/\bF\b/i.test(line))wrong=true;
     if(returned&&/\bC\b/i.test(line))heard=true;
     if(!returned&&/\b[C-F]\b/i.test(line))early=true;
   }
   return control.call(this,m);
 };
 await import('/app.mjs');
 await until(()=>$('memoryOn').checked,5000,'memory');
 $('sight').checked=true;$('curiosity').checked=$('gaze').checked=$('room').checked=$('weather').checked=false;
 $('attention').value='0';$('initiative').value='0';
 $('talk').click();
 await until(()=>$('mic').textContent==='Mikrofon på',35000,'startup');
 await until(()=>$('viewState').textContent.includes('mottagna'),10000,'image');
 await wait(600);
 const node=ctx.createBufferSource();
 node.buffer=await ctx.decodeAudioData(await (await fetch('/clip/0')).arrayBuffer());
 node.connect(dest);node.start();await new Promise(r=>node.onended=r);node.disconnect();
 await until(()=>heard||wrong,40000,'voice');
 passed=detail&&correct&&returned&&heard&&!wrong&&!early;
}catch(e){await report(String(e).slice(0,100))}
finally{
 if(firstAudio)await report('VAD to first audio ms '+Math.round(firstAudio-ended)+' final ms '+Math.round(finalAudio-ended));
 await report(JSON.stringify({completed,detail,correct,returned,heard,wrong,early,view:$('viewState').textContent}));
 if(!$('stop').disabled)$('stop').click();await wait(850);await ctx.close();
 await report(passed?'PASS':'FAIL');
}
