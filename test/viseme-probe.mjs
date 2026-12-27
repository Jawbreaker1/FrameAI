// Standalone research probe, Windows + Node 22. No recording, playback or downloads.
// Source revision and scope in TALANIMATION.md. Supply paths to verified upstream files.
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
import { cpus } from 'node:os';

const [mode,folder]=process.argv.slice(2);
if(!['headaudio','callable'].includes(mode)||!folder)
  throw Error('node test/viseme-probe.mjs headaudio|callable <external folder>');
if(mode==='headaudio') await headAudio();
else await callable();

function speech(prompts){
  const wavs=execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-ExecutionPolicy','RemoteSigned','-File','test/speech.ps1'],{
    input:JSON.stringify(prompts),encoding:'utf8',maxBuffer:12*1024*1024,windowsHide:true
  }).trim().split(/\r?\n/);
  if(wavs.length!==prompts.length)throw Error('Missing samples');
  return wavs.map(w=>pcm(Buffer.from(w,'base64')));
}
function pcm(wav){
  if(wav.toString('ascii',0,4)!=='RIFF'||wav.readUInt16LE(20)!==1||wav.readUInt16LE(22)!==1||
     wav.readUInt32LE(24)!==16000||wav.readUInt16LE(34)!==16)throw Error('Expected 16 kHz 16-bit mono PCM');
  let i=12;
  while(i+8<=wav.length&&wav.toString('ascii',i,i+4)!=='data'){
    const len=wav.readUInt32LE(i+4);i+=8+len+(len%2);
  }
  if(i+8>wav.length)throw Error('Missing data');
  const n=wav.readUInt32LE(i+4)/2;
  if(!Number.isInteger(n)||!n||i+8+2*n>wav.length)throw Error('Invalid data size');
  const samples=new Float32Array(n);
  for(let k=0;k<n;k++)samples[k]=wav.readInt16LE(i+8+2*k)/32768;
  return samples;
}

async function headAudio(){
  const worklet=resolve(folder,'headworklet.min.mjs');
  const binary=resolve(folder,'model-en-mixed.bin');
  function verify(path,sha) {
    const b=readFileSync(path);
    if(createHash('sha256').update(b).digest('hex')!==sha) throw Error('Fel filversion, se TALANIMATION.md');
    return b;
  }
  verify(worklet,'2c31bb9b85d56f16ced68b64b02827237573beb7a5f6435ca8374469770a400d');
  const bytes=verify(binary,'0358f68989b5861f9b7d18871b010fa6cbf88a53bda4954a954d8c548bbcf251');
  // Binary format in HeadAudio modules/training.mjs and modules/parameters.mjs.
  const model=[];
  for(let offset=0;offset<bytes.length;offset+=368){
    const pos=bytes.byteOffset+offset;
    model.push({group:bytes[offset+5],viseme:bytes[offset+7],
      mu:new Float32Array(bytes.buffer,pos+8,12),sigmaInvLower:new Float32Array(bytes.buffer,pos+56,78)});
  }
  const groups={
    PP:['mamma','pappa','bebis','mormor','pojke','bollen','mössa','apa','kopp','lampa','hem','jobba'],
    FF:['fika','fågel','fisk','kaffe','soffa','får','vila','vår','vatten','havet','leva','sova'],
    other:['sil','syl','sol','sal','säl','sål','liten','luna','titta','hej','sitta','röd']
  };
  const labels='aa E I O U PP SS TH DD FF kk nn RR CH sil'.split(' ');
  const prompts=Object.values(groups).flat();
  const clips=speech(prompts);
  // Only the processor runs. Node never routes samples to an output device.
  globalThis.sampleRate=16000;
  globalThis.AudioWorkletProcessor=class{constructor(){this.port={postMessage:()=>{}}}};
  globalThis.registerProcessor=()=>{};
  const {HeadWorklet}=await import(pathToFileURL(worklet));
  function analyze(clip){
    const samples=new Float32Array(128*Math.ceil((clip.length+4096)/128));
    samples.set(clip,2048);
    const detector=new HeadWorklet({parameterData:{silMode:0}});
    const out=[];
    detector.port.postMessage=m=>{if(m.event==='viseme')out.push(labels[m.viseme])};
    detector.port.onmessage({data:{event:'model',model,reset:true}});
    for(let k=0;k<samples.length;k+=128)detector.process([[samples.subarray(k,k+128)]],[],{});
    return out;
  }
  const results=prompts.map((word,i)=>{
    const frames=analyze(clips[i]);
    const unique=frames.filter((v,k)=>v!==frames[k-1]);
    return {word,group:Object.keys(groups).find(c=>groups[c].includes(word)),frames,sequence:unique.join('-')};
  });
  for(const {word,sequence} of results)console.log(word,sequence||'–');
  for(const label of ['PP','FF']){
    const positive=results.filter(d=>d.group===label),negative=results.filter(d=>d.group!==label);
    const hits=set=>set.filter(d=>d.frames.includes(label)).length;
    console.log(label,'present',hits(positive),'/',positive.length,'absent words with a hit',hits(negative),'/',negative.length);
  }
  console.log('Words with viseme events',results.filter(d=>d.frames.length).length,'/',results.length);
}

async function callable(){
  const local=createRequire(resolve(folder,'package.json'));
  const ort=local('onnxruntime-web');
  const {LipSync,Arkit,VERSION}=await import(pathToFileURL(local.resolve('callable-lipsync')));
  if(VERSION!=='0.5.0'||ort.env.versions.web!=='1.22.0')throw Error('Check package versions in TALANIMATION.md');
  ort.env.wasm.numThreads=1;
  console.log(process.version,cpus()[0].model,'ORT',ort.env.versions.web,'Callable',VERSION);
  const prompts=['Men mamma, får lilla Molly följa med?', 'sil','syl','sol','bit','byt','bot'];
  const clips=speech(prompts);
  for(const model of ['tiny','nano']){
    const lip=await LipSync.load(ort,{model,session:{executionProviders:['wasm']}});
    const rig=await Arkit.load({model});
    const fields=['jawOpen','mouthClose','mouthPucker','mouthFunnel'];
    if(!fields.every(name=>Number.isInteger(rig.index[name])))throw Error('Missing mouth controls');
    for(const ahead of model==='tiny'?[0,0.08,0.16]:[0.16]){
      const seed=42, times=[];
      // Warm up outside the measurement. Count flush frames but exclude flush time.
      lip.reset({ahead,seed});
      await lip.process(new Float32Array(640*12));
      const first=new Set();
      for(const [index,clip] of clips.entries()){
        lip.reset({ahead,seed});
        const data=new Float32Array(640*Math.ceil(clip.length/640));
        data.set(clip);
        const peaks=fields.map(()=>0);
        let count=0;
        function consume(frames){
          for(const frame of frames){
            const w=rig.convert(frame);
            if(!w.every(Number.isFinite))throw Error('Invalid pose');
            fields.forEach((name,i)=>peaks[i]=Math.max(peaks[i],w[rig.index[name]]));
            count++;
          }
        }
        for(let i=0;i<data.length;i+=640){
          const start=performance.now();
          const frames=await lip.process(data.subarray(i,i+640));
          if(frames.length&&!count)first.add((i+640)/16);
          consume(frames);
          times.push(performance.now()-start);
        }
        consume(await lip.flush());
        if(count!==data.length/640)throw Error('Missing frames');
        console.log(prompts[index],count,fields.map((n,k)=>n+'='+peaks[k].toFixed(3)).join(' '));
      }
      times.sort((a,b)=>a-b);
      const q=p=>times[Math.ceil(p*times.length)-1].toFixed(2);
      console.log(model,'ahead ms',ahead*1000,'input ms to first pose',[...first],
        '40ms blocks',times.length,'elapsed ms P50/P95',q(.5),q(.95));
    }
  }
}
