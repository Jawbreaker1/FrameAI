// Offscreen WebRTC call. Temporary language preference, synthetic voice, no sensors.
const $=id=>document.getElementById(id);
const report=body=>fetch('/result',{method:'POST',body});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function until(test,ms,label){
 const limit=performance.now()+ms;
 while(!test()){
  if(performance.now()>limit||$('problem').textContent)throw Error(label);
  await wait(70);
 }
}
const ctx=new AudioContext();
let dest=ctx.createMediaStreamDestination(),failed=false;
navigator.mediaDevices.getUserMedia=async()=>dest.stream;
const replies=[],seen=[],calls=[];
try{
 const {Session}=await import('/session.mjs');
 const {control,heard}=Session.prototype;
 Session.prototype.control=function(m){
   if(['response.output_audio_transcript.done','response.audio_transcript.done'].includes(m.type))replies.push(m.transcript);
   if(m.type==='response.function_call_arguments.done'&&m.name==='frameai_language')
     calls.push(JSON.parse(m.arguments).action);
   return control.call(this,m);
 };
 Session.prototype.heard=function(text,itemId){
   if(text)seen.push(text);
   return heard.call(this,text,itemId);
 };
 await import('/app.mjs');
 await until(()=>$('memoryOn').checked,5000,'memory');
 $('curiosity').checked=$('sight').checked=$('gaze').checked=$('room').checked=$('weather').checked=false;
 $('attention').value='0';$('initiative').value='0';
 async function start(){
   $('talk').click();
   await until(()=>$('mic').textContent==='Mikrofon på',35000,'startup');
   await wait(600);
 }
 async function speak(n){
  const before=replies.length;
  const node=ctx.createBufferSource();
  node.buffer=await ctx.decodeAudioData(await (await fetch('/clip/'+n)).arrayBuffer());
  node.connect(dest);node.start();await new Promise(r=>node.onended=r);node.disconnect();
  await until(()=>replies.length>before,22000,'reply '+n);
  await report('clip '+n+' received user transcripts '+seen.length+' response chars '+replies.at(-1)?.length);
  await until(()=>$('cancel').disabled,35000,'end '+n);
  await wait(650);
 }
 await start();await speak(0);
 if(typeof checkContinuity!=='undefined'){
   const first=replies.join(' ').toLowerCase();
   const colors=['grön','vit','blå'].every(word=>first.includes(word))&&!/\b(green|white|blue|the|and|is)\b/i.test(first);
   await report('three colors in Swedish '+colors);
   await speak(2);
   const asked=calls.includes('propose')&&$('language').value==='sv'&&/engelsk/i.test(replies.at(-1));
   await speak(7);
   const declined=$('language').value==='sv';
   const before=replies.length;
   await speak(8);
   const last=replies.slice(before).join(' ').toLowerCase();
   const days=/måndag.*tisdag.*onsdag.*torsdag.*fredag/s.test(last)&&!/\b(monday|tuesday|wednesday|thursday|friday|and)\b/i.test(last);
   await report(JSON.stringify({colors,asked,declined,days,calls}));
   if(!colors||!asked||!declined||!days||$('language').value!=='sv')throw Error('continuity');
 }else{
 const sv=/grön/i.test(replies.at(-1))&&$('language').value==='sv';
 await report('Swedish answer to English question '+sv);
 await speak(2);
 const proposed=calls.includes('propose')&&$('language').value==='sv'&&/engelsk/i.test(replies.at(-1));
 await report('asked in Swedish before switch '+proposed+' actions '+calls.join(','));
 await speak(7);
 const en=/^en(-|$)/.test($('language').value);
 await report('confirmed '+en+' actions '+calls.join(','));
 await speak(8);
 const white=/\bwhite\b/i.test(replies.at(-1))&&!/\bvitt?\b/i.test(replies.at(-1));
 $('stop').click();await until(()=>!$('talk').disabled,7500,'stop');
 const memory=await (await fetch('/memory',{method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({id:crypto.randomUUID(),change:{op:'list'}})})).json();
 const saved=/^en(-|$)/.test(memory.locale);
 await report(JSON.stringify({sv,proposed,en,white,saved,calls,transcripts:seen.length}));
 if(!sv||!proposed||!en||!white||!saved)throw Error('language');
 }
}catch(e){
 failed=true;await report(String(e).slice(0,120));
}finally{
 if(!$('stop').disabled)$('stop').click();
 await wait(900);await ctx.close();
 await report(failed?'FAIL':'PASS');
}
