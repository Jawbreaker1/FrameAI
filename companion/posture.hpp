#pragma once
#include "pivot.hpp"
// Tracks were sampled from the licensed animations at 30 Hz. Interpolate
// between adjacent samples and re-orthogonalize the coordinate frame.
struct Posture {
 using Pose=array<Rigid,47>;
 struct Clip {
  vector<Pose> keys;
  float duration()const{return (keys.size()-1)/30.f;}
  Rigid sample(int i,float tm)const{
   float frame=clamp(tm*30,0.f,float(keys.size()-1));
   unsigned k=min(unsigned(frame),unsigned(keys.size()-2));
   return mix(keys[k][i],keys[k+1][i],frame-k);
  }
 } clips[6];
 static Rigid mix(Rigid a,Rigid b,float f){
  if(f<=0)return a;
  if(f>=1)return b;
  auto blend=[&](V x,V y){return x+(y-x)*f;};
  V x=blend(a.r.x,b.r.x).unit(),z=x.cross(blend(a.r.y,b.r.y)).unit();
  return {{x,z.cross(x),z},blend(a.t,b.t)};
 }
 template<typename Read>void read(Read& block){
  int i=0;
  for(unsigned n:{121,33,46,67,114,56}){
   unsigned frames;block(&frames,4);require(frames==n,"clip mismatch");
   auto& c=clips[i++];c.keys.resize(n+1);block(c.keys.data(),(n+1)*sizeof(Pose));
  }
 }
 enum {Sit,Stand,Walk,Sniff,Bow,Lie,Come,Belly,Scratch,Fetch,Inspect}; // Internal actions cannot be requested by the voice.
 bool visited=false;
 int approachId=0;
 // 1 preparing, 2 walking, 3 beside the goal, 4 unable to reach it.
 int approachState(V here,V goal)const{
  if(!approachId)return 0;
  if(!visited||pivot.active())return 1;
  if(request==Inspect)return actual()==Walk?2:1;
  V gap=goal-here;gap.y=0;
  if(gap.len()>.51f)return 4;
  return actual()==Stand?3:1;
 }
 V destination{};
 static constexpr float pickupRange=.377f;
 bool reverse=false;
 V offset{};
 float facing=0;
 Pivot pivot;
 bool arrived=false,orienting=false,returning=false;
 float beforeWalk=0;
 int request=Sit,lastId=-1,perform=Stand;
 float sit=1,lie=0,clock=0,weight=0,headFree=1,travel=0,from=0,dest=0;
 void reset(){
  // Relocating the floor anchor must not eat the first command or sit a lying dog up.
  offset={};facing=0;arrived=visited=false;approachId=0;
  travel=0;pivot={};orienting=returning=false;
  if(perform==Walk||perform==Come||perform==Fetch||request==Fetch||perform==Inspect||request==Inspect){perform=request=Stand;clock=weight=0;}
 }
 int actual()const{
  if(pivot.active()||returning)return 6;
  if(perform==Fetch||perform==Inspect)return request==perform&&weight>.22f?Walk:6;
  if(perform==Come)return request==Come&&weight>.22f?8:6;
  if(arrived&&perform==Stand&&request==Stand&&sit==0&&lie==0)return 9;
  if(perform!=Stand)return perform==request&&weight>.22f?perform:6;
  if(lie==1&&request==Lie)return Lie;
  if(lie==0&&sit==1&&request==Sit)return Sit;
  if(lie==0&&sit==0&&request==Stand)return Stand;
  return 6; // transition, no completed movement yet
 }
 V root(V anchor,V front)const{return anchor+offset+(ry(1.19f)*front)*travel;}
 static float deltaYaw(float a){return atan2f(sinf(a),cosf(a));}
 static float angle(V front,V delta){return atan2f(front.x*delta.z-front.z*delta.x,front.dot(delta));}
 void update(float dt,V anchor={},V front=Z,V eye={},V target={},bool object=false,bool screen=false,bool handsBusy=false,const V* pickup=nullptr,bool investigate=false,int directed=0){
  auto approach=[dt](float& x,float wanted,float seconds){x+=clamp(wanted-x,-dt/seconds,dt/seconds);};
  V here=root(anchor,front);
  V delta=eye-here;delta.y=0;
  float distance=delta.len();
  if(distance>.68f)arrived=false;
  if(lastId!=cue.serial){
   request=cue.action==Belly?Lie:cue.action==Scratch?Sit:cue.action;
   lastId=cue.serial;arrived=false;
   if(request==Sniff&&pickup){request=Fetch;orienting=false;}
   returning=false;
   if(request==Walk)beforeWalk=facing;
   if(request==Walk||request==Come)orienting=false;
  }
  // A floor observation is an estimate, never a collision map. Approach
  // once, stay close to the anchor and keep clear of the wearer in plan.
  if(directed!=approachId){
   if(request==Inspect)request=Stand;
   approachId=directed;visited=false;
  }
  if(!investigate){
   if(request==Inspect||(visited&&request==Sniff&&cue.action!=Sniff))request=Stand;
   visited=false;
  }else if(!visited&&perform==Stand&&(request==Stand||request==Sit||(directed&&request==Lie))&&!handsBusy){
   visited=true;
   V path=target-here;path.y=0;
   float gap=path.len()-.44f;
   if(directed&&gap<=.055f){
    // Already within nose range. Do not walk through or back away from it.
    request=Stand;arrived=false;
   }else if(gap>.055f&&gap<(directed?3.60f:1.10f)&&target.y<=anchor.y+(directed?1.85f:.58f)){
    V step=path.unit()*(directed?gap:min(gap,.43f));
    V closest=step*clamp(delta.dot(step)/step.dot(step),0.f,1.f);
    if((delta-closest).len()>.49f&&(here+step-anchor).len()<(directed?3.60f:.95f)){
     destination=here+step;request=Inspect;returning=arrived=orienting=false;
    }
   }
  }
  V remaining=destination-here;remaining.y=0;
  if(request==Inspect&&(handsBusy||distance<.47f||
     (delta-remaining*clamp(delta.dot(remaining)/max(.0001f,remaining.dot(remaining)),0.f,1.f)).len()<.47f))request=Stand;
  // Match the root to the measured bite in the sniff clip. The floor
  // anchor never moves. Losing the toy to a controller cancels the approach.
  V toToy=pickup?*pickup-here:V{};toToy.y=0;
  const float range=toToy.len(),gap=range-pickupRange;
  if(request==Fetch&&!pickup)request=Stand;
  if(pivot.active()){
   pivot.advance(dt,facing);headFree=1;return;
  }
  if(perform!=Stand&&request!=perform){
   approach(weight,0,.24f);
   headFree=1-weight;
   if(weight<=0)perform=Stand;
   return;
  }
  // Facing and locomotion are distinct. Rise before a large pivot, then
  // return to the requested posture. Never rotate a planted sitting rig.
  const bool stationary=request==Sit||request==Lie||request==Stand;
  V offsetToTarget=(object?target:eye)-here;offsetToTarget.y=0;
  float turn=0;
  if(perform==Stand){
   if(request==Inspect){
    turn=remaining.len()>.02f?angle(ry(facing)*front,remaining):0.f;
   }else if(request==Fetch){
    turn=range>.025f?angle(ry(facing)*front,toToy):0.f;
    if(abs(turn)<.03f&&abs(gap)<.012f){request=Sniff;turn=0;}
   }else if(request==Walk){
    turn=deltaYaw((travel<.19f?1.19f:-1.95159265f)-facing);
   }else if(request==Come&&distance>.545f){
    turn=angle(ry(facing)*front,delta);
   }else if(stationary&&returning){
    turn=deltaYaw(beforeWalk-facing);
    if(abs(turn)<.03f)returning=false;
   }else if(stationary&&!handsBusy&&offsetToTarget.len()>.09f&&(object||orienting)){
    turn=angle(ry(facing)*front,offsetToTarget);
    float threshold=object?(screen?.17f:.65f):.28f;
    if(abs(turn)<threshold){turn=0;if(!object)orienting=false;}
    else if(object)orienting=true;
   }
  }
  const bool rotate=abs(turn)>.03f;
  bool down=!rotate&&(request==Sit||request==Lie);
  approach(lie,down&&request==Lie&&sit>=1?1.f:0.f,clips[5].duration());
  if(lie==0)approach(sit,down?1.f:0.f,clips[2].duration());
  if(rotate&&sit==0&&lie==0){
   pivot.begin(facing,turn);headFree=1;return;
  }
  if(!down&&sit==0&&perform==Stand&&!stationary){
   clock=weight=0;perform=request;
   if(perform==Walk){from=travel;dest=travel<.19f?.39f:0.f;}
  }
  if(perform!=Stand){
   clock+=dt;
   if(perform==Inspect){
    const float gap=remaining.len();
    if(gap<.008f||clock>(directed?12.f:2.2f)){
     V toward=target-here;toward.y=0;
     perform=Stand;weight=clock=0;
     request=(!directed&&toward.len()<.54f&&target.y<anchor.y+.32f)?Sniff:Stand;
    }else{
     float stride=.39f/clips[1].duration();
     weight=ease(clock/.18f)*ease(gap/.08f);
     offset=offset+remaining.unit()*min(gap,dt*stride*ease(clock/.20f));
    }
   }else if(perform==Fetch){
    reverse=gap<0;
    if(abs(gap)<.012f||clock>11.f){
     request=abs(gap)<.012f?Sniff:Stand;
     perform=Stand;weight=clock=0;
    }else{
     float stride=.39f/clips[1].duration();
     weight=ease(clock/.18f)*ease(abs(gap)/.08f);
     V step=range>.025f?toToy.unit():ry(facing)*front;
     offset=offset+step*copysignf(min(abs(gap),dt*stride*ease(clock/.20f)),gap);
    }
   }else if(perform==Come){
    float error=angle(ry(facing)*front,delta);
    if(distance<=.545f||clock>12.f){
     arrived=distance<=.545f;perform=request=Stand;weight=0;
    }else if(abs(error)>.39f){
     // The user moved during recall. Plant before turning again.
     approach(weight,0,.17f);
     if(weight<=0)pivot.begin(facing,error);
    }else{
     facing+=clamp(error,-dt*1.6f,dt*1.6f);
     weight=ease(clock/.23f)*ease((distance-.54f)/.095f);
     float stride=.39f/clips[1].duration();
     offset=offset+delta.unit()*min(distance-.54f,dt*stride*ease(clock/.32f));
    }
   }else if(perform==Walk){
    const float duration=clips[1].duration();
    travel=from+(dest-from)*sat(clock/duration);
    weight=pulse(clock,0,.18f,duration-.16f,duration+.08f);
    if(clock>=duration+.08f){perform=request=Stand;weight=0;returning=true;}
   }else{
    float duration=clips[perform].duration();
    weight=pulse(clock,0,.44f,duration-.43f,duration);
    if(clock>=duration){perform=request=Stand;weight=0;}
   }
  }
  headFree=1-weight*(perform==Sniff||perform==Bow?.96f:.64f);
 }
 Rigid sample(int i,float time,Rigid seated)const{
  if(i>=29&&i<=32)return seated; // voice owns the jaw, tongue and lip controls
  if(lie>0)return mix(seated,clips[5].sample(i,lie*clips[5].duration()),ease(lie*6));
  if(sit>0)return mix(clips[2].sample(i,sit*clips[2].duration()),seated,ease((sit-.82f)/.18f));
  Rigid idle=clips[0].sample(i,fmodf(time,clips[0].duration()));
  if(perform==Stand||pivot.active())return idle;
  bool walking=perform==Walk||perform==Come||perform==Fetch||perform==Inspect;
  const auto& clip=clips[walking?1:perform];
  float tm=walking?fmodf(clock,clip.duration()):clock;
  if(perform==Fetch&&reverse)tm=clip.duration()-tm;
  return mix(idle,clip.sample(i,tm),weight);
 }
};
