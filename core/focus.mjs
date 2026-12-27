// Finalize image coordinates before crossing the local renderer pipe.
// No room coordinates or personal gaze data are used by the vision model.
export function location(raw){
  const valid=n=>Number.isFinite(n)&&n>=0&&n<=1;
  if(!raw||!['floor','near','far','screen'].includes(raw.range)||!valid(raw.x)||!valid(raw.y))return;
  const bottom=raw.range==='floor'?raw.bottom:raw.y;
  if(!valid(bottom)||bottom<raw.y)return;
  return {x:raw.x,y:raw.y,bottom,range:raw.range};
}

export function focusLine(op,id,spot){
  if(op==='clear'||op==='reset'||op==='disengage')return 'F '+op;
  if(!Number.isSafeInteger(id)||id<1||id>2147483647)return;
  const start='F '+id+' ';
  if(op==='begin'||op==='end')return start+(op==='begin'?0:-1);
  const target=location(spot);
  if(op==='approach'){
    if(target?.range!=='floor'||target.bottom-target.y<.014||target.bottom>=.995)return;
    return start+[8,target.x,target.y,target.bottom].join(' ');
  }
  const explore=op==='explore';
  if(!target||(!explore&&op!=='aim')||(explore&&target.range==='screen'))return;
  const code={floor:1,near:2,far:3,screen:4}[target.range];
  return start+[explore?code+4:code,target.x,target.y,target.bottom].join(' ');
}

export class SceneAttention {
  constructor(session,identify,enabled,now=()=>performance.now()){
    this.s=session;this.inspect=identify;this.enabled=enabled;this.now=now;
    this.serial=this.used=this.blockedUntil=this.next=0;
  }
  available(){
    const s=this.s;
    return s.sharing&&s.sightAllowed&&!s.done&&Date.now()-s.canSee<1500;
  }
  begin(){
    if(!this.available())return;
    const token=++this.serial;
    if(this.s.pet.focus('begin',token))return token;
  }
  end(token){
    return token&&this.available()&&this.s.pet.focus('end',token)?token:undefined;
  }
  cancelAuto(){
    this.auto?.abort();this.auto=null;
  }
  stopExploring(){
    if(this.exploring)this.s.pet.focus('disengage');
    this.exploring=false;
  }
  explore(view,raw){
    const spot=location(raw);
    if(!this.allowed||!this.s.roam||!spot||spot.range==='screen'||!view?.token||!this.available()||
       this.now()-view.at>8500||this.s.inspection||this.now()<this.blockedUntil)return false;
    this.cancelAuto();
    if(!this.s.pet.focus('explore',view.token,spot))return false;
    this.exploring=true;this.blockedUntil=this.now()+15000;
    return true;
  }
  manual(){
    this.stopExploring();
    this.cancelAuto();
    this.blockedUntil=this.now()+15000;
  }
  release(reset=false){
    this.exploring=false;
    this.cancelAuto();
    this.blockedUntil=this.now()+(reset?0:15000);
    this.s.pet.focus(reset?'reset':'clear');
  }
  // Directed walking is independent of permission for autonomous roaming.
  // Return a local token, never a claim that the dog has moved.
  approach(view,raw){
    const spot=location(raw);
    if(!view?.token||!this.available()||this.now()-view.at>8500||
       !focusLine('approach',view.token,spot))return;
    if(!this.s.pet.focus('approach',view.token,spot))return;
    this.blockedUntil=this.now()+16500;
    return view.token;
  }
  apply(view,raw,automatic=false){
    const spot=location(raw);
    if(!spot||!view?.token||!this.available()||this.now()-view.at>23000)return false;
    if(automatic&&(spot.range!=='screen'||!this.allowed||this.now()<this.blockedUntil))return false;
    if(!this.s.pet.focus('aim',view.token,spot))return false;
    this.blockedUntil=this.now()+(spot.range==='screen'?81000:13000);
    return true;
  }
  setAuto(allowed){
    this.allowed=this.enabled&&allowed;
    if(!this.allowed)this.cancelAuto();
  }
  // Inspect only an acknowledged, changed idle view. Do not start a camera
  // capture, an extra web search or an uncapped background loop.
  notice(frameId){
    const s=this.s,view=s.view;
    if(!this.allowed||!this.available()||s.inspection||this.auto||!view?.token||
       view.id!==frameId||!view.background||this.now()-view.at>2100||this.used>=6||
       this.now()<Math.max(this.blockedUntil,this.next))return false;
    const task=this.auto=new AbortController();
    const signal=AbortSignal.any([task.signal,AbortSignal.timeout(14000)]);
    this.used++;this.next=this.now()+18000;
    void Promise.resolve().then(()=>this.inspect(view.jpeg,'',signal,undefined,'notice',spot=>{
      if(!signal.aborted&&this.auto===task&&this.s.sightAllowed&&!s.inspection)this.apply(view,spot,true);
    })).catch(()=>{}).finally(()=>{if(this.auto===task)this.auto=null});
    return true;
  }
}
