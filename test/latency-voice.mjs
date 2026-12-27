// Same synthetic utterances in two new sessions. Measure locally from the
// last voiced sample, not the end of the WAV or the service's VAD event.
const $=id=>document.getElementById(id);
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const report=body=>fetch('/result',{method:'POST',body});
async function until(test,ms,label){
  const limit=performance.now()+ms;
  while(!test()){
    if(performance.now()>limit)throw Error(label);
    await wait(35);
  }
}
const ctx=new AudioContext(),dest=ctx.createMediaStreamDestination();
navigator.mediaDevices.getUserMedia=async()=>dest.stream.clone();
let active,session,ok=false;
try{
  const {Session}=await import('/session.mjs');
  const {control,report:event}=Session.prototype;
  Session.prototype.control=function(m){
    session=this;
    if(active){
      const t=active,ms=Math.round(performance.now()-t.zero);
      if(m.type==='input_audio_buffer.speech_started'){
        t.started++;
        if(t.sent===undefined)t.create=undefined;
      }
      if(m.type==='input_audio_buffer.speech_stopped')t.vad=ms;
      if(m.type==='response.created')t.create??=ms;
      if(m.type==='output_audio_buffer.started')t.sent??=ms;
      if(m.type==='output_audio_buffer.stopped')t.stopped=true;
      if(m.type==='response.function_call_arguments.done')t.calls.push(m.name);
      if(m.type==='response.done')t.imageTokens=m.response?.usage?.input_token_details?.image_tokens;
      if(t.index===3&&['response.output_audio_transcript.done','response.audio_transcript.done'].includes(m.type))
        t.colour=/grön/i.test(m.transcript);
      if(m.type==='error')t.error=m.error?.code;
    }
    return control.call(this,m);
  };
  Session.prototype.report=function(e){
    if(e.type==='ready')void report(JSON.stringify({model:e.model,detection:e.detection}));
    event.call(this,e);
    if(e.type==='track'){
      const input=ctx.createMediaStreamSource(e.stream);
      const detector=ctx.createAnalyser();
      detector.fftSize=1024;
      input.connect(detector);
      const samples=new Float32Array(detector.fftSize);
      const timer=setInterval(()=>{
        if(this.closed){clearInterval(timer);input.disconnect();return}
        if(!active||active.audio!==undefined)return;
        detector.getFloatTimeDomainData(samples);
        if(samples.some(x=>Math.abs(x)>.02))active.audio=Math.round(performance.now()-active.zero);
      },10);
    }
  };
  await ctx.resume();
  await import('/app.mjs');
  await until(()=>$('memoryOn').checked,5000,'mock memory');
  const clips=[];
  for(const n of [0,2,7,8]){
    const buffer=await ctx.decodeAudioData(await (await fetch('/clip/'+n)).arrayBuffer());
    const data=buffer.getChannelData(0);
    let last=data.length-1;
    while(last>0&&Math.abs(data[last])<.018)last--;
    if(!last)throw Error('silent fixture');
    clips.push({buffer,ms:last*1000/buffer.sampleRate});
  }
  for(const sight of [false,true]){
    for(const id of ['autoSwap','memoryOn','autoLook','curiosity','gaze','room','weather','reflect','activity','explore'])$(id).checked=false;
    $('recent').checked=$('sight').checked=sight;
    $('initiative').value='0';$('attention').value='0';
    $('talk').click();
    await until(()=>$('mic').dataset.live==='1',35000,'startup');
    if(session.dog.sight!==sight||session.dog.style!=='D'||session.pace!=='quick')throw Error('settings');
    if(sight)await until(()=>Number($('viewState').dataset.received)>0,9500,'no image');
    await wait(650);
    for(const [index,clip] of clips.entries()){
      if(index===3&&!sight)break;
      const node=ctx.createBufferSource();
      node.buffer=clip.buffer;node.connect(dest);
      const t=active={sight,index,started:0,calls:[],zero:performance.now()+clip.ms};
      node.start();await new Promise(r=>node.onended=r);node.disconnect();
      try{
        await until(()=>t.stopped&&t.audio!==undefined&&!session.responding&&!session.playing,18500,'no audio');
      }finally{
        active=null;
        const {zero,...record}=t;
        if(t.create!==undefined&&t.sent!==undefined)record.wait=t.sent-t.create;
        const stats=await session.pc.getStats();
        for(const s of stats.values()){
          if(s.type==='candidate-pair'&&s.nominated&&s.state==='succeeded')record.rtt=Math.round(1000*s.currentRoundTripTime);
          if(s.type==='inbound-rtp'&&s.kind==='audio'){record.lost=s.packetsLost;record.jitter=Math.round(1000*s.jitter)}
        }
        record.views=Number($('viewState').dataset.received)||0;
        await report(JSON.stringify(record));
      }
      await wait(650);
    }
    $('stop').click();await until(()=>!$('talk').disabled,6500,'stop');await wait(1400);
  }
  ok=true;
}catch(e){await report(String(e).slice(0,125))}
finally{
  if(!$('stop').disabled)$('stop').click();
  await wait(750);await ctx.close();
  await report(ok?'PASS':'FAIL');
}
