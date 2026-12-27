// Time and capacity are both bounded. No references to prior sessions or disk.
export class RecentSight {
  constructor(open,now=()=>performance.now()){
    this.open=open;this.now=now;this.samples=[];this.bytes=0;
  }
  trim(){
    while(this.samples.length&&(this.samples[0].at<this.now()-6000||
           this.samples.length>25||this.bytes>8*1024*1024))
      this.bytes-=this.samples.shift().jpeg.length;
  }
  add(jpeg){
    if(!Buffer.isBuffer(jpeg)||jpeg.length<4||jpeg.length>3*1024*1024||
       jpeg.readUInt16BE()!==0xffd8||jpeg.readUInt16BE(jpeg.length-2)!==0xffd9)return;
    // The mirror can feed us far more than 30 Hz. Keep a rolling newest
    // slot between historical samples so the 25 slots still cover speech onset.
    const at=this.now(),a=this.samples;
    if(a.length>=2&&a.at(-1).at-a.at(-2).at<220)this.bytes-=a.pop().jpeg.length;
    a.push({at,jpeg});this.bytes+=jpeg.length;this.trim();
  }
  // A move just before a long question can fall outside a fixed 4.5 s
  // offset. Reuse the oldest eligible sample in the existing bounded ring.
  comparisonStart(anchor){
    this.trim();
    return this.samples.find(({at})=>anchor-at>=800&&anchor-at<=6000);
  }
  previous(ages,anchor=this.now()){
    this.trim();
    const seen=new Set(),result=[];
    for(const age of ages){
      const target=anchor-age;
      const frame=this.samples.findLast(x=>x.at<=target&&target-x.at<390);
      if(frame&&!seen.has(frame)){seen.add(frame);result.push(frame)}
    }
    return result;
  }
  // The caller refreshes the lease only while both body and client report visibility.
  renew(){
    if(!this.reader&&this.now()>=(this.retryAt??0)){
      const reader=this.reader=new AbortController();
      const push=jpeg=>{if(reader===this.reader&&!reader.signal.aborted)this.add(jpeg)};
      this.open(reader.signal,push).catch(()=>{}).finally(()=>{
        if(reader!==this.reader)return;
        this.retryAt=this.now()+5000;this.clear();
      });
    }
  }
  clear(){
    this.reader?.abort();this.reader=null;
    this.samples.length=0;this.bytes=0;
  }
  async latest(signal,fallback){
    const reader=this.reader;
    if(!reader)return {jpeg:await fallback(signal,true),at:this.now()};
    const start=this.now();
    while(this.reader===reader&&this.now()-start<850){
      signal.throwIfAborted();
      const [frame]=this.previous([0]);
      if(frame)return frame;
      await new Promise(resolve=>setTimeout(resolve,22));
    }
    signal.throwIfAborted();
    if(this.reader===reader){
      this.retryAt=this.now()+5000;this.clear();
    }
    if(this.reader)throw Error('STALE');
    return {jpeg:await fallback(signal,true),at:this.now()};
  }
}
