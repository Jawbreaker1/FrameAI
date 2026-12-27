// Floor-relative directions, never depth or navigable surfaces. All coordinates
// stay in this process. Only categorical descriptions reach the voice session.
export const furniture=['tv','soffa','fåtölj','bord','stol','bokhylla','säng','garderob','fönster','dörr','kamin','piano','kylskåp','skrivbord','golvlampa'];
const angle=(a,b)=>((a-b+540)%360)-180;
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const near=(a,b)=>distance(a,b)<.12&&Math.abs(angle(a.yaw,b.yaw))<9;
const directions=['framför','snett till höger framför','till höger om','snett till höger bakom','bakom','snett till vänster bakom','till vänster om','snett till vänster framför'];
export class Room {
  constructor(classify,now=()=>performance.now()){
    this.classify=classify;this.now=now;this.calls=0;this.clear();
  }
  clear(){
    this.job?.abort();this.job=null;
    this.current=this.steady=null;this.seen=[];this.visited=[];
  }
  pose(p){
    if(p?.paused){this.steady=null;return}
    if(!p||![p.epoch,p.x,p.z,p.yaw].every(Number.isFinite)||Math.abs(p.yaw)>180){this.clear();return}
    const at=this.now();
    if(this.current&&p.epoch!==this.current.epoch)this.clear();
    if(!this.steady||at-this.current.at>350||!near(p,this.steady))this.steady={...p,at};
    this.current={...p,at};
  }
  stable(){
    const t=this.now();
    return this.steady&&this.current&&t-this.current.at<=260&&t-this.steady.at>=380?this.steady:null;
  }
  // Sample the same stationary heading on BOTH sides of the JPEG read.
  scan(before,jpeg){
    if(!before||before!==this.stable()||this.job||this.calls>=8)return;
    const at=this.now(),p=this.current;
    if(this.visited.some(q=>distance(p,q)<.55&&Math.abs(angle(p.yaw,q.yaw))<32))return;
    this.calls++;
    const controller=this.job=new AbortController();
    const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(16000)]);
    this.classify(jpeg,signal).then(answer=>{
      if(this.job!==controller||signal.aborted||typeof answer!=='string')return;
      const label=answer.toLowerCase().trim();
      if(label!=='okänd'&&!furniture.includes(label))return;
      this.visited.push(p);
      if(label==='okänd')return;
      this.seen=this.seen.filter(q=>q.label!==label||Math.abs(angle(p.yaw,q.yaw))>35);
      this.seen.push({...p,label,at});
    }).catch(()=>{}).finally(()=>{if(this.job===controller)this.job=null});
  }
  recall(){
    const p=this.current,now=this.now();
    if(!p||now-p.at>350)return [];
    return this.seen.filter(q=>now-q.at<600000).map(q=>{
      const relative=angle(q.yaw,p.yaw);
      const side=distance(q,p)>.45||!this.stable()?'osäker riktning':
        directions[(8+Math.round(relative/45))%8]+' dig';
      return q.label+' ('+side+')';
    });
  }
}
