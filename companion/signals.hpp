#include <sys/wait.h>
struct Profile {
 int writer=-1; pid_t child=-1;
 void apply(){
  if(access("./profile",X_OK))return;
  int keep[2],ack[2];
  if(pipe2(keep,O_CLOEXEC))return;
  if(pipe2(ack,O_CLOEXEC)){close(keep[0]);close(keep[1]);return;}
  child=fork();
  if(!child){
   dup2(keep[0],0);dup2(ack[1],1);
   execl("./profile","profile",(char*)nullptr);_exit(127);
  }
  close(keep[0]);close(ack[1]);
  writer=keep[1];
  char c=0;
  bool active=read(ack[0],&c,1)==1&&c=='1';close(ack[0]);
  printf("temporary display preference=%d\n",active);
 }
 ~Profile(){
  if(writer>=0)close(writer);
  if(child>0){
   int result=0;
   if(waitpid(child,&result,0)>0)printf("display cleanup result=%d\n",result);
  }
 }
};
#pragma once
// Private stdin from the local launcher. Never transports samples, text or gaze vectors.
#include "focus.hpp"
struct Cues {
 float jaw=0,round=0,tip=0,mood=0,listen=0;
 int mic=0,expression=0,action=0,serial=0;
 float strength=.85f;
} cue;
struct Mailbox {
 double last=0;
 string pending;
 Cues target{};
 bool active=false;
 void start(){
  active=true;last=now();
  require(fcntl(0,F_SETFL,fcntl(0,F_GETFL)|O_NONBLOCK)>=0,"control pipe");
 }
 void tick(double tm,float dt){
  if(!active)return;
  char buf[1024];
  for(int tries=0;tries<8;++tries){
   int n=read(0,buf,sizeof buf);
   if(n<0&&(errno==EAGAIN||errno==EINTR))break;
   if(n<=0){stopFlag=1;return;}
   pending.append(buf,n);
   size_t i;
   while((i=pending.find('\n'))!=string::npos){
    string line=pending.substr(0,i);pending.erase(0,i+1);
    if(line.starts_with("F ")){
     const char* reason=nullptr;
     if(!sceneFocus.read(line,tm,&reason)){
      int id=0,mode=0;
      if(sscanf(line.c_str(),"F %d %d",&id,&mode)==2&&id>0&&mode==8)
       printf("DOG_WALK %d %s\n",id,reason);
     }
     continue;
    }
    Cues c;int recenter=0;
    int fields=sscanf(line.c_str(),"%f %f %f %f %f %d %d %d %f %d %d",&c.jaw,&c.round,&c.tip,&c.mood,&c.listen,&c.mic,&recenter,&c.expression,&c.strength,&c.action,&c.serial);
    if((fields!=7&&fields!=9&&fields!=11)||c.action<0||c.action>8||c.serial<0||c.serial>65535||!isfinite(c.strength)||c.strength<0||c.strength>1||c.expression<0||c.expression>6)continue;
    if(!isfinite(c.jaw+c.round+c.tip+c.mood+c.listen))continue;
    c.jaw=sat(c.jaw);c.round=sat(c.round);c.tip=sat(c.tip);c.mood=clamp(c.mood,-1.f,1.f);c.listen=sat(c.listen);
    target=c;last=tm;
    if(recenter)centerFlag=1;
   }
   if(pending.size()>256)pending.clear();
  }
  if(tm-last>.15)target.jaw=target.round=target.tip=0;
  if(tm-last>5)stopFlag=1;
  auto follow=[&](float& x,float y,float speed){x+=(y-x)*(1-expf(-dt*speed));};
  follow(cue.jaw,target.jaw,48);follow(cue.round,target.round,32);follow(cue.tip,target.tip,40);
  follow(cue.listen,target.listen,10);follow(cue.mood,target.mood,6);
  cue.mic=target.mic;cue.expression=target.expression;cue.strength=target.strength;cue.serial=target.serial;cue.action=target.action;
 }
} mailbox;

struct Interaction {
 XrAction center{},quit{},gaze{},fetchToy{};
 bool toyActive=false,frameButtons=false;
 XrSpace eyeRay{};
 XrActionSet gazeSet{};
 void forget(){direction={};valid=false;contact=dwell=held=side=pupil=lean=0;}
 struct Pointer {
  XrAction aim{},grip{},squeeze{},motor{};
  XrSpace space{},gripSpace{};
  V start{},dir{},palm{};
  bool valid=false,palmValid=false,down=false,pressed=false,armed=false;
  void clear(){valid=palmValid=pressed=false;}
  void trigger(bool active,float value){
   pressed=false;
   // Arming requires an actual release. Holding while entering contact,
   // controller reconnection or regaining focus cannot synthesize a click.
   if(!active||!isfinite(value)){down=armed=false;return;}
   if(value<=.20f){down=false;armed=true;}
   if(armed&&value>=.38f){down=true;pressed=true;armed=false;}
  }
 } pad[2];
 bool valve=false,enabled=false,valid=false;
 V direction{};
 float contact=0,dwell=0,held=0,side=0,pupil=0,lean=0;
 XrPath path(const char* name){XrPath p;XR(xrStringToPath(xr,name,&p));return p;}
 void bind(XrActionSet set){
  auto action=[&](const char* name,XrActionType type){
   XrActionCreateInfo a{XR_TYPE_ACTION_CREATE_INFO};
   strcpy(a.actionName,name);strcpy(a.localizedActionName,name);a.actionType=type;
   XrAction result{};XR(xrCreateAction(set,&a,&result));return result;
  };
  auto suggest=[&](const char* profile,initializer_list<XrActionSuggestedBinding> b){
   XrInteractionProfileSuggestedBinding info{XR_TYPE_INTERACTION_PROFILE_SUGGESTED_BINDING};
   info.interactionProfile=path(profile);info.countSuggestedBindings=b.size();info.suggestedBindings=b.begin();
   return xrSuggestInteractionProfileBindings(xr,&info);
  };
  center=action("recenter",XR_ACTION_TYPE_BOOLEAN_INPUT);
  quit=action("finish",XR_ACTION_TYPE_BOOLEAN_INPUT);
  for(int h:{0,1}){
   auto& p=pad[h];
   p.aim=action(h?"rightaim":"leftaim",XR_ACTION_TYPE_POSE_INPUT);
   p.grip=action(h?"rightpalm":"leftpalm",XR_ACTION_TYPE_POSE_INPUT);
   p.squeeze=action(h?"rightpet":"leftpet",XR_ACTION_TYPE_FLOAT_INPUT);
   XrActionCreateInfo vibrate{XR_TYPE_ACTION_CREATE_INFO};
   strcpy(vibrate.actionName,h?"rightcoat":"leftcoat");
   strcpy(vibrate.localizedActionName,h?"Pet right":"Pet left");
   vibrate.actionType=XR_ACTION_TYPE_VIBRATION_OUTPUT;
   XrAction motor{};
   if(xrCreateAction(set,&vibrate,&motor)==XR_SUCCESS)p.motor=motor;
   XrActionSpaceCreateInfo info{XR_TYPE_ACTION_SPACE_CREATE_INFO};
   info.action=p.aim;info.poseInActionSpace.orientation.w=1;
   XR(xrCreateActionSpace(session,&info,&p.space));
   info.action=p.grip;
   XR(xrCreateActionSpace(session,&info,&p.gripSpace));
  }
  fetchToy=action("teddy",XR_ACTION_TYPE_BOOLEAN_INPUT);
  auto bindProfile=[&](const char* profile,bool frame){
   vector<XrActionSuggestedBinding> b={
    {center,path("/user/hand/right/input/a/click")},
    {quit,path("/user/hand/right/input/b/click")},
    {pad[0].aim,path("/user/hand/left/input/aim/pose")},
    {pad[1].aim,path("/user/hand/right/input/aim/pose")},
    {pad[0].squeeze,path("/user/hand/left/input/trigger/value")},
    {pad[1].squeeze,path("/user/hand/right/input/trigger/value")}};
   b.push_back({fetchToy,path(frame?"/user/hand/left/input/dpad_down/click":"/user/hand/left/input/x/click")});
   if(frame)b.push_back({fetchToy,path("/user/hand/right/input/x/click")});
   auto inputs=b.size();
   vector<XrActionSuggestedBinding> motors;
   for(int h:{0,1})if(pad[h].motor)
    motors.push_back({pad[h].motor,path(h?"/user/hand/right/output/haptic":"/user/hand/left/output/haptic")});
   auto attempt=[&](size_t n,bool feedback,bool palm){
    auto bindings=b;
    bindings.resize(n);
    if(palm){
     bindings.push_back({pad[0].grip,path("/user/hand/left/input/grip/pose")});
     bindings.push_back({pad[1].grip,path("/user/hand/right/input/grip/pose")});
    }
    if(feedback)bindings.insert(bindings.end(),motors.begin(),motors.end());
    XrInteractionProfileSuggestedBinding info{XR_TYPE_INTERACTION_PROFILE_SUGGESTED_BINDING};
    info.interactionProfile=path(profile);info.suggestedBindings=bindings.data();
    info.countSuggestedBindings=bindings.size();
    return xrSuggestInteractionProfileBindings(xr,&info);
   };
   // Prefer both hand poses. Unsupported outputs must never cost us toy input.
   for(size_t n:{inputs,size_t(6),size_t(2)}){
    bool output=n>=6&&!motors.empty();
    XrResult result=attempt(n,output,n>=6);
    if(output&&XR_FAILED(result)){
     result=attempt(n,false,true);
     if(XR_SUCCEEDED(result))output=false;
     else result=attempt(n,true,false);
    }
    if(n>=6&&XR_FAILED(result)){output=false;result=attempt(n,false,false);}
    if(XR_SUCCEEDED(result)||n==2){
     printf("DOG_BIND %d %d inputs=%zu haptics=%d\n",int(frame),int(result),n,output);
     break;
    }
   }
  };
  if(valve)bindProfile("/interaction_profiles/valve/frame_controller_valve",true);
  bindProfile("/interaction_profiles/oculus/touch_controller",false);
  if(!enabled)return;
  XrActionSetCreateInfo eyeInfo{XR_TYPE_ACTION_SET_CREATE_INFO};
  strcpy(eyeInfo.actionSetName,"localeyes");strcpy(eyeInfo.localizedActionSetName,"Local eye contact");
  if(XR_FAILED(xrCreateActionSet(xr,&eyeInfo,&gazeSet))){enabled=false;return;}
  set=gazeSet; // action() uses this local handle by reference.
  gaze=action("eyes",XR_ACTION_TYPE_POSE_INPUT);
  if(XR_FAILED(suggest("/interaction_profiles/ext/eye_gaze_interaction",{{gaze,path("/user/eyes_ext/input/gaze_ext/pose")}}))){enabled=false;return;}
  XrActionSpaceCreateInfo info{XR_TYPE_ACTION_SPACE_CREATE_INFO};
  info.action=gaze;info.poseInActionSpace.orientation.w=1;
  if(XR_FAILED(xrCreateActionSpace(session,&info,&eyeRay)))enabled=false;
 }
 void poll(XrTime time,bool useEyes){
  auto pressed=[&](XrAction key){
   XrActionStateGetInfo get{XR_TYPE_ACTION_STATE_GET_INFO};get.action=key;
   XrActionStateBoolean b{XR_TYPE_ACTION_STATE_BOOLEAN};
   bool active=XR_SUCCEEDED(xrGetActionStateBoolean(session,&get,&b))&&b.isActive;
   if(key==fetchToy)toyActive=active;
   return active&&b.changedSinceLastSync&&b.currentState;
  };
  if(pressed(fetchToy))puts("DOG_FETCH");
  if(pressed(center))centerFlag=1;
  if(pressed(quit))stopFlag=1;
  for(auto& p:pad){
   auto locate=[&](XrAction action,XrSpace space,XrSpaceLocation& loc,bool aim){
    XrActionStateGetInfo get{XR_TYPE_ACTION_STATE_GET_INFO};get.action=action;
    XrActionStatePose state{XR_TYPE_ACTION_STATE_POSE};
    XrSpaceLocationFlags flags=XR_SPACE_LOCATION_POSITION_VALID_BIT|XR_SPACE_LOCATION_POSITION_TRACKED_BIT;
    if(aim)flags|=XR_SPACE_LOCATION_ORIENTATION_VALID_BIT;
    return xrGetActionStatePose(session,&get,&state)==XR_SUCCESS&&state.isActive&&
     xrLocateSpace(space,floorSpace,time,&loc)==XR_SUCCESS&&(loc.locationFlags&flags)==flags;
   };
   XrSpaceLocation aim{XR_TYPE_SPACE_LOCATION},grip{XR_TYPE_SPACE_LOCATION};
   p.valid=locate(p.aim,p.space,aim,true);
   p.palmValid=locate(p.grip,p.gripSpace,grip,false);
   if(p.valid){p.start=vec(aim.pose.position);p.dir=rot(aim.pose.orientation).z*(-1.f);}
   if(p.palmValid)p.palm=vec(grip.pose.position);
   XrActionStateGetInfo get{XR_TYPE_ACTION_STATE_GET_INFO};get.action=p.squeeze;
   XrActionStateFloat trigger{XR_TYPE_ACTION_STATE_FLOAT};
   bool active=(p.valid||p.palmValid)&&xrGetActionStateFloat(session,&get,&trigger)==XR_SUCCESS&&trigger.isActive;
   p.trigger(active,trigger.currentState);
  }
  if(!enabled||!useEyes)return;
  XrActionStateGetInfo get{XR_TYPE_ACTION_STATE_GET_INFO};get.action=gaze;
  XrActionStatePose pose{XR_TYPE_ACTION_STATE_POSE};
  if(XR_FAILED(xrGetActionStatePose(session,&get,&pose))||!pose.isActive)return;
  XrSpaceLocation loc{XR_TYPE_SPACE_LOCATION};
  const auto tracked=XR_SPACE_LOCATION_ORIENTATION_VALID_BIT|XR_SPACE_LOCATION_ORIENTATION_TRACKED_BIT;
  if(XR_FAILED(xrLocateSpace(eyeRay,floorSpace,time,&loc))||(loc.locationFlags&tracked)!=tracked)return;
  direction=rot(loc.pose.orientation).z*(-1.f);valid=true;
 }
 void look(V face,V eye,M view,float dt){
  V d=face-eye;float along=d.dot(direction);
  bool meets=valid&&along>0&&(d-direction*along).len()<.104f;
  dwell=meets?dwell+dt:0;
  // A horizontal hint only. A ray has no object depth. Discard on focus loss.
  float x=valid&&!meets?view.inv(direction).x:0;
  if(abs(x)<.13f){held=0;side=0;}
  else if(abs(side-x)>.105f||side*x<0){side=x;held=0;}
  else {held+=dt;side+=(x-side)*.18f;}
  float target=clamp(side*2.7f,-1.f,1.f);
  pupil+=((held>=.22f?target:0)-pupil)*(1-expf(-dt*19));
  lean+=((held>=.50f?target:0)-lean)*(1-expf(-dt*6));
  if(!valid){pupil=lean=0;direction={};}
  contact+=(ease((dwell-.35f)/.55f)-contact)*(1-expf(-dt*9.f));
 }
} attention;
void micIndicator(V eye,M R){
 if(!(cue.mic&1))return;
 size_t first=balls.size();
 // Head-relative microphone symbol in both views, independent of dog visibility.
 auto point=[&](float x,float y){return eye+R*V{.25f+x,-.23f+y,-.8f};};
 if(cue.mic&2){
  // Amber viewfinder while periodic sharing is enabled.
  V gold{1,.58,.09};
  for(int sign:{-1,1}){
   rod(point(-.041,sign*.007),point(-.021,sign*.007),.0014,gold);
   rod(point(-.031+sign*.010,-.007),point(-.031+sign*.010,.007),.0014,gold);
  }
  orb(point(-.031,0),{.004,.004,.004},gold,R,1);
 }
 V c{.26f,1,.75f};
 orb(point(0,0),{.0045,.009,.0045},c,R,1);
 for(int i:{-1,1})rod(point(.008*i,0),point(.008*i,-.008),.0014,c);
 rod(point(-.008,-.008),point(.008,-.008),.0014,c);
 rod(point(0,-.008),point(0,-.014),.0014,c);
 for(size_t i=first;i<balls.size();++i)balls[i].mesh=Part::Indicator;
}
