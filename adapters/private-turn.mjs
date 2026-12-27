// One temporary, tool-free Codex turn. No history, images or results retained here.
import {Rpc,handshake,Fault,companionModels} from './codex.mjs';
import {mkdtemp,rmdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

export async function privateTurn({instructions,text,jpeg,earlier,effort='low',localize=false},signal,create=()=>new Rpc({vision:true})){
  signal.throwIfAborted();
  const model=localize?companionModels.localization:companionModels.reasoning;
  const images=[earlier,jpeg].filter(x=>x!=null);
  for(const jpeg of images)if((!Buffer.isBuffer(jpeg)||jpeg.length<4||jpeg.length>3*1024*1024||
     jpeg.readUInt16BE()!==0xffd8||jpeg.readUInt16BE(jpeg.length-2)!==0xffd9))throw new Fault('vision','IMAGE');
  const cwd=await mkdtemp(join(tmpdir(),'frameai-vision-'));
  let rpc,thread,turn;
  const done=Promise.withResolvers();
  const fail=()=>done.reject(new Fault('vision','CANCELLED'));
  const run=async()=>{
    await handshake(rpc,false);
    signal.throwIfAborted();
    const session=await rpc.request('thread/start',{
      model,modelProvider:'openai',ephemeral:true,cwd,approvalPolicy:'never',sandbox:'read-only',environments:[],
      config:{project_doc_max_bytes:0,web_search:'disabled'},
      developerInstructions:instructions
    });
    if(session.modelProvider!=='openai'||session.sandbox?.type!=='readOnly'||session.sandbox.networkAccess)
      throw new Fault('vision','UNSAFE_CONFIG');
    if(session.model!==model)throw new Fault('thread/start','UNEXPECTED_MODEL');
    thread=session.thread.id;
    signal.throwIfAborted();
    const result=await rpc.request('turn/start',{threadId:thread,effort,input:[
      {type:'text',text,text_elements:[]},
      ...images.map(buffer=>({type:'image',url:'data:image/jpeg;base64,'+buffer.toString('base64')}))
    ]});
    turn=result.turn?.id;
    return done.promise;
  };
  try{
    signal.throwIfAborted();
    rpc=create();
    let answer='';
    rpc.on('lost',fail);
    rpc.on('notification',(method,p)=>{
      if(!thread||thread!==p?.threadId||signal.aborted)return;
      if(method==='turn/started')turn=p.turn?.id;
      if(turn&&(p.turnId||p.turn?.id)&&(p.turnId||p.turn.id)!==turn)return;
      if(method==='item/completed'&&p.item?.type==='agentMessage'&&p.item.phase!=='commentary'&&typeof p.item.text==='string')
        answer=p.item.text.replace(/\s+/gu,' ').trim().slice(0,1200);
      if(method==='turn/completed'){
        if(answer&&p.turn?.status==='completed')done.resolve(answer);
        else done.reject(new Fault('vision','NO_ANSWER'));
      }
    });
    signal.addEventListener('abort',fail,{once:true});
    const resultText=await Promise.race([run(),done.promise]);
    return resultText;
  }finally{
    signal.removeEventListener('abort',fail);
    if(rpc){
      rpc.off('lost',fail);
      if(signal.aborted&&thread&&turn)void rpc.request('turn/interrupt',{threadId:thread,turnId:turn},500).catch(()=>{});
      await rpc.close().catch(()=>{});
    }
    await rmdir(cwd).catch(()=>{});
  }
}
