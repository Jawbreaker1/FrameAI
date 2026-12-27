import {location} from './focus.mjs';
// Deliberation is isolated from live search. Only short public keywords may
// cross from the private context to a brand new, web-enabled thread.
import {sensitive,publicKeywords} from './privacy.mjs';
const tidy=t=>typeof t==='string'?t.normalize('NFC').trim().replace(/\s+/gu,' '):'';
const safe=t=>t.length>=4&&t.length<=180&&!sensitive(t,true);
export function contextFor(recent,items){
  const turns=Array.isArray(recent)?recent.slice(-4).map(tidy).filter(safe):[];
  const memory=items.filter(([kind,text])=>['intresse','upplevelse','skämt'].includes(kind)&&safe(text))
    .sort(([a],[b])=>Number(b==='intresse')-Number(a==='intresse')).slice(0,6).map(([k,t])=>[k,t]);
  return {samtal:turns,minnen:memory};
}
export function parseIdea(raw,context,privateTerms=[]){
  let parsed;
  try{parsed=JSON.parse(raw)}catch{return}
  const idea=tidy(parsed?.idea);
  if(!safe(idea))return;
  if(parsed.act==='explore'){
    const spot=location(parsed.spot),object=tidy(parsed.object),clue=tidy(parsed.clue);
    if(!context.explore||!spot||spot.range==='screen'||parsed.unique!==true||
       object.length<2||object.length>65||sensitive(object,true)||!safe(clue)||clue===object||
       [idea,object,clue].some(t=>/[<>]|frameai_/iu.test(t))||
       (spot.range==='floor'&&spot.bottom-spot.y<.014))return;
    return {act:'explore',idea,clue,object,spot};
  }
  if(!['search','join'].includes(parsed.act))return;
  if(parsed.act==='join')return {act:'join',idea};
  const query=tidy(parsed.query);
  const inputs=[...context.samtal,...context.minnen.map(i=>i[1])];
  if(parsed.public!==true||!safe(query)||!publicKeywords(query,privateTerms,inputs))return;
  return {act:'search',query,idea};
}

export class Curiosity {
  constructor(session,consider,now=()=>performance.now()){
    Object.assign(this,{session,consider,now});
    this.next=0;this.plans=0;this.searches=0;this.topics=[];
  }
  start(job,recent,includeMemory,frameId){
    const s=this.session;
    if(typeof job!=='string'||!/^idea_[a-f0-9-]{36}$/.test(job))return 400;
    const explore=!!(s.roam&&frameId&&s.focus?.allowed);
    if(this.current||this.plans>=(explore?18:6)||this.now()<this.next||s.done||s.inspection||s.lookups.active.size)return 409;
    const view=frameId?s.view:null;
    if(frameId&&(!s.sharing||!s.sightAllowed||!view||view.id!==frameId||
       this.now()-view.at>2000||Date.now()-s.canSee>=1500))return 409;
    const context=contextFor(recent,includeMemory===true?s.memory?.recall()||[]:[]);
    if(!view&&!context.samtal.length&&!context.minnen.length)return 409;
    if(explore)context.explore=true;
    context.tidigare=this.topics.slice(-8);
    this.next=this.now()+(explore?42000:90000);this.plans++;
    const controller=new AbortController();
    const current=this.current={job,fromView:!!view,explore,controller};
    const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(17000)]);
    const done=proposal=>{
      if(this.current!==current||s.done)return;
      const topic=proposal?.object||proposal?.query||proposal?.idea;
      if(signal.aborted||(view&&(!s.sharing||Date.now()-s.canSee>=1500))||
         this.topics.some(t=>t.toLowerCase()===topic?.toLowerCase()))proposal=null;
      if(proposal?.act==='search'&&(this.searches>=2||s.lookups.active.size))proposal=null;
      if(proposal?.act==='explore'&&(!explore||!s.focus.explore(view,proposal.spot)))proposal=null;
      if(proposal)this.topics.push(topic);
      this.current=null;
      s.emit({type:'idea',job,act:proposal?.act||'pass',idea:proposal?.idea,...(proposal?.act==='explore'?{object:proposal.object,clue:proposal.clue}:{})});
      if(proposal?.act==='search'){
        this.searches++;
        const status=s.lookups.start(job,proposal.query);
        if(status!==202)s.emit({type:'lookup',status:'failed',job,query:proposal.query});
      }
    };
    void Promise.resolve().then(()=>this.consider(view?.jpeg,context,signal)).then(
      result=>done(parseIdea(result,context,[s.profile?.name,s.profile?.place])),()=>done());
    return 202;
  }
  cancel(job){
    const task=this.current;
    if(task&&(!job||task.job===job)){
      this.current=null;task.controller.abort();
      this.session.emit({type:'idea',job:task.job,act:'pass'});
    }
    if(typeof job==='string'&&job.startsWith('idea_'))void this.session.lookups.cancel(job);
  }
}
