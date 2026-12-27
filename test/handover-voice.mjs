// Real Codex/RTC, generated speech, no sensors. Only age the latency samples.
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
let s,trial,ok=false,overlap=false,count=0,unexpected=0;
try{
  const {Session}=await import('/session.mjs');
  const {control,report:event}=Session.prototype;
  Session.prototype.control=function(m){
    s=this;
    if(trial&&m.type==='conversation.item.input_audio_transcription.completed')trial.heard.push(m.transcript||'');
    if(trial&&m.type==='response.created'){trial.done=false;trial.text=''}
    if(trial&&m.type==='response.done'){
      trial.images=m.response?.usage?.input_token_details?.image_tokens;
      if(m.response?.status==='cancelled')trial.text='';
    }
    if(m.type==='output_audio_buffer.started'){
      if(!trial)unexpected++;
      else{
        trial.begun++;
        if(trial.force&&s.handover.speed.end!=null)s.handover.speed.end=performance.now()-3200;
      }
    }
    if(trial&&m.type==='output_audio_buffer.stopped')trial.done=true;
    if(trial&&['response.output_audio_transcript.done','response.audio_transcript.done'].includes(m.type))trial.text=m.transcript;
    return control.call(this,m);
  };
  Session.prototype.report=function(e){
    event.call(this,e);
    if(e.type==='handover')void report('handover '+e.state+' '+e.changes);
    if(e.type==='dogReady')count++;
    if(e.type==='track'){
      const input=ctx.createMediaStreamSource(e.stream),detector=ctx.createAnalyser();
      detector.fftSize=1024;
      input.connect(detector);
      const samples=new Float32Array(detector.fftSize);
      const meter=setInterval(()=>{
        if(this.closed||this.outputStream!==e.stream){clearInterval(meter);input.disconnect();return}
        if(!trial||trial.audio!==undefined)return;
        detector.getFloatTimeDomainData(samples);
        if(samples.some(x=>Math.abs(x)>.02))trial.audio=Math.round(performance.now()-trial.zero);
      },10);
    }
  };
  await ctx.resume();await import('/app.mjs');
  await until(()=>$('memoryOn').checked,5000,'mock memory');
  for(const id of ['memoryOn','autoLook','curiosity','gaze','room','weather','reflect','activity','explore'])$(id).checked=false;
  $('recent').checked=$('sight').checked=withView;
  $('initiative').value='0';$('attention').value='0';
  if(!$('autoSwap').checked)throw Error('disabled');
  const clips={};
  for(const n of [0,2,7,8,9])clips[n]=await ctx.decodeAudioData(await (await fetch('/clip/'+n)).arrayBuffer());
  $('talk').click();
  await until(()=>$('mic').dataset.live==='1',35000,'startup');
  const views=()=>Number($('viewState').dataset.received)||0;
  if(s.filter!=='off')throw Error('primary filter '+s.filter);
  if(withView)await until(()=>views()>0,9500,'no synthetic image');
  await wait(550);
  const old=s.pc,id=s.id,voice=s.senderTrack,watch=s.handover;
  let before;
  const reset=s.resetView;
  if(withView)s.resetView=()=>{before=views();reset()};
  const timer=setInterval(()=>{
    if(watch.spare?.track?.enabled||voice.enabled&&s.senderTrack!==voice&&s.senderTrack.enabled)overlap=true;
  },10);
  async function ask(n,force=false){
    const t=trial={text:'',heard:[],begun:0,force};
    const node=ctx.createBufferSource();
    node.buffer=clips[n];node.connect(dest);
    const data=node.buffer.getChannelData(0);
    let last=data.length-1;
    while(last>0&&Math.abs(data[last])<.018)last--;
    if(!last)throw Error('silent fixture');
    t.zero=performance.now()+last*1000/node.buffer.sampleRate;node.start();
    await new Promise(r=>node.onended=r);node.disconnect();
    await until(()=>t.done&&t.text&&t.audio!==undefined&&!s.playing&&!s.responding,23000,'no reply '+n);
    await report(JSON.stringify({fixture:n,responses:t.begun,rows:watch.dialogue.rows.length,audioMs:t.audio,views:views()}));
    if(t.begun!==1)throw Error('extra reply '+n);
    trial=null;
    return t;
  }
  await ask(0,true);
  await wait(550);
  if(watch.attempts)throw Error('early rotation');
  await ask(2,true);
  if(!watch.spare||watch.spare.track.enabled)throw Error('standby not silent');
  // Continue speaking on the original connection during warm-up.
  await wait(200);await ask(7);
  if(s.pc!==old)throw Error('switched over speech');
  await until(()=>watch.changes===1||!watch.spare&&!watch.retiring,45000,'switch timeout');
  clearInterval(timer);
  if(s.pc===old||watch.changes!==1||count!==1||s.id!==id||old.connectionState!=='closed'||
     voice.readyState!=='ended'||!s.senderTrack.enabled||overlap)throw Error('switch failed');
  if(s.filter!=='off')throw Error('replacement filter '+s.filter);
  if(withView)await until(()=>before!==undefined&&views()>before,5500,'no vision after handover');
  await wait(380);
  // A different speaker on the fresh connection exposed fragmented ASR.
  await ask(9);
  await wait(650);
  const final=await ask(8);
  const heard=final.heard.join(' ');
  const understood=/hemlig/i.test(heard)&&/färg/i.test(heard);
  const recalled=/ananas/i.test(final.text)&&/lila/i.test(final.text);
  await report(JSON.stringify({understood,recalled,filter:s.filter,overlap,unexpected,bodyStarts:count,voiceChanges:watch.changes,imageTokens:final.images}));
  if(!understood||!recalled||unexpected||final.begun!==1)throw Error('context or duplicate audio');
  ok=true;
}catch(e){await report(String(e).slice(0,125))}
finally{
  if(!$('stop').disabled)$('stop').click();
  await wait(850);await ctx.close();
  await report(ok?'PASS':'FAIL');
}
