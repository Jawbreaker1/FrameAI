// Offscreen WebRTC call. Two synthetic scene fixtures, synthetic voice, no sensors.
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
navigator.mediaDevices.getUserMedia=async()=>dest.stream.clone();
const replies=[],choices=[];
const walking=typeof approachTrial!=='undefined'&&approachTrial;
const english=typeof englishTrial!=='undefined'&&englishTrial;
let arrived=false,session;
const objectTrial=typeof objectsOnly!=='undefined'&&objectsOnly;
let ended,firstAudio,interim=false,finalReplies=0,stopped=false;
try{
 const {Session}=await import('/session.mjs');
 const {control,send,onBody}=Session.prototype;
 if(walking)Session.prototype.onBody=function(e){
   if(e.progress===3)arrived=true;
   return onBody.call(this,e);
 };
 Session.prototype.send=function(m){
   if(m.type==='response.create')interim=!!m.event_id?.startsWith('return_preview_');
   return send.call(this,m);
 };
 Session.prototype.control=function(m){
   session=this;
   if(m.type==='input_audio_buffer.speech_stopped'&&!firstAudio)ended=performance.now();
   if(m.type==='output_audio_buffer.stopped'&&firstAudio)stopped=true;
   if(m.type==='output_audio_buffer.started'&&ended&&!firstAudio)firstAudio=performance.now();
   if(['response.output_audio_transcript.done','response.audio_transcript.done'].includes(m.type)){
     replies.push(m.transcript);
     if(walking||!interim)finalReplies++;
     void report((interim?'Reaction ':'Answer ')+m.transcript?.slice(0,240));
   }
   if(m.type==='response.function_call_arguments.done'&&m.name==='frameai_look'){
     choices.push(JSON.parse(m.arguments).mode);void report('look mode '+choices.at(-1));
   }
   if(walking&&m.type==='response.function_call_arguments.done'&&m.name==='frameai_move'){
     const args=JSON.parse(m.arguments);choices.push(args.action);void report('move '+args.action);
   }
   if(walking&&m.type==='conversation.item.input_audio_transcription.completed')void report('synthetic '+m.transcript?.slice(0,100));
   return control.call(this,m);
 };
 await import('/app.mjs');
 await until(()=>$('memoryOn').checked,5000,'memory');
 $('sight').checked=true;$('autoLook').checked=$('curiosity').checked=$('gaze').checked=$('room').checked=$('weather').checked=false;
 if(english){
   if($('language').value!=='en'||$('talk').textContent!=='Talk to your dog')throw Error('English panel');
   $('style').value='C';$('reflect').checked=$('activity').checked=false;
 }
 $('attention').value='0';$('initiative').value='0';
 async function start(){
   $('talk').click();
   await until(()=>$('mic').dataset.live==='1',35000,'startup');
   await wait(600);
 }
 async function speak(n){
  const before=finalReplies;
  ended=firstAudio=undefined;interim=stopped=false;
  const node=ctx.createBufferSource();
  node.buffer=await ctx.decodeAudioData(await (await fetch('/clip/'+n)).arrayBuffer());
  node.connect(dest);node.start();await new Promise(r=>node.onended=r);node.disconnect();
  await until(()=>finalReplies>before&&firstAudio,32000,'reply '+n);
  await report('clip '+n+' VAD to first audio ms '+Math.round(firstAudio-ended));
  await report('clip '+n+' response chars '+replies.at(-1)?.length);
  await until(()=>stopped&&$('cancel').disabled,35000,'end '+n);
  await wait(650);
 }
 await start();
 await until(()=>Number($('viewState').dataset.received)>0,12000,'first image');
 await speak(0);
 if(walking){
   if(!standTrial){
     await until(()=>$('bodyStatus').dataset.looking==='1',14000,'box');
     await speak(2);
   }
   const valid=standTrial?['approach','focus approach','approach focus']:['focus approach'];
   if(!valid.includes(choices.join(' ')))throw Error('wrong tool sequence');
   await until(()=>arrived,14000,'missing walk');
   if(english){
     $('sight').checked=false;$('sight').onchange();
     await speak(7);
     await speak(8);
     const first=session;
     if(!session.visits||session.previous||session.locale!=='en')throw Error('unexpected history');
     const read=async()=>await (await fetch('/memory',{method:'POST',headers:{'Content-Type':'application/json'},
       body:JSON.stringify({id:crypto.randomUUID(),change:{op:'list'}})})).json();
     for(let i=0;i<24&&!(await read()).visit?.text;i++)await wait(500);
     const record=(await read()).visit;
     await report('synthetic visit '+JSON.stringify({text:record?.text,arrived:record?.arrived,noun:record?.noun}));
     if(!record?.at||!record.arrived)throw Error('visit not persisted');
     $('stop').click();await until(()=>!$('talk').disabled,10000,'stop');
     await wait(600);await start();
     if(first===session||session.body?.goal||session.body?.looking||session.previous?.at!==record.at||!session.previous.arrived||
         session.previous.text!==record.text||session.locale!=='en')throw Error('new conversation');
     await report('fresh English session with saved visit, age seconds '+Math.round((Date.now()-record.at)/1000));
     const offset=replies.length;
     await speak(9);
     const recall=replies.slice(offset).join(' ');
     if(!/\b(box|carton|cardboard|crate|package)\b/i.test(recall)||!/(second|minute|moment|just now|a little while|just spoke|just talked)/i.test(recall))
       throw Error('inspect spoken recall');
     if(!record.text&&!record.noun)throw Error('missing event subject');
   }
 }else if(objectTrial){
   if(choices.some(x=>x!=='view'))throw Error('unexpected slow check');
   const expected=handScene?/piano|klaviatur|tangenter|keyboard/i:/kartong|låda|paket|ask\b/i;
   if(!expected.test(replies.at(-1)))throw Error('object not recognized');
   if(/kamera|headset|vad du pekar på|skymmer|flytta undan/i.test(replies.at(-1)))throw Error('spurious directions');
 }else{
   await until(()=>$('bodyStatus').textContent.includes('föremålet'),14000,'box');
   await fetch('/lit',{method:'POST'});
   await speak(2);
   await until(()=>$('bodyStatus').textContent.includes('skärmen'),14000,'TV');
   const count=choices.length;
   await speak(8);
   if(choices.length!==count)throw Error('opinion triggered new image inspection');
   await speak(7);
   if(!choices.includes('person'))throw Error('return');
 }
 await report('utterances '+replies.length+' tools '+choices.join(','));
}catch(e){
 failed=true;await report(String(e).slice(0,120));
}finally{
 if(!$('stop').disabled)$('stop').click();
 await wait(900);await ctx.close();
 await report(failed?'FAIL':'PASS');
}
