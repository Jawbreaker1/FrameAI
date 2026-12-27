import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createHash} from 'node:crypto';
import {profileLabel,puppyName} from '../web/dog.mjs';

const run=promisify(execFile);
// NetworkManager profile, never a scan of nearby APs. A roaming hotspot may move.
export async function activeWifi(){
  try{
    const {stdout}=await run('nmcli',['-t','-f','UUID,TYPE','connection','show','--active'],
      {timeout:1400,maxBuffer:16384,env:{...process.env,LC_ALL:'C'}});
    const rows=stdout.trim().split('\n').filter(l=>/^[a-f0-9-]{36}:(?:802-11-wireless|wifi)$/.test(l));
    if(rows.length===1)return createHash('sha256').update('FrameAI/place/v1/'+rows[0].slice(0,36)).digest('hex');
  }catch{}
  return '';
}

export class Presence {
  constructor(memory,wifi,emit){
    Object.assign(this,{memory,wifi,emit});
    this.name=puppyName;
    this.queue=Promise.resolve();
  }
  sync(command){
    if(command!==undefined){
      if(!['name','visit','bind','bindLast','forgetPlace'].includes(command?.op))return Promise.resolve(false);
      if(['name','visit','bind'].includes(command.op)&&!profileLabel(command.value,command.op!=='name'))return Promise.resolve(false);
    }
    this.queue=this.queue.then(()=>this.apply(command)).catch(()=>{
      if(!this.closed)this.emit({type:'warning',code:'PROFILE_FAILED'});
      return false;
    });
    return this.queue;
  }
  async apply(command){
    if(this.closed)return false;
    let {op,value}=command||{};
    const store=this.memory,settings=store?.act();
    const remember=!!settings?.enabled;
    const hasPlaces=remember&&settings.places.length>0;
    const network=(hasPlaces||this.visiting||op==='visit'||op==='bind')?await this.wifi():'';
    if(this.closed)return false;
    if(network!==this.network){this.visit='';this.visiting=false;this.network=network}
    // Voice activity detection can turn one request into two independent transcripts.
    if(op==='bindLast'){
      if(!this.visiting||!this.visit||Date.now()-this.visitAt>60000||!network||!remember){
        this.emit({type:'warning',code:'PLACE_NOT_LINKED'});
        return false;
      }
      op='bind';value=this.visit;
    }
    let saved=false;
    if(op==='name'){
      if(remember){store.act({op:'name',text:value});saved=true}
      this.name=value;
    }else if(op==='bind'||op==='visit'){
      this.visiting=true;this.visit=value;this.visitAt=Date.now();
      if(op==='bind'&&remember&&network){
        store.bind(network,value);this.visit='';this.visiting=false;saved=true;
      }
    }else if(op==='forgetPlace'){
      if(remember&&network)store.unbind(network);
      this.visit='';this.visiting=false;
    }
    const current=remember?store.inspect(network):{};
    this.name=current.name||this.name;
    const place=this.visit||current.place||'';
    const linked=!!place&&!this.visit;
    if(command||place!==this.place||linked!==this.linked||!this.sent){
      this.place=place;this.linked=linked;this.sent=true;
      this.emit({type:'profile',name:this.name,place,linked,op,saved});
    }
    return true;
  }
}
