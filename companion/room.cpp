// Standalone silent Room View trial. No OpenXR session, media, controller
// actions, eye tracking, chaperone writes or persistent tracking data.
#include <openvr.h>
#include <poll.h>
#define FRAMEAI_ROOM
#include "dog.cpp"
#include "trail.hpp"

namespace {
constexpr int sizePx=2160;
constexpr auto standing=vr::TrackingUniverseStanding;
constexpr auto hmd=vr::k_unTrackedDeviceIndex_Hmd;

V column(const vr::HmdMatrix34_t& v,int i){return {v.m[0][i],v.m[1][i],v.m[2][i]};}
M basisOf(const vr::HmdMatrix34_t& v){return {column(v,0),column(v,1),column(v,2)};}
vr::HmdMatrix34_t transform(M m,V p){
 return {{{m.x.x,m.y.x,m.z.x,p.x},{m.x.y,m.y.y,m.z.y,p.y},{m.x.z,m.y.z,m.z.z,p.z}}};
}
void checkOverlay(vr::EVROverlayError e,const char* op){
 if(e!=vr::VROverlayError_None)throw runtime_error(string(op)+" "+to_string(e));
}
bool rigid(const vr::HmdMatrix34_t& m){
 for(const auto& row:m.m)for(float v:row)if(!isfinite(v))return false;
 M r=basisOf(m);
 return abs(r.x.cross(r.y).dot(r.z)-1)<.01f;
}
struct Runtime {
 vr::IVRSystem* system=nullptr;
 vr::IVROverlay* api=nullptr;
 void init(){
  vr::EVRInitError err;
  system=vr::VR_Init(&err,vr::VRApplication_Overlay);
  require(system&&!err,"OpenVR init");
  api=vr::VROverlay();require(api,"OpenVR overlay");
 }
 ~Runtime(){if(system)vr::VR_Shutdown();}
};
void graphics(){
 auto display=XOpenDisplay(nullptr);require(display,"display");
 int attrs[]={GLX_RENDER_TYPE,GLX_RGBA_BIT,GLX_DRAWABLE_TYPE,GLX_PBUFFER_BIT,
              GLX_RED_SIZE,8,GLX_GREEN_SIZE,8,GLX_BLUE_SIZE,8,0};
 int n=0;auto cfg=glXChooseFBConfig(display,DefaultScreen(display),attrs,&n);
 require(n,"GLX config");
 int buf[]={GLX_PBUFFER_WIDTH,16,GLX_PBUFFER_HEIGHT,16,0};
 auto drawable=glXCreatePbuffer(display,cfg[0],buf);
 auto ctx=glXCreateNewContext(display,cfg[0],GLX_RGBA_TYPE,nullptr,True);
 require(ctx&&glXMakeContextCurrent(display,drawable,drawable,ctx),"GLX");
 XFree(cfg);
 require(quality.init(sizePx),"overlay MSAA");
 pipeline();lab.init("labrador.k10");
}
struct Projection {
 vr::IVROverlay* api=nullptr;
 vr::VROverlayHandle_t handle=vr::k_ulOverlayHandleInvalid;
 vr::EVREye eye{};
 vr::VROverlayProjection_t fr{};
 vr::HmdMatrix34_t local{},pose{};
 GLuint fb=0,tex=0;
 void init(Runtime& vrm,int k){
  api=vrm.api;eye=k?vr::Eye_Right:vr::Eye_Left;
  string key="local.frameai.room."+to_string(getpid())+"."+to_string(k);
  checkOverlay(api->CreateOverlay(key.c_str(),"FrameAI Room",&handle),"create");
  checkOverlay(api->SetOverlayFlag(handle,vr::VROverlayFlags_IsPremultiplied,true),"alpha");
  vr::VRTextureBounds_t flip{0,1,1,0};
  checkOverlay(api->SetOverlayTextureBounds(handle,&flip),"bounds");
  vrm.system->GetProjectionRaw(eye,&fr.fLeft,&fr.fRight,&fr.fTop,&fr.fBottom);
  require(fr.fLeft<0&&fr.fRight>0&&fr.fTop<0&&fr.fBottom>0,"frustum");
  glGenFramebuffers(1,&fb);glBindFramebuffer(GL_FRAMEBUFFER,fb);
  glGenTextures(1,&tex);glBindTexture(GL_TEXTURE_2D,tex);
  glTexImage2D(GL_TEXTURE_2D,0,GL_SRGB8_ALPHA8,sizePx,sizePx,0,GL_RGBA,GL_UNSIGNED_BYTE,nullptr);
  glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_MIN_FILTER,GL_LINEAR);
  glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_MAG_FILTER,GL_LINEAR);
  glFramebufferTexture2D(GL_FRAMEBUFFER,GL_COLOR_ATTACHMENT0,GL_TEXTURE_2D,tex,0);
  require(glCheckFramebufferStatus(GL_FRAMEBUFFER)==GL_FRAMEBUFFER_COMPLETE,"eye target");
  glBindFramebuffer(GL_FRAMEBUFFER,0);
 }
 void draw(V head,M orientation){
  renderEye=head+orientation*column(local,3);
  renderView=orientation*basisOf(local);
  pose=transform(renderView,renderEye);
  // OpenVR raw vertical tangents increase downwards. GL view space is Y-up.
  renderFr={fr.fLeft,fr.fRight,-fr.fBottom,-fr.fTop};
  glUseProgram(prog);glBindVertexArray(vao);
  glUniformMatrix3fv(glGetUniformLocation(prog,"rotation"),1,GL_FALSE,&renderView.x.x);
  glUniform3fv(glGetUniformLocation(prog,"eye"),1,&renderEye.x);
  glUniform4fv(glGetUniformLocation(prog,"fr"),1,renderFr.data());
  auto f=renderFr;
  auto area=coverage(sizePx,sizePx,renderEye,renderView,f[0],f[1],f[2],f[3]);
  quality.draw(fb,area,sizePx,sizePx,indexCount);
  glBindFramebuffer(GL_FRAMEBUFFER,0);
 }
 void submit(){
  checkOverlay(api->SetOverlayTransformProjection(handle,standing,&pose,&fr,eye),"projection");
  vr::Texture_t image{reinterpret_cast<void*>(uintptr_t(tex)),vr::TextureType_OpenGL,vr::ColorSpace_Gamma};
  checkOverlay(api->SetOverlayTexture(handle,&image),"submit");
 }
 void verify(){
  vr::VROverlayTransformType kind{};
  checkOverlay(api->GetOverlayTransformType(handle,&kind),"transform type");
  require(kind==vr::VROverlayTransform_Projection&&!api->IsOverlayVisible(handle),"expected hidden projection");
  glBindFramebuffer(GL_FRAMEBUFFER,fb);
  vector<unsigned char> img(sizePx*sizePx*4);
  glReadPixels(0,0,sizePx,sizePx,GL_RGBA,GL_UNSIGNED_BYTE,img.data());
  int solid=0,shaded=0;
  for(size_t j=3;j<img.size();j+=4){solid+=img[j]==255;shaded+=img[j]>4&&img[j]<250;}
  require(glGetError()==GL_NO_ERROR&&solid>3000&&shaded>100,"empty projection");
  printf("eye=%d projection=1 hidden=1 solid=%d translucent=%d\n",int(eye),solid,shaded);
  glBindFramebuffer(GL_FRAMEBUFFER,0);
 }
 ~Projection(){
  if(handle!=vr::k_ulOverlayHandleInvalid){
   api->HideOverlay(handle);api->ClearOverlayTexture(handle);
   printf("destroy=%d\n",api->DestroyOverlay(handle));
  }
  if(fb)glDeleteFramebuffers(1,&fb);
  if(tex)glDeleteTextures(1,&tex);
 }
};
struct CompanionRoom {
 V anchor{};M axes{};
 FloorTrail trail;
 FreeHands hands;
 bool placed=false;
 void reset(){hands.begin(false);placed=false;trail.reset();lab.visible=false;}
 void action(int next){
  if(cue.action!=next||lab.body.request!=next){
   cue.action=next;++cue.serial;
  }
 }
 bool animate(float t,float dt,V head,M orientation,double liveTime=0){
  if(!placed){
   V dir=orientation.z*(-1);dir.y=0;
   if(dir.len()<.22f)return false;
   dir=dir.unit();anchor=head+dir*.94f;anchor.y=0;
   V front=dir*(-1);axes={front,Y,front.cross(Y)};
   lab.body.reset();cue.action=Posture::Sit;++cue.serial;
   placed=true;
  }
  V goal{};
  if(!trail.update(head,lab.body.root(anchor,axes.x),goal)){
   reset();return false;
  }
  if(trail.following)action(Posture::Come);
  else if(cue.action==Posture::Come)action(Posture::Stand);
  vector<V> joints;
  hands.begin(liveTime>0);
  if(liveTime>0)hands.collect(joints,liveTime,head,orientation,liveTime+.011);
  lab.animate(t,dt,anchor,axes,head,orientation,joints,false,{},trail.following?&goal:nullptr);
  return true;
 }
 void render(Projection (&eyes)[2],V head,M orientation){
  // SteamVR may change GL bindings while taking ownership of the textures.
  glUseProgram(prog);glBindVertexArray(vao);
  balls.clear();floorShadows(false,0);hands.draw(head);prepare();addLabBounds();
  for(auto& eye:eyes)eye.draw(head,orientation);
  finishStereo();
  for(auto& eye:eyes)eye.submit();
 }
};
void simulate(Projection (&eyes)[2]){
 // No live pose or room data in the hidden check.
 for(int i=0;i<2;++i)eyes[i].local=transform({},X*(i?.032f:-.032f));
 CompanionRoom room;
 V head{0,1.35f,0},back=(head-V{0,.23f,-.94f}).unit();
 M orientation{X,back.cross(X),back};
 constexpr float dt=1.f/60;
 for(int k=0;k<200;k++)require(room.animate(k*dt,dt,head,orientation),"initial placement");
 for(int k=0;k<3;k++){
  room.render(eyes,head,orientation);
  for(auto& eye:eyes)eye.verify();
 }
 require(column(eyes[1].pose,3).x>column(eyes[0].pose,3).x,"eye order");
 // Walk away from the dog and round a simulated corner. The dog must
 // actually reach the turn before entering the second leg.
 bool walking=false,corner=false;
 for(int i=0;i<1650;i++){
  head={min(2.f,max(0.f,i*.007f-2)),1.35f,min(2.f,i*.007f)};
  require(room.animate((i+200)*dt,dt,head,orientation),"unexpected trail reset");
  V p=lab.body.root(room.anchor,room.axes.x);
  walking|=lab.body.actual()==8;
  if(p.x>.23f){require(p.z>1.80f,"cut corner");corner=true;}
  require(room.trail.path.size()<=48,"trail overflow");
 }
 auto end=lab.body.root(room.anchor,room.axes.x);
 require(walking&&corner&&end.x>1.f&&end.x<1.24f&&!room.trail.following,"walk and settle");
 require(!room.animate(31,dt,head+X,orientation)&&room.trail.path.empty()&&!room.placed,"jump reset");
 room.reset();
 printf("walk=1 corner=1 stop=1 reset=1\n");
}
void live(Runtime& vrm,Projection (&eyes)[2]){
 auto& api=*vrm.api;
 auto& sys=*vrm.system;
 CompanionRoom room;
 bool shown=false,hadPose=false,refreshEyes=true,paused=false;
 int roomView=-1,prior=-1,frames=0;
 double start=now(),last=start,log=start,stabilize=start+.3;
 auto hide=[&](){
  if(shown)for(auto& eye:eyes)checkOverlay(api.HideOverlay(eye.handle),"hide");
  room.reset();shown=false;
 };
 puts("DOG_READY");
 while(!stopFlag&&now()-start<180){
  pollfd pipe{STDIN_FILENO,POLLIN,0};
  if(poll(&pipe,1,0)>0&&(pipe.revents&(POLLHUP|POLLERR|POLLNVAL)))break;
  vr::VREvent_t event{};
  while(sys.PollNextEvent(&event,sizeof event)){
   switch(event.eventType){
    case vr::VREvent_Quit:sys.AcknowledgeQuit_Exiting();return;
    case vr::VREvent_ChaperoneRoomSetupStarting:return;
    case vr::VREvent_EnterStandbyMode:
    case vr::VREvent_TrackedDeviceUserInteractionEnded:
     if(hadPose&&event.trackedDeviceIndex==hmd)return;
     break;
    case vr::VREvent_StandingZeroPoseReset:
    case vr::VREvent_ChaperoneDataHasChanged:
    case vr::VREvent_ChaperoneUniverseHasChanged:
     hide();stabilize=now()+.5;break;
    case vr::VREvent_IpdChanged:refreshEyes=true;break;
    case vr::VREvent_RoomViewShown:roomView=1;break;
    case vr::VREvent_RoomViewHidden:roomView=0;break;
   }
  }
  if(shown)api.WaitFrameSync(20);
  else usleep(25000);
  const double tm=now();
  float dt=clamp(float(tm-last),.001f,.06f);last=tm;
  bool menu=api.IsDashboardVisible();
  auto level=sys.GetTrackedDeviceActivityLevel(hmd);
  bool worn=level==vr::k_EDeviceActivityLevel_UserInteraction||level==vr::k_EDeviceActivityLevel_UserInteraction_Timeout;
  if(hadPose&&level==vr::k_EDeviceActivityLevel_Standby)break;
  vr::TrackedDevicePose_t pose{};
  if(worn&&!menu)sys.GetDeviceToAbsoluteTrackingPose(standing,.011f,&pose,1);
  auto& world=pose.mDeviceToAbsoluteTracking;
  V head=column(world,3);M orientation=basisOf(world);
  bool valid=pose.bDeviceIsConnected&&pose.bPoseIsValid&&
    pose.eTrackingResult==vr::TrackingResult_Running_OK&&rigid(world)&&head.y>.30f&&head.y<2.55f;
  if(!valid){
   if(!paused){hide();paused=true;}
   stabilize=tm+.28;
  }else if(tm>=stabilize){
   paused=false;hadPose=true;
   if(refreshEyes){
    for(auto& eye:eyes){
     eye.local=sys.GetEyeToHeadTransform(eye.eye);
     require(rigid(eye.local),"invalid eye transform");
    }
    refreshEyes=false;
   }
   if(room.animate(float(tm-start),dt,head,orientation,tm)){
    room.render(eyes,head,orientation);
    if(!shown){
     for(auto& eye:eyes)checkOverlay(api.ShowOverlay(eye.handle),"show");
     shown=true;
    }
    ++frames;
   }else{
    hide();stabilize=tm+.28;
   }
  }
  int state=menu?1:!worn?2:!valid?3:!shown?4:room.trail.following?6:5;
  if(state!=prior||tm-log>1.5){
   bool both=shown&&api.IsOverlayVisible(eyes[0].handle)&&api.IsOverlayVisible(eyes[1].handle);
   printf("ROOM_STATUS %d %d %d %d\n",state,int(both),roomView,frames);
   frames=0;prior=state;log=tm;
  }
  if(now()-tm<.002)usleep(2000);
 }
 hide();
}
}
int main(int argc,char** argv){
 setbuf(stdout,nullptr);setenv("DISPLAY",":0",0);
 signal(SIGTERM,stopSignal);signal(SIGINT,stopSignal);signal(SIGHUP,stopSignal);
 if(argc!=2||(string(argv[1])!="--check"&&string(argv[1])!="--silent"))return 2;
 int guard=open(".run",O_CREAT|O_RDWR|O_NOFOLLOW,0600);
 if(guard<0||flock(guard,LOCK_EX|LOCK_NB)!=0)return 2;
 try{
  graphics();
  Runtime runtime;runtime.init();
  {
   Projection pair[2];
   for(int i=0;i<2;i++)pair[i].init(runtime,i);
   if(string(argv[1])=="--check")simulate(pair);
   else live(runtime,pair);
  }
  quality.release();
 }catch(const exception& e){fprintf(stderr,"Room trial: %s\n",e.what());return 1;}
 return 0;
}
