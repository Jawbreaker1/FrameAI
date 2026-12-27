import {Session} from '/session.mjs';
import {frameDevice} from '/frame.mjs';
import {Meter} from '/audio.mjs';
const log=body=>fetch('/result',{method:'POST',body});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const peaks=[];
let active=false, problem, ready=false, passed=false;
const context=new AudioContext({sampleRate:24000,latencyHint:'interactive'});
const device=await frameDevice(context);
const session=new Session(e=>{
  if(e.type==='loop') device.connect(session.id,()=>ready=true,code=>problem=code,ms=>peaks.push(ms));
  if(e.type==='error') problem=e.code;
});
const input=new Meter(context,device.stream,false,(v)=>{active=v;});
async function until(test,ms) {
  const end=performance.now()+ms;
  while (!test()) {
    if (problem || performance.now()>end) throw Error(problem||'timeout');
    await wait(5);
  }
}
try {
  await context.resume();
  session.open('loop',device.stream);
  await until(()=>ready,15000);
  await wait(400);
  if (document.body.dataset.mode==='silence') {
    await until(()=>peaks.length>=6,10000);
    await log('silent playback queue peaks (ms) '+peaks.join(', '));
    passed=Math.max(...peaks.slice(1))<=150;
  } else {
  const gain=context.createGain();
  gain.gain.value=0.1;
  gain.connect(device.speaker);
  const times=[];
  for(let i=0;i<3;i++) {
    const start=performance.now();
    const tone=context.createOscillator();
    tone.connect(gain);
    tone.start();
    await until(()=>active,3000);
    times.push(Math.round(performance.now()-start));
    tone.stop();
    await until(()=>!active,2500);
    await wait(100);
  }
  await log('SSH echo detection ms '+times.join(', '));
  passed=true;
  }
} catch(e) { await log('SSH echo '+e.message); }
finally {
  input.close();
  device.close();
  await session.stop();
  await context.close();
  await log(passed?'PASS':'FAIL');
}
