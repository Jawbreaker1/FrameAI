// Private, write-only from the page. A new live Companion call replaces
// the previous file. No HTTP or model tool can fetch its contents.
import {openSync,closeSync,writeSync,unlinkSync,lstatSync} from 'node:fs';
import {join} from 'node:path';

const kinds=new Set([
  'ready','filter','stop','user_start','user_end','heard','asr_failed','response','audio_start','audio_detected',
  'audio_stop','cleared','dog','completed','cancelled','incomplete','failed','tool','language','voice_warming',
  'voice_switched','voice_kept','speech_flag','image_sent','image_ack','image_removed','image_failed',
  'history_sent','scene_review','inspection','walk','sight_on','sight_off','warning','error','lost_events'
]);
const limit=4*1024*1024;
function scrub(text){
  return text.slice(0,2000)
    .replace(/[\p{C}]/gu,' ')
    .replace(/(?:data:|https?:\/\/|sk-|Bearer\s+)\S+/gi,'[redacted]')
    .replace(/[A-Za-z0-9+/_=-]{96,}/g,'[redacted]').trim();
}
function select(row){
  if(!row||!kinds.has(row.event)||!Number.isSafeInteger(row.at)||Math.abs(Date.now()-row.at)>120000)return;
  const entry={time:new Date(row.at).toISOString(),event:row.event};
  for(const key of ['ms','turn','reply','voice','frame','ageMs','imageTokens','waitMs','width','height','count']){
    const n=row[key];
    if(Number.isSafeInteger(n)&&n>=0&&n<=1e9)entry[key]=n;
  }
  for(const key of ['locale','model','detection','reason','tool','action','code','speaker','style','filter']){
    const value=row[key];
    if(typeof value==='string'&&/^[a-z0-9_.-]{1,48}$/i.test(value)&&!/^sk-/i.test(value))entry[key]=value;
  }
  if((row.event==='heard'||row.event==='dog')&&typeof row.text==='string')entry.text=scrub(row.text);
  return entry;
}
export function lastCall(directory){
  const file=join(directory,'bosse-last.jsonl');
  let fd;
  function close(){
    if(fd!==undefined){const prev=fd;fd=undefined;closeSync(prev)}
  }
  function remove(){
    if(fd!==undefined||!lstatSync(directory).isDirectory())throw Error('Trace busy or unavailable');
    const old=lstatSync(file,{throwIfNoEntry:false});
    if(!old)return;
    if(!old.isFile())throw Error('Unexpected trace path');
    unlinkSync(file);
  }
  function start(){
    remove();
    fd=openSync(file,'wx',0o600);
    let bytes=0,ended=false;
    const write=entry=>{
      const line=Buffer.from(JSON.stringify(entry)+'\n');
      let n=0;
      while(n<line.length){
        const wrote=writeSync(fd,line,n,line.length-n);
        if(!wrote)throw Error('Trace write failed');
        n+=wrote;
      }
      bytes+=n;
    };
    return {
      append(rows){
        if(ended||!Array.isArray(rows)||!rows.length||rows.length>20)throw Error('Invalid batch');
        for(const row of rows){
          const entry=select(row);
          if(!entry)continue;
          if(bytes+Buffer.byteLength(JSON.stringify(entry))+128>limit){
            write({time:new Date().toISOString(),event:'limit'});
            this.end();throw Error('Trace full');
          }
          write(entry);
        }
      },
      end(){
        if(ended)return;
        ended=true;
        try{write({time:new Date().toISOString(),event:'closed'})}finally{close()}
      }
    };
  }
  return {start,remove};
}
