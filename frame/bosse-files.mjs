import {createHash} from 'node:crypto';
import {lstatSync,readFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const cacheName='bosse-k10-v1';
export const paths={
  model:join(homedir(),'.frameai-cache',cacheName,'labrador10.gz'),
  voice:fileURLToPath(new URL('../web/canine.ogg',import.meta.url))
};
export const manifest={
  model:[15921545,'3df3385645b058dc98322d86cf1934085697e4d6144cfb10fdd17e66d13a9b2a'],
  voice:[82181,'7f94320c38889f4e66c8bb1778fbf5a2fe902b908672334f90a317a892d7b06d']
};
export const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
export function check(bytes,[size,sha],name){
  if(bytes.length!==size||digest(bytes)!==sha)throw Error('Fel storlek eller SHA-256 för '+name);
}
export function missing(files=paths,spec=manifest){
  return Object.keys(spec).filter(key=>{
    const file=files[key],stat=lstatSync(file,{throwIfNoEntry:false});
    if(!stat)return true;
    const [size,sha]=spec[key];
    if(!stat.isFile()||stat.size!==size||digest(readFileSync(file))!==sha)
      throw Error('Annan lokal fil, skriver inte över '+file);
    return false;
  });
}
export function verifyLocal(){
  const needed=missing();
  if(needed.length)throw Error('Saknas '+needed.join(', ')+'. För källbyggen, se HUNDMODELLER.md. För färdig app, se README.md.');
}
