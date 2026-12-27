// Standalone Qt + real voice with a fixed test still. No microphone, XR, web,
// personal memory or room capture. Report replies and timing, never pixels.
const $=id=>document.getElementById(id);
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const report=body=>fetch('/result',{method:'POST',body});
async function until(test,ms,label){
  const limit=performance.now()+ms;
  while(!test()){
    if(performance.now()>limit||$('problem').textContent)throw Error(label+' '+$('problem').textContent);
    await wait(50);
  }
}
let passed=false,session,trial;
const ctx=new AudioContext(),dest=ctx.createMediaStreamDestination();
navigator.mediaDevices.getUserMedia=async()=>dest.stream;
try{
  const {Session}=await import('/session.mjs');
  const {control}=Session.prototype;
  Session.prototype.control=function(m){
    session=this;
    const t=trial;
    if(t){
      if(m.type==='input_audio_buffer.speech_stopped'&&!t.first)t.end=performance.now();
      if(m.type==='output_audio_buffer.started'&&t.end){
        t.first??=performance.now();t.starts.push(Math.round(performance.now()-t.end));
      }
      if(m.type==='output_audio_buffer.stopped'&&t.first)t.stopped=true;
      if(['response.output_audio_transcript.done','response.audio_transcript.done'].includes(m.type))t.lines.push(m.transcript);
      if(m.type==='response.function_call_arguments.done')t.calls.push(m.name);
    }
    if(m.type==='error')void report('rtc '+m.error?.code);
    return control.call(this,m);
  };
  await import('/app.mjs');
  await until(()=>$('memoryOn').checked,5000,'mock memory');
  for(const id of ['memoryOn','autoLook','curiosity','gaze','room','weather','activity'])$(id).checked=false;
  $('sight').checked=true;$('recent').checked=withNotes;
  $('attention').value='0';$('initiative').value='0';
  $('talk').click();
  await until(()=>$('mic').textContent==='Mikrofon på',35000,'startup');
  await until(()=>$('viewState').textContent.includes('mottagna'),10000,'image');
  if(withNotes&&!dialog)await until(()=>session.moments?.notes.length,21000,'no reading');
  await report('reading setup '+$('viewState').textContent+' notes '+(session.moments?.notes.length||0));
  async function ask(n){
    const node=ctx.createBufferSource();
    node.buffer=await ctx.decodeAudioData(await (await fetch('/clip/'+n)).arrayBuffer());
    const t=trial={lines:[],calls:[],starts:[]};
    node.connect(dest);node.start();await new Promise(r=>node.onended=r);node.disconnect();
    await until(()=>t.stopped&&t.lines.length&&!session.responding&&!session.playing&&!session.inspection&&!session.waiting&&!session.returns.length,37000,'missing reply');
    await wait(850);
    await report(JSON.stringify({starts:t.starts,calls:t.calls,view:$('viewState').textContent,reply:t.lines.join(' ').slice(0,250)}));
    if(!t.starts.length)throw Error('missing playback');
    trial=null;
  }
  await ask(0);
  if(dialog)await ask(2);
  passed=true;
}catch(e){await report(String(e).slice(0,150))}
finally{
  if(!$('stop').disabled)$('stop').click();
  await wait(850);await ctx.close();
  await report(passed?'PASS':'FAIL');
}
