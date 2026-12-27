// Offscreen. No sensors. Only artificial speech, fake poses and temporary notes.
const $=id=>document.getElementById(id);
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const report=body=>fetch('/result',{method:'POST',body});
async function until(test,ms,label){
  const limit=performance.now()+ms;
  while(!test()){
    if(performance.now()>limit||$('problem').textContent)throw Error(label);
    await wait(50);
  }
}
const ctx=new AudioContext(),dest=ctx.createMediaStreamDestination();
navigator.mediaDevices.getUserMedia=async()=>dest.stream;
let passed=false,session,trial;
try{
  const {Session}=await import('/session.mjs');
  const {control,send,report:event}=Session.prototype;
  const extreme=typeof extremeLocale!=='undefined';
  const reflect=typeof reflectionTrial!=='undefined'&&reflectionTrial;
  let seeds=0,accepted=0,deleted=0,errors=0;
  if(reflect){
    // Measure audio arriving on the remote WebRTC track, not local playback.
    Session.prototype.report=function(e){
      event.call(this,e);
      if(e.type!=='track')return;
      const src=ctx.createMediaStreamSource(e.stream),meter=ctx.createAnalyser();
      meter.fftSize=1024;src.connect(meter);
      const samples=new Float32Array(meter.fftSize);
      const timer=setInterval(()=>{
        if(this.closed||this.outputStream!==e.stream){clearInterval(timer);src.disconnect();return}
        if(!trial||trial.audioMs!=null||!trial.zero)return;
        meter.getFloatTimeDomainData(samples);
        if(samples.some(x=>Math.abs(x)>.02))trial.audioMs=Math.round(performance.now()-trial.zero);
      },10);
    };
    const {Conversation}=await import('/reflection.mjs');
    const receive=Conversation.prototype.receive;
    Conversation.prototype.receive=function(event){
      const pending=this.pending;
      receive.call(this,event);
      void report(JSON.stringify({reflection:event.turn,accepted:!!this.note,
        ms:pending?Math.round(this.now()-pending.at):null,completed:this.rows.filter(r=>r.dog).length}));
    };
  }
  Session.prototype.send=function(m){
    if(reflect&&m.item?.id?.startsWith('frameai_angle_'))seeds++;
    if(reflect&&m.type==='conversation.item.delete'&&m.item_id?.startsWith('frameai_angle_'))deleted++;
    if(m.item?.type==='function_call_output'){
      void report('synthetic action outcome '+m.item.output?.slice(0,68)+' text ready '+this.parts?.map(p=>p.text||'missing').join('|'));
    }
    return send.call(this,m);
  };
  Session.prototype.control=function(m){
    session=this;
    if(reflect&&['conversation.item.created','conversation.item.added'].includes(m.type)&&m.item?.id?.startsWith('frameai_angle_'))accepted++;
    if(reflect&&m.type==='error')errors++;
    if(trial){
      const t=trial;
      if(m.type==='input_audio_buffer.speech_stopped'&&!t.first)t.end=performance.now();
      if(m.type==='output_audio_buffer.started'&&!t.first&&t.end){
        t.first=performance.now();t.pending=!!this.conversation?.pending;t.pose=this.body?.pose;t.toy=this.body?.toy;
      }
      if(m.type==='output_audio_buffer.stopped'&&t.first)t.stopped=true;
      if(m.type==='response.function_call_arguments.done'&&['frameai_move','frameai_toy'].includes(m.name))
        t.calls.push(m.name+'/'+JSON.parse(m.arguments).action);
      if(m.type==='response.function_call_arguments.done'&&m.name==='frameai_toy')void report('synthetic toy '+m.arguments);
      if(m.type==='conversation.item.input_audio_transcription.completed')void report('synthetic '+m.transcript?.slice(0,100));
      if(['response.output_audio_transcript.done','response.audio_transcript.done'].includes(m.type))t.lines.push(m.transcript);
      if(m.type==='error')void report('rtc '+m.error?.code);
    }
    return control.call(this,m);
  };
  await import('/app.mjs');
  await until(()=>$('memoryOn').checked,5000,'mock memory');
  for(const id of ['sight','memoryOn','autoLook','curiosity','gaze','room','weather'])$(id).checked=false;
  $('attention').value='0';$('initiative').value='0';$('style').value=extreme?'D':'C';
  if(extreme||reflect)$('activity').checked=false;
  if(reflect){$('sight').checked=reflectionView;$('reflect').checked=true;$('style').value='D';await ctx.resume()}
  $('talk').click();
  await until(()=>$('mic').dataset.live==='1',35000,'startup');
  await until(()=>session?.body?.toy===5&&session.body.pose===1,5000,'initial pose');
  if(reflect&&reflectionView)await until(()=>Number($('viewState').dataset.received)>0,9500,'no synthetic image');
  await wait(450);
  async function speak(n){
    const t=trial={calls:[],lines:[]};
    const node=ctx.createBufferSource();
    node.buffer=await ctx.decodeAudioData(await (await fetch('/clip/'+n)).arrayBuffer());
    node.connect(dest);
    if(reflect){
      const samples=node.buffer.getChannelData(0);
      let last=samples.length-1;
      while(last>0&&Math.abs(samples[last])<.018)last--;
      if(!last)throw Error('silent fixture');
      t.zero=performance.now()+last*1000/node.buffer.sampleRate;
    }
    node.start();await new Promise(r=>node.onended=r);node.disconnect();
    if(reflect){
      await until(()=>t.first&&t.audioMs!=null,22000,'missing audio '+n);
      await report(JSON.stringify({started:n,vadMs:Math.round(t.first-t.end),receivedMs:t.audioMs,reflectionPending:t.pending}));
    }
    await until(()=>t.stopped&&t.lines.length&&!session.responding&&!session.playing,reflect?45000:22000,'unfinished reply '+n);
    await wait(500);
    if(reflect&&!Number.isFinite(t.audioMs))throw Error('missing received audio');
    await report(JSON.stringify({n,ms:Math.round(t.first-t.end),audioMs:t.audioMs,reflectionPending:t.pending,views:Number($('viewState').dataset.received)||0,poseAtSpeech:t.pose,toyAtSpeech:t.toy,calls:t.calls,reply:t.lines.join(' ').slice(0,320)}));
    return t;
  }
  if(extreme){
    if(session.dog.style!=='D'||session.locale!==extremeLocale||session.dog.memory||session.dog.sight||
       $('style').selectedOptions[0].textContent!==(extremeLocale==='en'?'Extreme':'Extrem'))throw Error('wrong style or settings');
    for(const n of [0,2,7]){
      const t=await speak(n);
      if(!t.lines.join('').trim()||t.calls.some(c=>c!=='frameai_move/status'))throw Error('unexpected action or blank reply');
    }
  }else if(reflect){
    for(const n of [0,2,7]){
      await speak(n);
      await until(()=>!session.conversation?.pending,16500,'reflection pending');
      await wait(1250);
    }
    await report(JSON.stringify({seeds,accepted,deleted,errors,heard:session.conversation?.rows.length}));
    if(!seeds||!accepted||!deleted||errors)throw Error('reflection unavailable');
  }else{
  const banter=await speak(0);
  if(banter.calls.some(c=>c!=='frameai_move/status')||session.body.toy!==5)throw Error('banter triggered action');
  const lie=await speak(2);
  if(!lie.calls.includes('frameai_move/lie')||lie.calls.some(c=>c.startsWith('frameai_toy/'))||lie.toy!==5)throw Error('wrong subject');
  await until(()=>session.body.pose===5&&!session.motion,8000,'lie not confirmed');
  if(session.body.toy!==5||lie.pose!==6)throw Error('lost toy or speech waited for pose');
  const release=await speak(7);
  if(!release.calls.includes('frameai_toy/drop_toy')||session.body.pose!==5||session.body.toy!==6)throw Error('toy release failed');
  const retrieve=await speak(9);
  if(!retrieve.calls.includes('frameai_toy/fetch_toy')||session.body.toy!==5)throw Error('floor recall failed');
  const comfort=await speak(8);
  if(!comfort.lines.join('').trim())throw Error('no reply to friend');
  }
  passed=true;
}catch(e){await report(String(e).slice(0,140))}
finally{
  if(!$('stop').disabled)$('stop').click();
  await wait(850);await ctx.close();
  await report(passed?'PASS':'FAIL');
}
