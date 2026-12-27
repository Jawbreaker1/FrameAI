// Offscreen. Only synthetic speech, flat green pixels and temporary fictitious notes.
const $=id=>document.getElementById(id);
const report=body=>fetch('/result',{method:'POST',body});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function until(test,ms,label){
 const limit=performance.now()+ms;
 while(!test()){
  if(performance.now()>limit||$('problem').textContent)throw Error(label+' '+$('problem').textContent);
  await wait(70);
 }
}
const ctx=new AudioContext();let dest=ctx.createMediaStreamDestination();
navigator.mediaDevices.getUserMedia=async()=>dest.stream;
const original=window.fetch;
let sent=0,stills=0,transcripts=0,replies=[],calls=[],failed=false;
window.fetch=async(path,...args)=>{
  const response=await original(path,...args);
  if(path!=='/sight'||!response.ok)return response;
  const canvas=document.createElement('canvas');
  canvas.width=720;canvas.height=420;
  const g=canvas.getContext('2d');g.fillStyle='#00dd00';g.fillRect(0,0,720,420);
  return new Response(await new Promise(ok=>canvas.toBlob(ok,'image/jpeg')));
};
try{
 const {Session}=await import('/session.mjs');
 const {control,send,heard}=Session.prototype;
 const configure=Session.prototype.configure;
 Session.prototype.configure=function(...args){
   void report('input memory '+this.memories?.length+' sports '+/hockey/i.test(JSON.stringify(this.memories)));
   return configure.apply(this,args);
 };
 Session.prototype.heard=function(...args){transcripts++;return heard.apply(this,args)};
 Session.prototype.control=function(m){
   if(['response.output_audio_transcript.done','response.audio_transcript.done'].includes(m.type))replies.push(m.transcript);
   if(m.type==='response.function_call_arguments.done'){
     calls.push(m.name);
     void report('call '+m.name);
   }
   if((m.type==='conversation.item.created'||m.type==='conversation.item.added')&&m.item?.id?.startsWith('frameai_view_'))stills++;
   if(m.type==='error')void report('rtc '+m.error?.code+' '+m.error?.param+' '+(m.error?.event_id?.startsWith('frameai_view_')?'image':'other'));
   return control.call(this,m);
 };
 Session.prototype.send=function(m){
   if(m.event_id?.startsWith('frameai_view_'))sent++;
   return send.call(this,m);
 };
 await import('/app.mjs');
 await until(()=>$('memoryOn').checked,5000,'memory');
 $('talk').click();
 await until(()=>$('mic').textContent==='Mikrofon på',35000,'startup');
 await until(()=>sent>0,10000,'image '+$('viewState').textContent);
 await wait(600);
 async function speak(n){
  const before=replies.length;
  const node=ctx.createBufferSource();
  node.buffer=await ctx.decodeAudioData(await (await fetch('/clip/'+n)).arrayBuffer());
  node.connect(dest);node.start();await new Promise(r=>node.onended=r);node.disconnect();
  await until(()=>replies.length>before,22000,'reply '+n);
  await until(()=>$('cancel').disabled,15000,'end '+n);
  await wait(700);
 }
 await speak(0);
 const lying=$('bodyStatus').dataset.pose==='5';
 await speak(2);
 await until(()=>/^2 minnen/.test($('memoryInfo').textContent),7000,'no saved note');
 $('stop').click();
 await until(()=>!$('talk').disabled,7500,'stop');
 dest=ctx.createMediaStreamDestination();
 $('sight').checked=false;
 const before=sent;
 $('talk').click();
 await until(()=>$('mic').textContent==='Mikrofon på',35000,'restart');
 const offset=replies.length;
 await speak(7);
 const restored=/hockey/i.test(replies.slice(offset).join(' '));
 if(!restored)await report('synthetic memory was not voiced');
 if(sent!==before)throw Error('disabled vision');
 const standing=$('bodyStatus').dataset.pose==='1';
 const green=/grön|green/i.test(replies.join(' '));
 const recall=/kann|tekärl/i.test(replies.join(' '));
 const note=$('memoryInfo').textContent.startsWith('2 ');
 await report(JSON.stringify({sent,stills,green,lying,standing,transcripts,recall,note,restored}));
 if(!green||!lying||!standing||!recall||!note||!restored)throw Error('integration');
}catch(e){
 failed=true;await report(String(e).slice(0,180));
}finally{
 if(!$('stop').disabled)$('stop').click();
 await wait(800);
 await ctx.close();
 await report(failed?'FAIL':'PASS');
}
