// Monotonic browser timestamps. A 512-sample window at 48 kHz spans ~11 ms.
export class Meter {
  constructor(context, stream, output, change, destination=context.destination) {
    const source=this.source=context.createMediaStreamSource(stream);
    // Keep WebRTC receiving in Chromium. Only the Web Audio graph plays audio.
    if (output) {
      this.sink=new Audio();
      this.sink.muted=true;
      this.sink.srcObject=stream;
      this.sink.play().catch(()=>{});
    }
    const analyser=this.analyser=context.createAnalyser();
    analyser.smoothingTimeConstant=.24;
    analyser.fftSize=512;
    source.connect(analyser);
    const gain=this.gain=context.createGain();
    gain.gain.value=output ? 1 : 0;
    analyser.connect(gain).connect(destination);
    const buffer=new Float32Array(analyser.fftSize);
    let first=0, last=0, hits=0;
    this.timer=setInterval(()=>{
      analyser.getFloatTimeDomainData(buffer);
      let energy=0;
      for (const x of buffer) energy+=x*x;
      this.level=Math.sqrt(energy/buffer.length);
      const now=performance.now();
      if (this.level > (output ? 0.006 : 0.016)) {
        if (!hits++) first=now;
        last=now;
        if (!this.active && hits>=2) {
          this.active=true;
          change(true,first);
        }
      } else {
        hits=0;
        if (this.active && now-last>(output?420:190)) {
          this.active=false;
          change(false,last);
        }
      }
    },10);
  }
  duck(speaking) {
    // React locally to overlap while the WebRTC service cancels buffered output.
    // Keep the input track enabled. Short noises only lower playback temporarily.
    const gain=this.gain.gain;
    if (this.muted) return;
    const now=this.gain.context.currentTime;
    gain.cancelScheduledValues(now);
    gain.setTargetAtTime(speaking ? 0.08 : 1, now, speaking ? 0.008 : 0.045);
  }
  mute(muted) {
    this.muted=muted;
    const gain=this.gain.gain;
    gain.cancelScheduledValues(this.gain.context.currentTime);
    gain.value=muted ? 0 : 1;
  }
  close() {
    clearInterval(this.timer);
    this.source.disconnect();
    this.gain.disconnect();
    if (this.sink) this.sink.srcObject=null;
  }
}

// The OpenXR renderer supplies the mouth in metres relative to the head.
// Keep the Web Audio listener at its default orientation. Even stereo WebRTC
// input represents one dog. Mix to mono *after* interruption and lip metering.
export function createDogAudio(context,enabled=true,onState=()=>{}){
  const input=context.createGain(),dry=context.createGain(),wet=context.createGain();
  input.channelCount=1;
  input.channelCountMode='explicit';
  input.connect(dry).connect(context.destination);
  wet.gain.value=0;
  let panner,model='mono',position,timer,state,closed=false;
  try{
    panner=context.createPanner();
    panner.rolloffFactor=0; // bounded speech attenuation below, never boost near the face
    panner.positionZ.value=-1;
    try{panner.panningModel='HRTF'}catch{panner.panningModel='equalpower'}
    panner.channelCount=1;
    panner.channelCountMode='explicit';
    input.connect(panner).connect(wet).connect(context.destination);
    model=panner.panningModel==='HRTF'?'hrtf':'stereo';
  }catch{panner?.disconnect();panner=null}
  function mix(){
    const next=!enabled?'off':!panner?'mono':!position?'waiting':model;
    const active=next==='hrtf'||next==='stereo';
    const now=context.currentTime;
    if(active){
      const [x,y,z]=position;
      const distance=Math.hypot(x,y,z);
      // One short time constant smooths 60 Hz motion without buffering speech.
      panner.positionX.setTargetAtTime(x,now,.006);
      panner.positionY.setTargetAtTime(y,now,.006);
      panner.positionZ.setTargetAtTime(z,now,.006);
      const volume=Math.max(.44,1/(1+.24*Math.max(0,distance-.8)));
      wet.gain.setTargetAtTime(volume,now,.02);
    }
    if(next===state)return;
    state=next;
    dry.gain.setTargetAtTime(active?0:1,now,.02);
    if(!active)wet.gain.setTargetAtTime(0,now,.02);
    onState(next);
  }
  mix();
  return {
    input,
    move(offset){
      if(closed)return;
      clearTimeout(timer);
      position=undefined;
      if(Array.isArray(offset)&&offset.length===3&&offset.every(Number.isFinite)){
        const d=Math.hypot(...offset);
        if(d>.04&&d<100)position=offset;
      }
      if(position)timer=setTimeout(()=>{position=undefined;mix()},450);
      mix();
    },
    enable(value){if(!closed){enabled=value;mix()}},
    close(){
      closed=true;clearTimeout(timer);position=undefined;
      input.disconnect();panner?.disconnect();dry.disconnect();wet.disconnect();
    }
  };
}

export function estimateOutput(context, detectedAt) {
  return detectedAt+1000*((context.baseLatency||0)+(context.outputLatency||0));
}
export function summary(data) {
  const a=[...data].sort((a,b)=>a-b);
  if (!a.length) return null;
  const n=a.length;
  return {n,median:Math.round((a[Math.floor((n-1)/2)]+a[Math.floor(n/2)])/2),
    p95:Math.round(a[Math.ceil(n*0.95)-1])};
}

export function loopback(context,stream) {
  const source=context.createMediaStreamSource(stream);
  const target=context.createMediaStreamDestination();
  const delay=context.createDelay(1);
  delay.delayTime.value=0.28;
  source.connect(delay).connect(target);
  return { stream:target.stream, close(){
    source.disconnect();
    delay.disconnect();
    target.stream.getTracks().forEach(t=>t.stop());
  }};
}
