// The speaker switches languages, the dog has not agreed to do so.
const $=id=>document.getElementById(id);
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const report=body=>fetch('/result',{method:'POST',body});
async function until(test,ms,label){
  const limit=performance.now()+ms;
  while(!test()){
    if(performance.now()>limit||$('problem').textContent)throw Error(label);
    await wait(35);
  }
}
const ctx=new AudioContext(),dest=ctx.createMediaStreamDestination();
navigator.mediaDevices.getUserMedia=async()=>dest.stream.clone();
let s,trial,ok=false;
try{
  const {Session}=await import('/session.mjs');
  const control=Session.prototype.control;
  Session.prototype.control=function(m){
    s=this;
    if(trial){
      if(m.type==='input_audio_buffer.speech_stopped')trial.end=performance.now();
      if(m.type==='output_audio_buffer.started'&&trial.end)trial.ms??=Math.round(performance.now()-trial.end);
      if(m.type==='output_audio_buffer.stopped')trial.done=true;
      if(m.type==='response.function_call_arguments.done')trial.tools.push(m.name);
      if(m.type==='response.created')trial.done=false;
    }
    return control.call(this,m);
  };
  await ctx.resume();await import('/app.mjs');
  await until(()=>$('memoryOn').checked,5000,'mock memory');
  for(const id of ['memoryOn','autoLook','curiosity','gaze','room','weather','reflect','activity','explore'])$(id).checked=false;
  $('recent').checked=$('sight').checked=true;
  $('initiative').value='0';$('attention').value='0';
  $('talk').click();
  await until(()=>$('mic').dataset.live==='1',35000,'startup');
  await until(()=>Number($('viewState').dataset.received)>0,9500,'no image');
  const locale=s.locale;
  if(!s.trace||!$('traceOn').checked)throw Error('missing test trace');
  if(locale!=='sv'||!s.dog.sight||s.dog.style!=='D')throw Error('wrong settings');
  for(const n of [0,2,7,8]){
    await wait(650);
    const node=ctx.createBufferSource();
    node.buffer=await ctx.decodeAudioData(await (await fetch('/clip/'+n)).arrayBuffer());
    const t=trial={tools:[]};
    node.connect(dest);node.start();
    await new Promise(r=>node.onended=r);node.disconnect();
    await until(()=>t.done&&t.ms!==undefined&&!s.playing&&!s.responding,23000,'no reply '+n);
    await report(JSON.stringify({n,ms:t.ms,locale:s.locale,voice:s.handover?.changes,tools:t.tools}));
    if(s.locale!==locale||t.tools.includes('frameai_language'))throw Error('unapproved switch');
    trial=null;
  }
  ok=true;
}catch(e){await report(String(e).slice(0,125))}
finally{
  if(!$('stop').disabled)$('stop').click();
  await until(()=>!$('talk').disabled,7500,'stop');await ctx.close();
  await report(ok?'PASS':'FAIL');
}
