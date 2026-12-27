// Offscreen. Only synthetic speech, a changing colour chart and temporary fictitious notes.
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
let red=false,session,failed=false,heard=[],effects=[],initiative=0,seen=0,delays=[],starts=0;
window.fetch=async(path,...args)=>{
  const response=await original(path,...args);
  if(path!=='/sight'||!response.ok)return response;
  const canvas=document.createElement('canvas');
  canvas.width=720;canvas.height=420;
  const g=canvas.getContext('2d');g.fillStyle='#00dd00';g.fillRect(0,0,720,420);
  if(red){g.fillStyle='#ff0000';g.fillRect(90,40,540,340)}
  return new Response(await new Promise(ok=>canvas.toBlob(ok,'image/jpeg')));
};
try{
 const {Session}=await import('/session.mjs');

 const {control,send,report:dispatch}=Session.prototype;
 Session.prototype.report=function(e){
   if(e.type==='reaction')effects.push(e);
   return dispatch.call(this,e);
 };
 Session.prototype.send=function(m){
   if(m.event_id?.startsWith('companion_idle_'))initiative++;
   if(m.event_id?.startsWith('frameai_view_'))seen++;
   if(m.type==='conversation.item.create'&&m.item.type==='function_call_output'){
     const ms=m.item.output.match(/efter (\d+) ms/);
     if(ms)delays.push(Number(ms[1]));
   }
   return send.call(this,m);
 };
 Session.prototype.control=function(m){
   session=this;
   if(['response.output_audio_transcript.done','response.audio_transcript.done'].includes(m.type)&&!this.quietReply)heard.push(m.transcript);
   if(m.type==='output_audio_buffer.started'&&!this.quietReply)starts++;
   if(m.type==='response.function_call_arguments.done')void report('tool '+m.name);
   if(m.type==='error')void report('rtc '+m.error?.code);
   return control.call(this,m);
 };
 await import('/app.mjs');
 $('attention').value='0';$('talk').click();
 await until(()=>$('mic').textContent==='Mikrofon på',35000,'startup');
 await until(()=>seen>0,10000,'image');
 const play=async n=>{
   const node=ctx.createBufferSource();
   node.buffer=await ctx.decodeAudioData(await (await fetch('/clip/'+n)).arrayBuffer());
   node.connect(dest);node.start();await new Promise(r=>node.onended=r);node.disconnect();
 };
 const ended=()=>!session.deferred&&!session.speaking&&!session.responding&&!session.playing&&!session.motion&&!session.busy();
 await play(0);
 await until(()=>effects.length>0,8500,'no growl');
 await wait(1650);
 await report('local growl '+effects[0].played+' recording '+effects[0].sampled+' spoken starts '+starts);
 if(!effects[0].played||effects[0].sound!=='growl'||starts)throw Error('wrong sound');
 await play(2);
 await until(()=>$('bodyStatus').dataset.pose==='9',14000,'come');
 await wait(1300);await until(ended,16000,'come reply');await wait(700);
 red=true;const snapshot=seen;
 const mark=heard.length;
 await play(7);
 await until(()=>heard.length>mark&&ended(),22000,'colour');
 await wait(1800);await until(ended,15000,'color checkout');
 const fresh=/röd/i.test(heard.slice(mark).join(' '));
 await report('new frames '+(seen-snapshot)+' red '+fresh+' elapsed ms '+delays.join(','));
 const mark2=heard.length;
 await play(8);
 await until(()=>heard.length>mark2&&ended(),22000,'clue');
 await wait(1800);await until(ended,15000,'clue checkout');
 const answer=heard.slice(mark2).join(' ');
 const guess=/ragnaro/i.test(answer);
 const swedish=/\b(jag|du|det|nog|gissar|eldens|klart|hammare|låter|tänker|kan|måste|som|ju)\b|är/i.test(answer);
 await report('clue guess '+guess+' Swedish '+swedish);
 $('attention').value='3';
 await until(()=>initiative>0,39000,'no spontaneous prompt');
 await until(()=>session.playing||session.responding,10000,'no initiative reply');
 await report('initiated '+initiative);
 if(!fresh||!swedish||!guess)throw Error('integration');
}catch(e){
 failed=true;await report(String(e).slice(0,180));
}finally{
 if(!$('stop').disabled)$('stop').click();
 await wait(800);
 await ctx.close();
 await report(failed?'FAIL':'PASS');
}
