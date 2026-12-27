// Public installer only. No account lookup, local SSH settings or asset extraction.
import {mkdirSync,lstatSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {check} from './bosse-files.mjs';

export const file='FrameAI-Companion.mjs';
export const url='https://github.com/Jawbreaker1/FrameAI/releases/download/v0.1.0/'+file;
export const expected=[21569175,'024728cb054b49a917ba9ed566917e6a5d99bc7803fcb363eeccc8bb267ad598'];

export async function download(get=fetch,spec=expected) {
  const options={redirect:'manual',credentials:'omit',signal:AbortSignal.timeout(120000)};
  let res=await get(url,options);
  if(res.status===302){
    const dest=URL.parse(res.headers.get('location'));
    if(!dest||dest.origin!=='https://release-assets.githubusercontent.com'||dest.username||dest.password)
      throw Error('Unexpected release redirect');
    res=await get(dest,options);
  }
  if(res.status!==200||!res.body)throw Error('Release download failed, HTTP '+res.status);
  const bytes=Buffer.alloc(spec[0]);
  let pos=0;
  for await(const part of res.body){
    if(pos+part.length>bytes.length)throw Error('Oversized installer');
    bytes.set(part,pos);
    pos+=part.length;
  }
  if(pos!==bytes.length)throw Error('Incomplete installer');
  check(bytes,spec,file);
  return bytes;
}

export async function setup(dir,get=fetch,spec=expected) {
  mkdirSync(dir,{recursive:true});
  if(!lstatSync(dir).isDirectory())throw Error('Invalid output directory');
  const out=join(dir,file);
  const current=lstatSync(out,{throwIfNoEntry:false});
  if(current){
    if(!current.isFile()||current.size!==spec[0])throw Error('Refusing to overwrite '+file);
    check(readFileSync(out),spec,file);
  }else{
    const content=await download(get,spec);
    writeFileSync(out,content,{flag:'wx',mode:0o600});
  }
  return out;
}
