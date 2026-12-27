// Voice samples are packed only for deployment. Synthesis remains an offline fallback.
// A jittered glottal source, breath, subharmonics and moving resonances share
// one timbre. The mouth follows the same envelope as the sound.
export const sounds=['growl','bark','double','whine','snort','sigh','puff'];
export const soundTool={type:'function',name:'frameai_sound',
  description:'Make a real dog sound. Choose double for two barks and puff for a fart. For a sound alone do not speak. Set thenSpeak only when also asked to say something after the sound.',
  parameters:{type:'object',properties:{sound:{type:'string',enum:sounds},thenSpeak:{type:'boolean'}},required:['sound'],additionalProperties:false}};

const tau=2*Math.PI;
const bell=(x,c,w)=>Math.exp(-(((x-c)/w)**2));
const ramp=x=>Math.min(1,Math.max(0,x));
const durations={growl:1.28,bark:.34,double:.72,whine:.67,snort:.32,sigh:.94,puff:.44};
const expressions={growl:4,bark:2,double:2,whine:3,snort:3,sigh:1,puff:3};
function contour(name,t){
  if(name==='double')return t<.34?contour('bark',t):.88*contour('bark',t-.36);
  const x=t/durations[name];
  if(x<=0||x>=1)return 0;
  if(name==='bark')return ramp(t/.013)*Math.exp(-4.2*x)*(1+.44*bell(x,.25,.13))*ramp((1-x)*5);
  if(name==='growl')return Math.sin(Math.PI*x)**.55*(.76+.18*Math.sin(tau*(3.25*t+.15*Math.sin(13*t)))+.06*Math.sin(113*t));
  if(name==='snort')return ramp(t/.009)*(.85*bell(x,.16,.18)+.30*bell(x,.5,.21))*ramp((1-x)*6);
  return Math.sin(Math.PI*x)**.74;
}
function resonator(rate,bandwidth){
  const r=Math.exp(-Math.PI*bandwidth/rate);
  let y=0,z=0;
  return (value,hz)=>{
    const next=(1-r)*value+2*r*Math.cos(tau*hz/rate)*y-r*r*z;
    z=y;y=next;return y;
  };
}
export function renderSound(name,rate=24000,rng=Math.random){
  if(!sounds.includes(name))throw Error('sound');
  const seconds=durations[name],pcm=new Float32Array(Math.ceil(seconds*rate));
  const mouth=resonator(rate,165),throat=resonator(rate,115),nasal=resonator(rate,280),air=resonator(rate,490);
  const pitch=.94+.12*rng(),speed=.94+.12*rng();
  let phase=0,rough=0,smoothed=0,peak=.0001;
  for(let i=0;i<pcm.length;i++){
    const t=i/rate,x=t/seconds,noise=rng()*2-1;
    rough=.96*rough+.04*noise;
    const second=name==='double'&&t>=.36;
    const u=second?t-.36:t;
    const growl=name==='growl',bark=name==='bark'||name==='double',puff=name==='puff',whine=name==='whine';
    const f0=growl?102+16*Math.sin(10*t)+9*Math.sin(33*t)+41*rough:
      bark?(second?174:217)+156*bell(u,.055,.052)-110*u:
      whine?425+170*Math.sin(3.8*x)+32*Math.sin(29*t)+75*x:
      puff?88-51*x+22*Math.sin(45*t):128-56*x;
    phase+=tau*pitch*f0/rate*(1+rough*(growl?.26:.09));
    const rattle=.68+.32*Math.sin(phase*.5+rough*3);
    const raw=Math.sin(phase)+.47*Math.sin(phase*2+.6)+.24*Math.sin(phase*3+.4);
    let voice=raw;
    if(growl)voice=(Math.tanh(2.5*raw)*rattle+.5*Math.sin(phase*.5)+.37*noise)*(.83+.17*Math.sin(157*t*speed));
    else if(bark)voice=Math.tanh(1.7*raw)*(.8+.24*Math.sin(.5*phase))+.56*noise;
    else if(whine)voice=Math.sin(phase)+.16*Math.sin(2*phase)+.048*noise;
    else if(puff)voice=Math.tanh(3*raw)*rattle+.33*noise;
    else voice=noise+(name==='sigh'?.47*raw*(1-x):0);
    const opening=bark?bell(u,.074,.071):growl?.45+.13*Math.sin(17*t):1-x;
    const v=.72*throat(voice,puff?140:330+200*opening)+.84*mouth(voice,680+470*opening)+
      .62*nasal(voice,1440+435*opening)+.34*air(voice,2510+420*opening);
    const sample=Math.tanh((v+voice*(whine?.38:growl?.18:puff?.42:.1))*1.55);
    smoothed+=.67*(sample-smoothed);
    pcm[i]=smoothed*contour(name,t);
    peak=Math.max(peak,Math.abs(pcm[i]));
  }
  const gain=({growl:.22,bark:.30,double:.29,whine:.115,sigh:.14,snort:.24,puff:.18})[name]/peak;
  for(let i=0;i<pcm.length;i++)pcm[i]*=gain;
  return pcm;
}

// Source and licence in COMPANION.md. Times in this table also drive voices.mjs.
export const clips=[
  ['growl',640,2.978,3.60],['growl',434,1.56,2.83],['growl',434,4.04,5.25],
  ['bark',640,0,.345],['bark',640,1.796,2.39],['bark',640,7.94,8.48],
  ['double',640,9.006,10.17],['whine',640,.604,1.68],['whine',640,10.71,11.38],
  ['snort',640,12.61,12.89],['snort',640,5.75,6.83],['sigh',640,20.12,21.40]
];
const packed='';
export async function prepareSounds(a){
  if(!packed)return;
  try{
    const audio=await a.context.decodeAudioData(Uint8Array.from(atob(packed),v=>v.charCodeAt(0)).buffer);
    const bank=new Map();
    const raw=audio.getChannelData(0);
    let at=0;
    for(const [name,,begin,end] of clips){
      const samples=raw.slice(Math.round(at*audio.sampleRate),Math.round((at+end-begin)*audio.sampleRate));
      at+=end-begin+.06;
      const buffer=a.context.createBuffer(1,samples.length,audio.sampleRate);
      buffer.copyToChannel(samples,0);
      if(!bank.has(name))bank.set(name,[]);
      bank.get(name).push(buffer);
    }
    a.bank=bank;
  }catch{ /* Decoder unavailable. Use the local synthesizer. */ }
}
export function playSound(a,name,volume=1){
  const ctx=a.context;
  if(!ctx||ctx.state!=='running'||!sounds.includes(name)||volume<=0)return false;
  a.effect?.stop();
  const options=a.bank?.get(name);
  let data;
  if(options?.length){
    const choices=options.length>1?options.filter(b=>b!==a.lastSample):options;
    data=a.lastSample=choices[Math.floor(Math.random()*choices.length)];
  }else{
    const pcm=renderSound(name);
    data=ctx.createBuffer(1,pcm.length,24000);
    data.copyToChannel(pcm,0);
  }
  const rate=options?.length ? .965+.07*Math.random() : 1;
  const raw=data.getChannelData(0);
  const source=ctx.createBufferSource(),gain=ctx.createGain();
  source.buffer=data;source.playbackRate.value=rate;gain.gain.value=Math.min(volume,1);
  source.connect(gain).connect(a.spatial?.input??ctx.destination);
  const start=ctx.currentTime;
  const effect=a.effect={
    name,id:expressions[name],duration:data.duration/rate,sampled:!!options?.length,
    jaw(){
      let level=contour(name,ctx.currentTime-start);
      if(options?.length){
        const index=Math.floor((ctx.currentTime-start)*rate*data.sampleRate);
        let peak=0;
        for(let i=Math.max(0,index-360);i<Math.min(index+960,raw.length);i+=3)peak=Math.max(peak,Math.abs(raw[i]));
        level=Math.min(1,Math.sqrt(4.5*peak));
      }
      return name==='puff'?0:level*(name==='growl'?.39:name==='sigh'?.29:.93);
    },
    stop(){
      gain.gain.setTargetAtTime(0,ctx.currentTime,.006);
      source.stop(ctx.currentTime+.03);
      if(a.effect===effect)a.effect=null;
    }
  };
  source.onended=()=>{
    source.disconnect();gain.disconnect();
    if(a.effect===effect)a.effect=null;
  };
  source.start();
  return true;
}
