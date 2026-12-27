#pragma once
// Local controller output only. No XR call is made for a bare hand, a gaze,
// the web panel's simulated pet button, or an unpressed pointing ray.
struct PetHaptics {
 struct Touch {
  int zone=0;
  bool ear=false,palm=false;
  float pressure=0;
  V start{},normal{},forward{};
  float scratch=0,side=0;
 };
 template<class Lab>static Touch contact(const Interaction::Pointer& p,const Lab& lab){
  if(!p.palmValid&&!p.valid)return {};
  // OpenXR grip pose follows the fist even when pointing away from the animal.
  // If the runtime only has aim, approximate the hand near the aim origin.
  V position=p.palmValid?p.palm:p.start+p.dir*.055f;
  Comfort::Surface surface;
  int zone=lab.care.hit(lab,position,{},nullptr,&surface,p.palmValid?.036f:.03f);
  if(!zone)return {};
  float side=clamp((position-lab.face).dot(lab.basis.x)/.058f,-1.f,1.f);
  return {zone,surface.ear,p.palmValid,sat(surface.depth/.027f),position,surface.normal,lab.basis.z,0,side};
 }
 static int interact(Comfort& care,Touch (&hands)[2],const Interaction::Pointer (&pads)[2],
                     const bool (&blocked)[2],float dt){
  int touched=0;
  for(int h:{0,1}){
   auto& hand=hands[h];
   if(blocked[h])hand={};
   care.rub[h].step(hand.zone,pads[h].pressed,hand.side,dt);
   hand.scratch=care.rub[h].amount;
   if(!touched)touched=hand.zone;
  }
  return care.scratched()?care.scratched():touched;
 }
 struct Pulse {float strength=0,hz=0;};
 struct Rhythm {
  float phase=0,heart=0,breath=0,wag=0;
  void tick(float t,float dt,float excitement,float tailPhase){
   breath=.5f+.5f*Comfort::breathing(t);
   wag=.5f+.5f*sinf(tailPhase);
   // One continuous clock for both hands, even if they land at different times.
   phase=fmodf(phase+dt*(1.22f+.4f*sat(excitement)+.08f*(breath-.5f)),1.f);
   auto beat=[&](float at,float width){
    float x=(phase-at)/width;return expf(-x*x);
   };
   heart=beat(.19f,.069f)+.61f*beat(.39f,.055f);
  }
 } rhythm;
 struct Channel {
  Touch previous{};
  V velocity{};
  float held=0,pressure=0,travel=0,amplitude=0,frequency=0;
  Pulse feel(const Touch& hand,const Rhythm& life,float dt,int setting){
   if(!hand.zone||!setting||!(dt>0&&dt<=.08f)||!isfinite(hand.pressure)||
      !isfinite(hand.start.len()+hand.normal.len()+hand.scratch)){
    *this={};return {};
   }
   const bool first=!previous.zone;
   // A tracking source change or moving joint must not manufacture a stroke.
   V motion{};
   if(!first&&hand.palm==previous.palm){
    V delta=hand.start-previous.start;
    if(delta.len()<.09f&&dt>.001f){
     V tangent=delta-hand.normal*delta.dot(hand.normal);
     motion=tangent*(1.f/dt);
    }
   }
   previous=hand;
   velocity=velocity+(motion-velocity)*(1-expf(-dt*36));
   float speed=clamp(velocity.len()-.015f,0.f,.85f);
   float stroke=ease(speed/.28f);
   float reverse=clamp(velocity.dot(hand.forward)/.23f,-1.f,1.f);
   held+=dt;
   pressure+=(hand.pressure-pressure)*(1-expf(-dt*27));
   // Spatial grain follows the distance travelled, slowing to zero on rest.
   // Mix unequal wavelengths instead of repeating a uniform motor pulse.
   bool belly=hand.zone==Comfort::Belly,tail=hand.zone==Comfort::Tail;
   float pitch=hand.ear?.025f:belly?.055f:tail?.029f:.038f;
   travel+=dt*min(13.f,speed/pitch);
   float grain=.68f+.21f*sinf(6.283185f*travel+.8f*sinf(1.7f*travel))+
               .11f*sinf(3.88f*travel+1.6f);
   float coat=hand.ear?.54f:belly?.59f:tail?.83f:hand.zone==Comfort::Rump?1.09f:1.f;
   float warmth=belly?1.28f:hand.zone==Comfort::Back?1.f:tail?.30f:hand.ear?.38f:.64f;
   float skin=warmth*(.009f+.044f*life.breath*life.breath+.137f*life.heart);
   if(tail||hand.zone==Comfort::Rump)skin+=.064f*life.wag*life.wag;
   float brush=coat*stroke*(.13f+.285f*grain)*(1+.22f*reverse);
   float settle=.115f*expf(-held*14.f);
   float gain=setting==1?.56f:setting==3?1.36f:1.f;
   float rub=hand.scratch*(hand.ear?.21f:.33f);
   float target=min(.68f,gain*((.57f+.43f*pressure)*(skin+brush+settle)+rub));
   amplitude+=(target-amplitude)*(1-expf(-dt*(target>amplitude?60:34)));
   float hz=72.f+61.f*hand.scratch+stroke*(hand.ear?108.f:belly?42.f:79.f)+18.f*grain+9.f*reverse;
   frequency=first?hz:frequency+(hz-frequency)*(1-expf(-dt*22));
   return {amplitude,frequency};
  }
 };
 struct Output {
  Channel channel;
  double next=0;
  bool running=false;
  int commands=0,failures=0;
  template<class Send,class Stop>
  void update(double now,const Touch& hand,const Rhythm& life,float dt,int setting,Send send,Stop stop){
   Pulse v=channel.feel(hand,life,dt,setting);
   if(v.strength<.018f){
    if(running){stop();running=false;}
    return;
   }
   if(now<next)return;
   // A new waveform replaces the previous one. Pulses overlap at 72-120 Hz
   // frame rates, but expire by themselves if the process or XR session stalls.
   if(send(v)){
    next=now+.020;running=true;++commands;
   }else{
    if(running)stop();
    running=false;next=now+1.;++failures;
   }
  }
 } out[2];
 void frame(double now,float dt,const Touch (&hands)[2],int setting,float excitement,float tailPhase){
  rhythm.tick(float(now),dt,excitement,tailPhase);
  for(int h:{0,1}){
   auto action=attention.pad[h].motor;
   if(!action)continue;
   XrHapticActionInfo info{XR_TYPE_HAPTIC_ACTION_INFO,nullptr,action,XR_NULL_PATH};
   out[h].update(now,hands[h],rhythm,dt,setting,[&](Pulse v){
    XrHapticVibration pulse{XR_TYPE_HAPTIC_VIBRATION,nullptr,48000000,v.hz,v.strength};
    return xrApplyHapticFeedback(session,&info,reinterpret_cast<const XrHapticBaseHeader*>(&pulse))==XR_SUCCESS;
   },[&]{xrStopHapticFeedback(session,&info);});
  }
 }
 void stop(){
  for(int h:{0,1}){
   auto& o=out[h];
   if(o.running){
    XrHapticActionInfo info{XR_TYPE_HAPTIC_ACTION_INFO,nullptr,attention.pad[h].motor,XR_NULL_PATH};
    xrStopHapticFeedback(session,&info);
   }
   o.running=false;o.channel={};o.next=0;
  }
 }
};
