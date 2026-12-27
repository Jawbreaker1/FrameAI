// The renderer, tools, memory and /open stream belong to the call. Only the
// ephemeral voice session is replaced. A standby cannot emit user-visible events.
export function audioOffer(sdp){
  return typeof sdp==='string'&&sdp.startsWith('v=0')&&/^m=audio /m.test(sdp)&&
    /^m=application /m.test(sdp)&&!/^m=video /m.test(sdp);
}
export class VoicePair {
  constructor(Voice,emit,diag,dog,now=()=>performance.now()){
    Object.assign(this,{Voice,emit,diag,dog,now});
    this.next=0;this.attempts=0;this.closing=new Set();
  }
  slot(job){
    const slot={job};
    slot.voice=new this.Voice(e=>{
      if(this.closed)return;
      if(slot===this.main)return this.emit(e);
      if(slot!==this.spare)return;
      if(e.type==='answer'&&!slot.answered){
        slot.answered=true;
        this.emit({type:'spareAnswer',job,sdp:e.sdp});
      }
      if(e.type==='error')this.discard(job,true);
    },this.diag);
    return slot;
  }
  open(sdp){
    this.main=this.slot(null);
    return this.main.voice.open(sdp,this.dog);
  }
  prepare(job,sdp,locale){
    if(this.closed||!this.dog?.autoSwap||!this.main||job===this.main.job||this.spare||this.attempts>=3||this.now()<this.next)return 409;
    if(!audioOffer(sdp)||!locale)return 400;
    this.attempts++;this.next=this.now()+120000;
    try{
      const slot=this.spare=this.slot(job);
      slot.timer=setTimeout(()=>this.discard(job,true),55000);
      slot.timer.unref?.();
      Promise.resolve(slot.voice.open(sdp,{...this.dog,locale})).catch(()=>this.discard(job,true));
      return 202;
    }catch{this.discard(job);return 503}
  }
  retire(slot){
    if(!slot)return;
    clearTimeout(slot.timer);
    const task=Promise.resolve().then(()=>slot.voice.close()).catch(()=>{}).finally(()=>this.closing.delete(task));
    this.closing.add(task);
  }
  discard(job,failed=false){
    if(!this.spare||this.spare.job!==job)return;
    const slot=this.spare;this.spare=null;
    this.retire(slot);
    if(failed)this.emit({type:'spareFailed',job});
  }
  choose(job){
    if(this.closed)return 409;
    if(this.main?.job===job)return 204;
    if(!this.spare?.answered||this.spare.job!==job)return 409;
    const old=this.main;
    this.main=this.spare;this.spare=null;
    clearTimeout(this.main.timer);
    this.retire(old);
    return 204;
  }
  close(){
    if(!this.closed){
      this.closed=true;
      this.retire(this.main);this.retire(this.spare);
      this.main=this.spare=null;
    }
    return Promise.allSettled([...this.closing]);
  }
}
