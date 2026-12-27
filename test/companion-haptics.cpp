// Test the production contact and envelope code, without an XR session or any
// motor output. Geometry mode builds this in a temporary directory on Frame.
#define xrApplyHapticFeedback simulatedApply
#define xrStopHapticFeedback simulatedStop
#define main companionMain
#include "dog.cpp"
#undef main
#undef xrApplyHapticFeedback
#undef xrStopHapticFeedback
int activeMotors[2]{},pulses[2]{};
int indexOf(const XrHapticActionInfo* info){
 require(info->type==XR_TYPE_HAPTIC_ACTION_INFO&&info->subactionPath==XR_NULL_PATH,"action path");
 for(int h:{0,1})if(info->action==attention.pad[h].motor)return h;
 throw runtime_error("unknown hand");
}
extern "C" XRAPI_ATTR XrResult XRAPI_CALL simulatedApply(XrSession,const XrHapticActionInfo* info,const XrHapticBaseHeader* header){
 auto* v=reinterpret_cast<const XrHapticVibration*>(header);
 require(v->type==XR_TYPE_HAPTIC_VIBRATION&&v->duration==48000000&&v->frequency>0&&
         v->amplitude>=.018f&&v->amplitude<=.68f,"XR motor header");
 int h=indexOf(info);activeMotors[h]=1;++pulses[h];return XR_SUCCESS;
}
extern "C" XRAPI_ATTR XrResult XRAPI_CALL simulatedStop(XrSession,const XrHapticActionInfo* info){
 activeMotors[indexOf(info)]=0;return XR_SUCCESS;
}
using Motor=PetHaptics;
using Hand=PetHaptics::Touch;
constexpr float dt=1.f/120;
Hand back(){
 return {Comfort::Back,false,true,.8f,{},Y,Z};
}
struct Stats {float mean=0,lo=1,hi=0,hz=0;};
Stats stroke(Hand hand,float speed,int setting=2,int rate=120){
 Motor::Channel motor;
 Motor::Rhythm life;
 Stats result;
 float step=1.f/rate;
 for(int k=0;k<rate*4;k++){
  life.tick(k*step,step,.45f,k*step*6);
  hand.start=Z*(speed*k*step);
  auto p=motor.feel(hand,life,step,setting);
  require(isfinite(p.strength)&&p.strength>=0&&p.strength<=.68f&&isfinite(p.hz),"pulse range");
  if(k>=rate){
   result.mean+=p.strength/(rate*3);
   result.hz+=p.hz/(rate*3);
   result.lo=min(result.lo,p.strength);result.hi=max(result.hi,p.strength);
  }
 }
 return result;
}
int main(){
 auto still=stroke(back(),0),forward=stroke(back(),-.30f),reverse=stroke(back(),.30f);
 auto soft=stroke(back(),-.30f,1),strong=stroke(back(),-.30f,3);
 auto ear=back();ear.ear=true;ear.zone=Comfort::Head;
 auto belly=back();belly.zone=Comfort::Belly;
 auto tail=back();tail.zone=Comfort::Tail;
 auto light=back();light.pressure=.04f;
 require(still.hi>still.lo+.08f&&still.mean<forward.mean*.5f,"rest heartbeat");
 require(forward.hi-forward.lo>.06f&&reverse.mean>forward.mean*1.22f,"grain and direction");
 require(stroke(ear,-.30f).mean<forward.mean*.8f&&stroke(ear,-.30f).hz>forward.hz,"ear");
 require(stroke(belly,0).hi>still.hi&&stroke(tail,0).hi<still.hi,"belly / tail");
 require(stroke(light,-.30f).mean<forward.mean*.81f,"pressure");
 require(stroke(back(),0,0).hi==0&&soft.mean<forward.mean&&strong.mean>forward.mean,"settings");
 for(int hz:{72,90,120,144})require(abs(stroke(back(),-.30f,2,hz).mean-forward.mean)<.014f,"frame rate dependence");
 printf("amplitude rest %.3f-%.3f with %.3f against %.3f ear %.3f light %.3f strong %.3f\n",
   still.lo,still.hi,forward.mean,reverse.mean,stroke(ear,-.30f).mean,soft.mean,strong.mean);
 Interaction::Pointer pads[2];
 bool blocked[2]{};
 Comfort care;
 Hand pairIn[2]{};
 auto gesture=[&](float value,int zone=Comfort::Back,bool valid=true){
  pads[0].trigger(valid,value);
  pairIn[0]=back();pairIn[0].zone=zone;
  Motor::interact(care,pairIn,pads,blocked,dt);
  return pairIn[0].scratch;
 };
 require(gesture(0)==0&&pairIn[0].zone==Comfort::Back,"resting hand needs no button");
 require(gesture(.6f)>0,"first press");
 float peak=0;
 for(int k=0;k<120;k++){
  float amount=gesture(k%2?.34f:.5f);
  peak=max(peak,amount);
  if(k>25)require(amount==0,"holding must not repeat");
 }
 require(peak>.9f,"gesture envelope");
 require(gesture(.15f)==0&&gesture(.7f)>0,"release and press again");
 require(gesture(0,0)==0&&gesture(.8f,0)==0&&gesture(.8f)==0,"held on entry");
 require(!gesture(0,0,false)&&!gesture(1),"held on tracking recovery");
 blocked[0]=true;
 gesture(0);require(!gesture(1)&&!pairIn[0].zone,"toy owns hand");
 blocked[0]=false;
 require(!gesture(1),"no surprise click after toy");
 pads[1].trigger(true,0);pads[1].trigger(true,.9f);
 pairIn[1]=belly;gesture(0);
 require(pairIn[1].scratch>0&&!pairIn[0].scratch&&care.scratched()==Comfort::Belly,"independent hand");
 Comfort::Rub tap;
 for(int rate:{72,90,120,144}){
  int pulses=0;bool active=false;
  for(int n=0;n<rate*2;n++){
   tap.step(Comfort::Back,n==0||n==rate/2||n==rate,1.f,1.f/rate);
   if(tap.amount>0&&!active)pulses++;
   active=tap.amount>0;
  }
  require(pulses==3&&!active,"one scratch per tap");
 }
 Motor::Channel idle,press;
 Motor::Rhythm beat;
 float extra=0;
 for(int n=0;n<120;n++){
  beat.tick(n*dt,dt,0,0);
  Hand tapHand=back();
  tap.step(tapHand.zone,n==30,1,dt);tapHand.scratch=tap.amount;
  auto base=idle.feel(back(),beat,dt,2);
  auto effect=press.feel(tapHand,beat,dt,2);
  extra=max(extra,effect.strength-base.strength);
  if(n>90)require(abs(base.strength-effect.strength)<.001f,"stop scratch and keep resting");
 }
 require(extra>.20f,"tactile scratch");
 puts("PASS buttonless contact / one scratch per press / no repeat / held on entry / independent toy guard");
 Motor::Channel stationary;
 Motor::Rhythm life;
 Motor::Output outputs[2];
 int sent[2]={},stopped[2]={};
 auto step=[&](int i,int frame,Hand hand,int level=2,bool ok=true){
  outputs[i].update(frame/120.,hand,life,dt,level,
   [&](Motor::Pulse p){require(p.strength>=.018f&&p.hz>0,"invalid output");sent[i]++;return ok;},
   [&]{stopped[i]++;});
 };
 for(int k=0;k<240;k++){
  life.tick(k*dt,dt,.5f,k*dt);
  stationary.feel(back(),life,dt,2);
  step(0,k,back());step(1,k,{});
 }
 require(stationary.travel==0,"stationary grip");
 require(sent[0]>25&&sent[0]<=100&&sent[1]==0&&stopped[1]==0,"separate hands, refresh budget");
 for(int k=240;k<360;k++){
  life.tick(k*dt,dt,.5f,k*dt);
  step(0,k,{});step(1,k,belly);
 }
 require(!outputs[0].running&&stopped[0]>0&&sent[1]>10,"release / handoff");
 step(1,360,belly,0);
 require(!outputs[1].running&&outputs[1].channel.held==0,"disable");
 for(int k=360;k<465;k++)step(0,k,back(),2,false);
 require(outputs[0].failures==1&&!outputs[0].running,"unsupported motor retry cooldown");
 Motor device;
 for(int h:{0,1})attention.pad[h].motor=reinterpret_cast<XrAction>(uintptr_t(h+1));
 Hand pair[]={back(),{}};
 for(int i=1;i<=60;i++)device.frame(i*dt,dt,pair,2,0,0);
 require(pulses[0]>0&&!pulses[1],"only left controller");
 pair[1]=back();
 for(int i=61;i<=90;i++)device.frame(i*dt,dt,pair,2,0,0);
 require(pulses[1]>0&&device.out[0].commands==pulses[0],"both controllers");
 pair[0]={};
 device.frame(91*dt,dt,pair,2,0,0);
 require(!activeMotors[0],"stop left on tracking loss");
 device.stop();
 require(!activeMotors[1]&&!device.out[1].channel.previous.zone,"focus lost");
 puts("PASS feedback hands / touch / grip / release / disabled / retry / 72-144 Hz / mock OpenXR");
}
