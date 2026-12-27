// Input files are licensed samples, never personal recordings. Output is ignored by Git.
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {clips} from '../web/canine.mjs';
if(!process.argv[2])throw Error('node companion/voices.mjs <source-directory>');
// Keep binary audio pipes in one OS. Run the entire compiler under WSL on Windows.
if(process.platform==='win32'){
  const ubuntu=['-d','Ubuntu-24.04','--exec'];
  const linux=file=>execFileSync('wsl.exe',[...ubuntu,'wslpath','-a',file],{encoding:'utf8',windowsHide:true}).trim();
  execFileSync('wsl.exe',[...ubuntu,'node',linux(fileURLToPath(import.meta.url)),linux(resolve(process.argv[2]))],
    {stdio:'inherit',timeout:45000,windowsHide:true});
  process.exit(0);
}
function ffmpeg(input,args){
  const flags=['-hide_banner','-loglevel','error','-i','pipe:0',...args,'pipe:1'];
  return execFileSync('ffmpeg',flags,
    {input,windowsHide:true,maxBuffer:16000000});
}
const samples={};
for(const [id,digest] of Object.entries({
  640:'94d913dcddeb36a96c9e00c747544c118b4e8fd0a9858352cb077177eacfe9b2',
  434:'b9ee51d21d6b2b964ffdb409f9c83b2d57837b2103c6c18a71c51938be691d8e'
})){
  const src=readFileSync(join(process.argv[2],'voice'+id+'.mp3'));
  if(createHash('sha256').update(src).digest('hex')!==digest)throw Error('Unexpected dog audio '+id);
  const bytes=ffmpeg(src,['-af','highpass=f=82','-ac','1','-ar','24000','-f','f32le']);
  samples[id]=new Float32Array(bytes.buffer,bytes.byteOffset,bytes.byteLength/4);
}
const parts=[];
for(const [name,id,begin,end] of clips){
  const pcm=samples[id].slice(Math.round(begin*24000),Math.round(end*24000));
  let peak=0;
  for(let i=0;i<pcm.length;i++){
    pcm[i]*=Math.min(1,i/140,(pcm.length-i)/380);
    peak=Math.max(peak,Math.abs(pcm[i]));
  }
  if(peak<.0001)throw Error('Empty sound');
  const gain=({bark:.39,double:.40,growl:.26,sigh:.14,whine:.19,snort:.25})[name]/peak;
  for(let i=0;i<pcm.length;i++)pcm[i]*=gain;
  parts.push(Buffer.from(pcm.buffer),Buffer.alloc(1440*4));
}
const input=Buffer.concat(parts);
const args=['-hide_banner','-loglevel','error','-f','f32le','-ar','24000','-ac','1','-i','pipe:0','-c:a','libopus','-b:a','56k','-f','ogg','pipe:1'];
const out=execFileSync('ffmpeg',args,{input,windowsHide:true});
writeFileSync(new URL('../web/canine.ogg',import.meta.url),out);
console.log(clips.length,'clips',out.length,'bytes');
