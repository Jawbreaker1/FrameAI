import {randomUUID} from 'node:crypto';
import {parseIdea,contextFor} from './curiosity.mjs';

const clean=(s,n)=>typeof s==='string'&&s.trim().length<=n&&!/[\p{C}<>@]|https?:|\d{5}/iu.test(s)?s.trim():'';
const key=s=>s.toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const scopes={work:'premise characters spoiler free',object:'design purpose',activity:'background basics'};

export function sceneNote(raw){
  let x;
  try{x=JSON.parse(raw)}catch{return}
  const seen=clean(x?.seen,180),clue=clean(x?.clue,120);
  if(!seen||!clue||key(seen)===key(clue)||x?.clear!==true)return;
  const note={seen,clue};
  // Preserve the full published title while reducing punctuation to safe keyword boundaries.
  const subject=clean(x.subject,52).replace(/[:’']/gu,' ').replace(/\s+/gu,' ').trim();
  if(x.public===true&&typeof x.kind==='string'&&Object.hasOwn(scopes,x.kind)&&
     subject.length>=3&&/^[\p{L}\p{M} -]+$/u.test(subject)&&key(subject).length>=3){
    note.subject=subject;note.kind=x.kind;
  }
  if(x.changed===true)note.change=clean(x.change,120);
  return note;
}

// The visual reader has no tools. Only a separate, corroborated, filtered public
// subject may reach the ordinary curiosity budget. Never pass the private note.
export class SceneNotes {
  constructor(s,read,now=()=>performance.now()){
    this.s=s;this.read=read;this.now=now;this.next=0;this.count=0;this.history=[];this.epoch=0;
  }
  valid(){
    const s=this.s;
    return s.sightAllowed&&s.sharing&&!s.done&&Date.now()-s.canSee<1500&&Date.now()-s.lastPose<1500;
  }
  start(frameId,turns,turn=0){
    const s=this.s,view=s.view;
    if(!this.valid()||!view||view.id!==frameId||this.now()-view.at>2100||s.inspection||
       this.pending||this.now()<this.next||this.count>=(s.activity?96:18))return 409;
    const [before]=s.recent.previous([2450],view.at);
    const context=contextFor(this.allowed?turns:[],[]);
    const task=this.pending=new AbortController();
    const epoch=this.epoch;
    const signal=AbortSignal.any([task.signal,AbortSignal.timeout(16000)]);
    // Capture the opening promptly, then leave room for several hours.
    this.count++;this.next=this.now()+(s.activity&&this.count>=4?120000:12000);
    void Promise.resolve().then(()=>this.read(view.jpeg,before?.jpeg,signal)).then(raw=>{
      if(this.pending!==task||signal.aborted||!this.valid()||this.now()-view.at>18000)return;
      // In long mode adjacent probes may be farther apart than the 90 s
      // live view. Keep only a public topic match key for one further probe.
      const prior=this.candidate;
      this.forgetCandidate();
      const note=sceneNote(raw);
      if(!note)return;
      if(!before)delete note.change;
      this.history=this.history.filter(x=>this.now()-x.at<90000).slice(-3);
      const old=this.history.at(-1);
      const repeat=old&&key(old.seen)===key(note.seen)&&key(old.clue)===key(note.clue);
      const item={...note,at:view.at};
      this.history.push(item);
      clearTimeout(this.pruneAt);
      this.schedulePrune();
      const age=Math.ceil(this.now()-item.at);
      s.emit({type:'scene',note,age,novel:!repeat,frameId,turn});
      if(!note.subject)return;
      const topic=key(note.subject);
      if(this.topic&&this.topic!==topic)this.stopSearch(false);
      this.topic=topic;
      const spoken=context.samtal.some(t=>(' '+key(t)+' ').includes(' '+topic+' '));
      const repeated=s.activity?
        prior?.topic===topic&&prior.kind===note.kind&&view.at-prior.at<=165000:
        old?.subject&&old.kind===note.kind&&key(old.subject)===topic;
      if(s.activity&&this.allowed&&this.epoch===epoch){
        this.candidate={topic,kind:note.kind,at:view.at};
        this.topicTimer=setTimeout(()=>this.forgetCandidate(),165000);
        this.topicTimer.unref();
      }
      if(this.allowed&&this.epoch===epoch&&(spoken||(repeated&&(note.kind==='work'||!!note.change))))this.learn(note,context);
    }).catch(()=>{}).finally(()=>{if(this.pending===task)this.pending=null});
    return 202;
  }
  schedulePrune(){
    if(!this.history.length){this.topic=null;return}
    const wait=Math.max(1,this.history[0].at+90000-this.now());
    this.pruneAt=setTimeout(()=>{
      this.history=this.history.filter(x=>this.now()-x.at<90000);
      this.schedulePrune();
    },wait);
    this.pruneAt.unref();
  }
  corroborate(text){
    const note=this.history.at(-1);
    if(!this.allowed||!note?.subject||this.now()-note.at>45000)return;
    const context=contextFor([text],[]);
    if(context.samtal.some(t=>(' '+key(t)+' ').includes(' '+key(note.subject)+' ')))this.learn(note,context);
  }
  learn(note,context){
    const s=this.s,c=s.curiosity;
    if(!this.valid()||!this.allowed||!c||this.job||s.lookups.active.size||c.current||c.searches>=2)return;
    const query=note.subject+' '+scopes[note.kind];
    const idea=parseIdea(JSON.stringify({act:'search',public:true,query,idea:'Gemensamt ämne'}),
      context,[s.profile?.name,s.profile?.place]);
    if(!idea||c.topics.some(t=>key(t)===key(query)))return;
    const id='scene_'+randomUUID();
    this.job={id,topic:this.topic,subject:note.subject,at:this.now()};
    if(s.lookups.start(id,idea.query,'',true)!==202){this.job=null;return}
    c.topics.push(idea.query);c.searches++;
  }
  result(e){
    const job=this.job;
    if(!job||job.id!==e.job||['started','progress'].includes(e.status))return;
    this.job=null;
    if(!this.allowed||!this.valid()||this.topic!==job.topic||e.status!=='ready'||
       this.now()-job.at>90000||!e.sources?.length)return;
    const summary=clean(e.summary,680);
    if(summary)this.s.emit({type:'background',subject:job.subject,summary,sources:e.sources});
  }
  forgetCandidate(){
    clearTimeout(this.topicTimer);this.candidate=null;
  }
  stopSearch(revoke=true){
    if(revoke){this.epoch++;this.forgetCandidate()}
    if(this.job)void this.s.lookups.cancel(this.job.id);
    this.job=null;
  }
  allow(on){
    const wasAllowed=this.allowed;
    this.allowed=!!(on&&this.s.curiosity);
    if(wasAllowed&&!this.allowed)this.stopSearch();
  }
  pause(){this.pending?.abort();this.pending=null}
  clear(){
    clearTimeout(this.pruneAt);this.forgetCandidate();this.allow(false);this.pause();this.history.length=0;this.topic=null;
  }
}
