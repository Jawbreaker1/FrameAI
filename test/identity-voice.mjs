// Two offscreen WebRTC calls. Temporary identity, synthetic voice, no sensors.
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
const replies=[],seen=[];
try{
 const {Session}=await import('/session.mjs');
 const {control,heard,profileRequest}=Session.prototype;
 Session.prototype.profileRequest=async function(){
   const turn=this.turn;
   const evidence=await this.utterance(turn);
   await report('evidence '+this.parts?.length+' town '+/malmö/i.test(evidence)+' bind '+/nätet/i.test(evidence));
   const ok=await profileRequest.call(this);
   await report('profile turn '+turn+' done at '+this.turn+' applied '+ok);
   return ok;
 };
 Session.prototype.control=function(m){
   if(['response.output_audio_transcript.done','response.audio_transcript.done'].includes(m.type))replies.push(m.transcript);
   return control.call(this,m);
 };
 Session.prototype.heard=function(text,itemId){
   if(text){
     seen.push(text);
     void report('input '+this.turn+' name '+/sigge/i.test(text)+' town '+/malmö/i.test(text)+' bind '+/nätet/i.test(text));
   }
   return heard.call(this,text,itemId);
 };
 await import('/app.mjs');
 await until(()=>$('memoryOn').checked,5000,'memory');
 $('sight').checked=$('gaze').checked=$('room').checked=$('weather').checked=false;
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
 const named=/^sigge$/i.test($('petName').textContent);
 await report('name stored '+named+' matching user '+seen.some(t=>/döper.*sigge/i.test(t)));
 await speak(2);
 const linked=/malmö.*känt wifi/i.test($('identityState').textContent);
 await report('link words '+seen.some(t=>/kom ihåg det här nätet/i.test(t))+' session city '+/malmö/i.test($('identityState').textContent));
 await report('place stored '+linked+' matching user '+seen.some(t=>/malmö/i.test(t)));
 $('stop').click();await until(()=>!$('talk').disabled,7500,'stop');
 dest=ctx.createMediaStreamDestination();
 await start();
 const restored=/sigge.*malmö.*känt wifi/i.test($('identityState').textContent);
 await report('restored '+restored);
 const offset=replies.length;await speak(7);
 const last=replies.slice(offset).join(' ');
 const voicedName=/sigge/i.test(last),voicedPlace=/malmö/i.test(last);
 await report(JSON.stringify({named,linked,restored,voicedName,voicedPlace,transcripts:seen.length,
   heardName:seen.some(t=>/döper.*sigge/i.test(t)),heardTown:seen.some(t=>/malmö/i.test(t))}));
 if(!named||!linked||!restored||!voicedName||!voicedPlace)throw Error('identity');
}catch(e){
 failed=true;await report(String(e).slice(0,120));
}finally{
 if(!$('stop').disabled)$('stop').click();
 await wait(900);await ctx.close();
 await report(failed?'FAIL':'PASS');
}
