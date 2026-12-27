// Render in memory. No physical input, audible playback, Codex or dog.
import {createDogAudio,Meter} from './audio.mjs';
import {playSound} from './canine.mjs';
const report=body=>fetch('/result',{method:'POST',body});
const assert=(ok,what)=>{if(!ok)throw Error(what)};
const rate=48000;
const rms=s=>Math.sqrt(s.reduce((a,b)=>a+b*b,0)/s.length);
const db=(a,b)=>20*Math.log10(a/b);
const diff=(a,b)=>rms(a.map((x,i)=>x-b[i]))/rms(a);
function pulse(ctx){
  const buffer=ctx.createBuffer(1,rate,rate);
  const x=buffer.getChannelData(0);
  let seed=17142;
  for(let i=0;i<x.length;i++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    x[i]=.25*(seed/4294967296-.5);
  }
  return buffer;
}
async function render(offset,mode='voice'){
  const ctx=new OfflineAudioContext(2,rate*.6,rate);
  let state,meter;
  const spatial=createDogAudio(ctx,true,s=>state=s);
  spatial.move(offset);
  assert(state==='hrtf','HRTF unavailable '+state);
  if(mode==='off')spatial.enable(false);
  if(mode==='lost')spatial.move(null);
  const buffer=pulse(ctx);
  if(mode==='bark'){
    // Offline contexts are suspended before startRendering. Substitute only
    // the running flag and a deterministic sample in the real effects path.
    const context={state:'running',currentTime:0,destination:ctx.destination,
      createBufferSource:()=>ctx.createBufferSource(),createGain:()=>ctx.createGain()};
    const a={context,spatial,bank:new Map([['bark',[buffer]]])};
    assert(playSound(a,'bark'),'bark source');
  }else{
    const voice=ctx.createBufferSource();
    voice.buffer=buffer;
    // Keep the real analyser and interruption gain, substituting only the
    // WebRTC source which cannot feed an OfflineAudioContext.
    ctx.createMediaStreamSource=()=>voice;
    meter=new Meter(ctx,new MediaStream(),true,()=>{},spatial.input);
    if(mode==='muted')meter.mute(true);
    if(mode==='duck')meter.duck(true);
    voice.start();
  }
  if(mode==='turn')ctx.suspend(.26).then(()=>{spatial.move([-1,0,0]);return ctx.resume()});
  try{
    const sound=await ctx.startRendering();
    const [l,r]=[0,1].map(i=>sound.getChannelData(i).slice(rate*.39,rate*.57));
    const a=rms(l),b=rms(r);
    return {l,r,balance:db(b,a),power:Math.hypot(a,b)};
  }finally{meter?.close();spatial.close()}
}
// The headset run also exercises the actual panel, local NDJSON stream,
// audio track and live HRTF mixer. A private analyser terminates both channels.
// The Qt page is muted, its capture permissions denied and its server mocked.
async function panel(){
  const $=id=>document.getElementById(id);
  const wait=ms=>new Promise(r=>setTimeout(r,ms));
  let ctx,channels;
  window.AudioContext=class extends AudioContext{
    constructor(options){
      super(options);ctx=this;
      const bus=this.createGain(),split=this.createChannelSplitter(2);
      const silence=this.createGain();silence.gain.value=0;
      silence.connect(super.destination);
      bus.connect(split);
      channels=[0,1].map(n=>{
        const node=this.createAnalyser();
        node.fftSize=4096;
        split.connect(node,n);node.connect(silence);
        return node;
      });
      Object.defineProperty(this,'destination',{value:bus});
    }
  };
  navigator.mediaDevices.getUserMedia=async()=>ctx.createMediaStreamDestination().stream;
  window.RTCPeerConnection=class{
    addTrack(){}
    createDataChannel(){return {close(){}}}
    async createOffer(){return {sdp:'v=0\nm=audio test\nm=application test'}}
    async setLocalDescription(){}
    async setRemoteDescription(){
      const source=ctx.createBufferSource(),speaker=ctx.createMediaStreamDestination();
      source.buffer=pulse(ctx);source.loop=true;
      source.connect(speaker);source.start();
      this.track=speaker.stream.getAudioTracks()[0];
      this.ontrack({track:this.track});
    }
    getReceivers(){return [{track:this.track}]}
    close(){}
  };
  function level(){
    return channels.map(channel=>{
      const data=new Float32Array(channel.fftSize);
      channel.getFloatTimeDomainData(data);
      return rms(data);
    });
  }
  async function measure(what,ok){
    for(let i=0;i<80;i++){
      await wait(50);
      if($('problem').textContent)throw Error('panel '+$('problem').textContent);
      if(!channels)continue;
      const [l,r]=level(),delta=db(r,l);
      if(Math.min(l,r)>.0005&&ok(delta))return delta.toFixed(1);
    }
    throw Error('panel '+what+' '+$('soundPosition').textContent);
  }
  await import('/app.mjs');
  for(const name of ['sight','recent','activity','curiosity','weather','memoryOn','gaze'])$(name).checked=false;
  assert($('spatial').checked,'3D default');
  $('roomTrial').click();
  for(let i=0;i<60&&$('talk').disabled;i++)await wait(50);
  assert(!ctx&&!$('roomHelp').hidden&&!$('talk').disabled&&
    $('roomHelp').textContent.includes('utan bilddelning'),'room switch unavailable');
  $('talk').click();
  assert(!ctx&&$('talk').disabled&&$('quiet').disabled,'started during room close');
  $('talk').click();
  const right=await measure('right',x=>x>6);
  assert($('roomHelp').hidden&&$('roomTrial').disabled,'room did not stop');
  await report('Room trial to ordinary mock voice after delayed renderer stop confirmed');
  $('spatial').click();
  const centre=await measure('off',x=>Math.abs(x)<.1);
  $('center').click(); // the test renderer moves the source to the other side
  await wait(200);
  $('spatial').click();
  const left=await measure('left',x=>x< -6);
  $('stop').click();
  for(let i=0;i<60&&$('talk').disabled;i++)await wait(50);
  assert(!$('talk').disabled&&ctx.state==='closed','panel stop');
  await report('Muted Qt panel, generated MediaStream, R-L dB '+[right,centre,left].join(' / '));
}
try{
  const right=await render([1,0,0]),left=await render([-1,0,0]);
  const front=await render([0,0,-1]),rear=await render([0,0,1]),low=await render([0,-.8,-.6]);
  const far=await render([0,0,-4]),downRight=await render([1,-1.25,0]);
  const bark=await render([-1,0,0],'bark'),turn=await render([1,0,0],'turn');
  const lost=await render([1,0,0],'lost'),off=await render([-1,0,0],'off');
  const mute=await render([1,0,0],'muted'),duck=await render([1,0,0],'duck');
  const metrics={left:left.balance,right:right.balance,front:front.balance,floor:downRight.balance,
    bark:bark.balance,turn:turn.balance,far:db(far.power,front.power),rearDiff:diff(front.l,rear.l),
    belowDiff:diff(front.l,low.l),lost:lost.balance,off:off.balance,duck:db(duck.power,right.power)};
  await report('Offline stereo '+JSON.stringify(metrics,(_,x)=>typeof x==='number'?+x.toFixed(2):x));
  assert(left.balance< -3&&right.balance>3&&Math.abs(front.balance)<1.5,'direction');
  assert(downRight.balance>1&&bark.balance< -3&&turn.balance< -3,'floor, bark or head turn');
  assert(metrics.far< -2&&metrics.far> -9&&metrics.rearDiff>.03&&metrics.belowDiff>.03,'distance or HRTF contrast');
  assert(Math.abs(lost.balance)<.01&&Math.abs(off.balance)<.01&&off.power>.001,'centred fallback');
  assert(mute.power===0&&metrics.duck< -18,'mute or interruption');
  if(document.getElementById('talk'))await panel();
  await report('PASS');
}catch(e){await report(String(e).slice(0,200));await report('FAIL')}
