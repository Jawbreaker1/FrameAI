// Private store for one companion identity. Avatar, voice and Codex thread are independent.
import {randomUUID} from 'node:crypto';
import {profileLabel,localeTag} from '../web/dog.mjs';
import {readFileSync,writeFileSync,mkdirSync,renameSync,lstatSync,unlinkSync} from 'node:fs';
import {sensitive,fold} from './privacy.mjs';
import {join} from 'node:path';

export const categories=['intresse','upplevelse','skämt'];
const normalize=s=>fold(s).replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const clean=(value,limit=180)=>{
  if(typeof value!=='string')throw Error('FORMAT');
  const text=value.normalize('NFC').replace(/\s+/gu,' ').trim();
  if(text.length<3||text.length>limit||sensitive(text))throw Error('PRIVATE');
  return text;
};
export function companionMemory(base,now=Date.now){
  const dir=join(base,'companion-01');
  const file=join(dir,'memory.json');
  function load(){
    let data;
    try{
      if(!lstatSync(dir).isDirectory()||!lstatSync(file).isFile())throw Error('PATH');
      data=JSON.parse(readFileSync(file,'utf8'));
      if(data.version!==1||!Array.isArray(data.items))throw Error('FORMAT');
    }catch(e){
      if(e.code!=='ENOENT')throw e;
      data={version:1,enabled:true,policy:Object.fromEntries(categories.map(c=>[c,0])),items:[]};
    }
    data.places??=[];
    if(!Array.isArray(data.places))throw Error('FORMAT');
    const before=data.items.length;
    data.items=data.items.filter(x=>!x.until||x.until>now());
    const expired=data.visit?.until&&data.visit.until<=now();
    if(expired)delete data.visit;
    if(expired||data.items.length!==before)save(data);
    return data;
  }
  function save(data){
    mkdirSync(dir,{recursive:true,mode:0o700});
    if(!lstatSync(dir).isDirectory())throw Error('PATH');
    const temp=join(dir,randomUUID()+'.tmp');
    writeFileSync(temp,JSON.stringify(data),{flag:'wx',mode:0o600});
    try{renameSync(temp,file)}catch(e){unlinkSync(temp);throw e}
  }
  function act({op='list',kind,text,key,days,enabled}={}){
    const data=load();
    if(op==='list')return data;
    if(op==='enabled'&&typeof enabled==='boolean')data.enabled=enabled;
    else if(op==='clear'){data.items=[];data.places=[];delete data.name;delete data.visit}
    else if(op==='forgetVisit')delete data.visit;
    else if(op==='editVisit'&&data.visit){
      data.visit={at:data.visit.at,until:data.visit.until,text:clean(text,280)};
    }
    else if(op==='language'&&localeTag(text))data.locale=localeTag(text);
    else if(op==='name'&&data.enabled&&profileLabel(text))data.name=profileLabel(text);
    else if(op==='resetName')delete data.name;
    else if(op==='removePlace')data.places=data.places.filter(p=>p.key!==key);
    else if(op==='policy'&&categories.includes(kind)&&[-1,0,7,30,365].includes(days)){
      data.policy[kind]=days;
      if(kind==='upplevelse'&&data.visit&&days>=0)data.visit.until=days?data.visit.at+days*86400000:0;
      if(days>0)for(const x of data.items)if(x.kind===kind)x.until=x.time+days*86400000;
    }else if(op==='delete'){
      data.items=data.items.filter(x=>x.key!==key);
    }else if(op==='edit'){
      const x=data.items.find(x=>x.key===key);
      if(!x)throw Error('MISSING');
      x.text=clean(text);
    }else if(op==='add'&&categories.includes(kind)){
      if(!data.enabled||data.policy[kind]<0)throw Error('OFF');
      const value=clean(text);
      if(data.items.some(x=>normalize(x.text)===normalize(value)))return data;
      if(data.items.length>=120)throw Error('FULL');
      const time=now();
      data.items.unshift({key:randomUUID(),text:value,time,kind,until:data.policy[kind]?time+data.policy[kind]*86400000:0});
    }else throw Error('ARGUMENTS');
    save(data);
    return load();
  }
  function recall(){
    const data=load();
    if(!data.enabled)return [];
    return data.items.filter(x=>data.policy[x.kind]>=0).slice(0,24).map(({kind,text,time})=>[kind,text,new Date(time).toISOString().slice(0,10)]);
  }
  // Only the server can associate a network. Keep it out of the web panel and voice model.
  function inspect(network){
    const data=load();
    if(!data.enabled)return {};
    return {name:data.name,place:network?data.places.find(p=>p.network===network)?.place:undefined};
  }
  function bind(network,value){
    const data=load();
    if(!data.enabled||!network||!profileLabel(value,true))throw Error('PLACE');
    data.places=data.places.filter(p=>p.network!==network);
    if(data.places.length>=32)throw Error('FULL');
    data.places.push({key:randomUUID(),network,place:profileLabel(value,true)});
    save(data);
  }
  function unbind(network){
    const data=load();
    if(!data.enabled||!network)return;
    data.places=data.places.filter(p=>p.network!==network);
    save(data);
  }
  function visits(){
    const d=load();
    if(!d.enabled||!(d.policy.upplevelse>=0))return;
    return {previous:d.visit};
  }
  function saveVisit({at,text,arrived,petted,noun}){
    const d=load(),days=d.policy.upplevelse;
    if(!d.enabled||!(days>=0)||!Number.isSafeInteger(at)||at<1)return;
    d.visit={at,until:days?at+days*86400000:0};
    if(text)d.visit.text=clean(text);
    if(arrived)d.visit.arrived=true;
    if(arrived&&typeof noun==='string'&&noun.length<=40&&/^\p{L}[\p{L}\p{M}]*$/u.test(noun)&&!sensitive(noun,true))d.visit.noun=noun;
    if(petted)d.visit.petted=true;
    save(d);
  }
  return {act,recall,inspect,bind,unbind,visits,saveVisit};
}
