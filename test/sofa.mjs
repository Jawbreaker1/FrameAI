// On-device Qt/SteamVR test. No physical input, recording, camera, tracking or audible output.
const report=body=>fetch('/result',{method:'POST',body});
const $=id=>document.getElementById(id);
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const quiet=document.body.dataset.onlyQuiet==='true';
let requests=0,ctx,dest,error;
const until=async(test,timeout,name)=>{
  const deadline=performance.now()+timeout;
  while(!test()){
    if(performance.now()>deadline||$('problem').textContent)throw Error(name+' '+$('problem').textContent);
    await wait(50);
  }
};
try{
  navigator.mediaDevices.getUserMedia=async()=>{
    requests++;
    throw Error('microphone forbidden');
  };
  if(!quiet){
    ctx=new AudioContext();
    dest=ctx.createMediaStreamDestination();
    navigator.mediaDevices.getUserMedia=async()=>{
      requests++;
      return dest.stream;
    };
  }
  // Report configuration order only. Do not copy speech, SDP or provider session IDs.
  const {Session}=await import('/session.mjs');
  const control=Session.prototype.control;
  const start=performance.now();
  Session.prototype.control=function(m){
    if(['session.created','session.updated'].includes(m.type)){
      const tools=m.session?.tools;
      const config=Array.isArray(tools)?tools.map(t=>t.name==='frameai_ram'?'ram':t.name==='handoff'?'handoff':'other').join(','):'unspecified';
      void report(m.type+' at '+Math.round(performance.now()-start)+'ms tools='+config);
    }
    return control.call(this,m);
  };
  await import('/app.mjs');
  if($('sofa').hidden||requests||$('gaze').checked)throw Error('initial settings');
  $('mode').value='quick';$('sight').checked=false;
  $(quiet?'quiet':'talk').click();
  await until(()=>!$('center').disabled,45000,'OpenXR startup');
  $('center').click();
  if(quiet){
    await until(()=>$('state').textContent==='Tyst sällskap',4000,'quiet');
    if(requests||$('mic').textContent!=='Mikrofon av')throw Error('mic');
    $('stroke').click();
    await until(()=>$('bodyStatus').dataset.touch==='true',3000,'pet contact');
    await until(()=>$('bodyStatus').dataset.touch==='false',3000,'pet release');
    await report('confirmed stroke and release');
    for(const action of ['1','5','0','2','3','4','6']){
      const start=performance.now();
      $('bodyAction').value=action;$('bodyAction').dispatchEvent(new Event('change'));
      await until(()=>$('bodyStatus').dataset.pose===(action==='6'?'9':action),9500,'pose '+action+' got '+$('bodyStatus').dataset.pose);
      await report('confirmed '+action+' after '+Math.round(performance.now()-start)+'ms');
      if(action==='5'){
        $('center').click();await wait(850);
        if($('bodyStatus').dataset.pose!=='5')throw Error('recenter changed pose');
      }
      await wait(400);
    }
  }else{
    await until(()=>$('mic').textContent==='Mikrofon på',48000,'WebRTC startup');
    if(requests!==1)throw Error('synthetic source');
    await report($('connection').textContent);
    const play=async id=>{
      const clip=await ctx.decodeAudioData(await (await fetch('/clip/'+id)).arrayBuffer());
      const node=ctx.createBufferSource();
      node.buffer=clip;node.connect(dest);node.start();
      await new Promise(resolve=>node.onended=resolve);
      node.disconnect();
    };
    await play(7);
    await until(()=>Number($('n0').textContent)>0,16000,'response');
    await report('first reply estimate ms '+$('mid0').textContent);
    await wait(1000);
    await until(()=>$('cancel').disabled,12000,'first end');
    await wait(400);
    await play(0);
    await until(()=>Number($('n0').textContent)>1,16000,'second response');
    await report('second '+$('split').textContent);
    await wait(600);
    await play(2);
    await until(()=>Number($('n2').textContent)>0,4000,'interruption');
    await report('interruptions '+$('n2').textContent+' median ms '+$('mid2').textContent);
    $('cancel').click();
  }
  await until(()=>$('petStatus').textContent.includes('MSAA'),8500,'stats');
  await wait(2200);
  $('stop').click();
  await until(()=>!$('quiet').disabled,7500,'stop');
  if($('mic').textContent!=='Mikrofon av'||(dest&&dest.stream.getAudioTracks()[0].readyState!=='ended'))throw Error('cleanup');
}catch(e){
  error=true;
  await report(String(e).slice(0,160));
}finally{
  if(!$('stop').disabled)$('stop').click();
  await ctx?.close();
  await report(error?'FAIL':'PASS');
}
