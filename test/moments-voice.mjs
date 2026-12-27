// Test real Qt/WebRTC against an ephemeral synthetic source. No microphone or XR.
const motion=typeof motionTrial!=='undefined'&&motionTrial;
const shared=typeof together!=='undefined'&&together;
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
let passed=false,session,trial,strips=0,images=0;
try{
  const {Session}=await import('/session.mjs');
  const {control,send,observed}=Session.prototype;
  if(motion)Session.prototype.observed=function(e){
    if(trial)void report(JSON.stringify({step:'evidence',mode:trial.mode,ms:Math.round(performance.now()-trial.end),
      matched:e.job===this.inspection,payload:!!e.summary,playing:this.playing,responding:this.responding}));
    return observed.call(this,e);
  };
  Session.prototype.send=function(m){
    if(motion&&trial&&m.type==='response.create'&&m.event_id?.startsWith('return_')){
      trial.final=!m.event_id.startsWith('return_preview_');
      if(trial.final&&this.waiting?.comparison){
        try{
          const {change,horizontal}=JSON.parse(this.waiting.summary);
          trial.change=change;trial.horizontal=horizontal;
          void report(JSON.stringify({step:'answer requested',change,horizontal}));
        }catch{}
      }
    }
    if(m.item?.content?.some(x=>x.type==='input_image')){
      if(m.item.id?.startsWith('frameai_context_')){
        strips++;
        void report('Past view, ages ms '+m.item.content[0].text.match(/\[[\d,]+\]/)?.[0]);
      }
      else images++;
    }
    return send.call(this,m);
  };
  Session.prototype.control=function(m){
    session=this;
    if(trial){
      const t=trial;
      if(m.type==='input_audio_buffer.speech_stopped'&&!t.first)t.end=performance.now();
      if(motion&&m.type==='conversation.item.input_audio_transcription.completed')
        void report(JSON.stringify({synthetic:m.transcript?.slice(0,120)}));
      if(m.type==='output_audio_buffer.started'&&t.end){
        t.stopped=false;
        t.first??=performance.now();
        if(t.final)t.answer=performance.now();
      }
      if(motion&&m.type==='response.function_call_arguments.done'&&m.name==='frameai_look'){
        const {mode,hint}=JSON.parse(m.arguments);
        t.mode=mode;t.hint=hint;
      }
      if(m.type==='output_audio_buffer.stopped'&&t.first)t.stopped=true;
      if(['response.output_audio_transcript.done','response.audio_transcript.done'].includes(m.type)){
        t.lines.push(m.transcript);
        if(motion)void report(JSON.stringify({final:t.final,change:t.change,horizontal:t.horizontal,said:m.transcript?.slice(0,320)}));
      }
      if(m.type==='response.function_call_arguments.done'&&m.name==='frameai_recall')t.recall++;
      if(motion&&m.type==='response.done')void report(JSON.stringify({step:'response',status:m.response?.status,
        output:m.response?.output?.map(v=>v.type),mode:t.mode,final:t.final}));
      if(m.type==='error')void report('rtc '+m.error?.code);
    }
    return control.call(this,m);
  };
  await import('/app.mjs');
  await until(()=>$('memoryOn').checked,5000,'mock memory');
  for(const id of ['memoryOn','autoLook','curiosity','gaze','room','weather'])$(id).checked=false;
  $('sight').checked=$('recent').checked=true;
  $('attention').value='0';$('initiative').value='0';$('style').value='C';
  if(shared){$('curiosity').checked=true;$('initiative').value='2';$('attention').value='1'}
  $('talk').click();
  await until(()=>$('mic').textContent==='Mikrofon på',35000,'startup');
  await until(()=>$('viewState').textContent.includes('mottagna'),10000,'image');
  const audio=[];
  for(const n of (motion?[0,2,7,8]:[0,2,7]))audio[n]=await ctx.decodeAudioData(await (await fetch('/clip/'+n)).arrayBuffer());
  async function speak(n){
    const t=trial={lines:[],recall:0};
    const node=ctx.createBufferSource();
    node.buffer=audio[n];node.connect(dest);node.start();await new Promise(r=>node.onended=r);node.disconnect();
    try{
      await until(()=>t.stopped&&t.lines.length&&!session.responding&&!session.playing&&
        (!motion||t.mode!=='compare'||t.answer),motion?32000:22000,'missing reply '+n);
    }catch(error){
      if(motion)await report(JSON.stringify({n,mode:t.mode,hint:t.hint,final:t.final,answer:!!t.answer,ended:t.stopped,
        speaking:session.speaking,playing:session.playing,responding:session.responding,inspection:!!session.inspection,
        queued:session.returns.length,waiting:!!session.waiting,busy:session.busy?.()}));
      throw error;
    }
    await wait(380);
    await report(JSON.stringify({n,ms:Math.round(t.first-t.end),mode:t.mode,hint:t.hint,answerMs:t.answer&&Math.round(t.answer-t.end),recall:t.recall,strips,images,notes:session.moments?.notes.length,reply:motion?undefined:t.lines.join(' ').slice(0,200)}));
    return t.lines.join(' ');
  }
  if(motion){
    await speak(0);
    await speak(2);
    const first=trial;
    await fetch('/lit',{method:'POST'});
    await wait(300);
    await speak(7);
    const moved=trial;
    await speak(8); // The requested toy was never present.
    if(first.mode!=='compare'||moved.mode!=='compare')throw Error('missing motion check');
    if(first.change!=='no_clear_shift'||moved.horizontal!=='right')throw Error('unexpected movement evidence');
    if(trial.change==='apparent'||trial.change==='no_clear_shift')throw Error('nonexistent target');
  }else if(shared){
    await until(()=>session.moments?.notes.length,18000,'missing shared subject');
    await report('shared title '+session.moments.notes.at(-1).subject);
    await speak(0);
    const busy=async()=>(await (await fetch('/busy')).text())==='true';
    const limit=performance.now()+24000;
    while(!await busy()){if(performance.now()>limit)throw Error('missing background search');await wait(300)}
    await speak(2);
    await report('background still running after answer '+await busy());
    await until(()=>session.moments.items.has('facts'),90000,'silent context missing');
    await wait(900);
    if(session.responding||session.playing)throw Error('spoke on result');
    await report('silent facts received');
    await speak(7);
  }else{
  await fetch('/lit',{method:'POST'});
  await wait(1800);
  const former=await speak(0);
  const now=await speak(2);
  const chat=await speak(7);
  if(!strips||!images)throw Error('missing history');
  if(!/piano|klav|keyboard|tangent/i.test(former))throw Error('past not recognized');
  if(!/grön/i.test(now))throw Error('current not recognized');
  if(!chat.length)throw Error('silent');
  }
  $('sight').checked=false;$('sight').onchange();
  if(session.moments.items.size||session.moments.notes.length)throw Error('retained');
  passed=true;
}catch(e){await report(String(e).slice(0,140))}
finally{
  if(!$('stop').disabled)$('stop').click();
  await wait(850);await ctx.close();
  await report(passed?'PASS':'FAIL');
}
