// Simulated attention for design tests. No OpenXR input, eye sample history or cloud calls.
const norm=v=>Math.hypot(...v);
const vector=v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite);
const unit=v=>v.map(x=>x/norm(v));
const offset=(a,b)=>a.map((x,i)=>x-b[i]);
const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);

// OpenXR world coordinates in metres. Only use depth when independently confirmed.
export function gazeTarget({enabled,tracked,origin,direction,face,radius,depth}) {
  if(!enabled || !tracked || ![origin,direction,face].every(vector) || norm(direction)<1e-6 ||
      !Number.isFinite(radius) || radius<=0) return null;
  const ray=unit(direction), v=offset(face,origin), t=dot(ray,v);
  const miss2=Math.max(0,dot(v,v)-t*t);
  const first=t-Math.sqrt(Math.max(0,radius*radius-miss2));
  const located=Number.isFinite(depth)&&depth>0;
  if(first>0 && miss2<=radius*radius && (!located||depth>=first)) {
    return {kind:'face',look:unit(offset(origin,face))};
  }
  if(!located) return {kind:'direction',look:ray};
  const point=origin.map((x,i)=>x+ray[i]*depth);
  const delta=offset(point,face);
  return norm(delta)<1e-6?null:{kind:'point',look:unit(delta)};
}

// The thresholds are trial values. Feed consecutive fresh samples in milliseconds.
// A single event per call lets playback cancel when the user's attention changes.
export function attention(){
  let current=null,start=0,last=-Infinity,stage=0,cooldown=-Infinity;
  return ({ms,target,silent,allowQuip=false,quiet=false,busy=false})=>{
    if(!Number.isFinite(ms)||ms<last) throw Error('Tid');
    const gap=ms-last; last=ms;
    if(!target||busy||(target.kind==='face'&&!silent)){
      current=null;
      return null;
    }
    if(!current||gap>120||current.kind!==target.kind||
        dot(current.look,target.look)<Math.cos(6*Math.PI/180)){
      current=target;start=ms;stage=0;
    }
    const age=ms-start;
    if(current.kind==='face'){
      if(!stage&&age>=900){stage=1;return 'meetEyes'}
      if(stage===1&&age>=1800){stage=2;return 'tilt'}
      if(stage===2&&age>=2800){
        stage=3;
        if(!quiet&&allowQuip&&ms>=cooldown){cooldown=ms+60000;return 'what'}
      }
    } else {
      if(!stage&&age>=220){stage=1;return 'eyes'}
      if(stage===1&&age>=500){stage=2;return 'head'}
    }
    return null;
  };
}
