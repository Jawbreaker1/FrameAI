// FrameAI Companion on SteamOS. Optional stdin carries only local pose controls.
#define XR_USE_PLATFORM_XLIB
#define XR_USE_GRAPHICS_API_OPENGL
#define GL_GLEXT_PROTOTYPES
#include <X11/Xlib.h>
#include <X11/Xutil.h>
#include <GL/glx.h>
#include <GL/gl.h>
#include <openxr/openxr.h>
#include <openxr/openxr_platform.h>
#include <cstdio>
#include <vector>
#include <array>
#include <string>
#include <cstring>
#include <cmath>
#include <chrono>
#include <thread>
#include <algorithm>
#include <stdexcept>
#include <csignal>
#include <atomic>
#include <unistd.h>
#include <sys/file.h>
#include <fcntl.h>
using namespace std;
using Clock=chrono::steady_clock;
double now(){return chrono::duration<double>(Clock::now().time_since_epoch()).count();}
volatile sig_atomic_t stopFlag=0,centerFlag=0;
void stopSignal(int){stopFlag=1;}
void require(bool ok,const char* msg){if(!ok)throw runtime_error(msg);}
void check(XrResult r,const char* msg){if(XR_FAILED(r))throw runtime_error(string(msg)+" "+to_string(r));}
#define XR(expr) check((expr),#expr)
XrInstance xr;
XrSession session;
XrSystemId sys;
XrSpace floorSpace;
template<typename T> T proc(const char* name){
 PFN_xrVoidFunction p;XR(xrGetInstanceProcAddr(xr,name,&p));return reinterpret_cast<T>(p);
}
#include "space.hpp"
V vec(XrVector3f p){return {p.x,p.y,p.z};}
M rot(XrQuaternionf q){
 V a{q.x,q.y,q.z};auto f=[&](V v){return v+a.cross(a.cross(v)+v*q.w)*2;};return {f(X),f(Y),f(Z)};
}
#include "mesh.hpp"
#include "finish.hpp"
struct Ball {V p,x,y,z,color;float style; float bendX=0,bendY=0;Part mesh=Part::Oval;};
vector<Ball> balls;
void orb(V p,V r,V rgb,M R={},float style=0){balls.push_back({p,R.x*r.x,R.y*r.y,R.z*r.z,rgb,style});}
void part(Part mesh,V p,V r,V rgb,M R={},float style=0){
 orb(p,r,rgb,R,style);balls.back().mesh=mesh;
}
void rod(V a,V b,float r,V c,float overlap=.5){
 V u=(b-a).unit(),v=u.cross(abs(u.z)<.9?Z:Y).unit();
 orb((a+b)*.5,{(b-a).len()*.5f+r*overlap,r,r},c,{u,v,u.cross(v)});
}
struct Eye{
 XrSwapchain chain;int w,h;GLuint fb;vector<XrSwapchainImageOpenGLKHR> imgs;
};
Eye eyes[2]; GLuint prog,vao,instanceBuffer;int indexCount;
struct Group { unsigned start=0,count=0; };
array<Group,int(Part::Count)> groups;
void prepare(){
 for(auto& g:groups)g={};
 for(auto& b:balls)groups[int(b.mesh)].count++;
 unsigned at=0;
 for(auto& g:groups){g.start=at;at+=g.count;g.count=0;}
 static vector<Ball> ordered;
 ordered.resize(balls.size());
 for(auto& b:balls){auto& g=groups[int(b.mesh)];ordered[g.start+g.count++]=b;}
 glBindBuffer(GL_ARRAY_BUFFER,instanceBuffer);glBufferData(GL_ARRAY_BUFFER,ordered.size()*sizeof(Ball),ordered.data(),GL_STREAM_DRAW);
 glUniform4f(glGetUniformLocation(prog,"expression"),visor.x,visor.y,visor.blink,visor.mood);
 glUniform1f(glGetUniformLocation(prog,"stroked"),visor.pet);
}
#include "signals.hpp"
#include "teddy.hpp"
#include "lab.hpp"
#include "haptics.hpp"
#include "shadow.hpp"
#include "bare.hpp"
V renderEye;M renderView;array<float,4> renderFr;
void drawGroup(unsigned k){
 Group g=groups[k];if(!g.count)return;
 auto s=shapes[k];glDrawElementsInstancedBaseInstance(GL_TRIANGLES,s.count,GL_UNSIGNED_INT,(void*)(sizeof(unsigned)*s.start),g.count,g.start);
}
void drawParts(){
 constexpr unsigned shadow=unsigned(Part::Shadow);
 if(groups[shadow].count){
  // Premultiplied black over transparent passthrough. Opaque samples win
  // even where a paw penetrates the reference plane during a step.
  glDepthMask(GL_FALSE);glEnable(GL_BLEND);
  glBlendFunc(GL_ONE,GL_ONE_MINUS_SRC_ALPHA);
  drawGroup(shadow);
  glDisable(GL_BLEND);glDepthMask(GL_TRUE);
 }
 lab.draw(renderEye,renderView,renderFr);
 for(unsigned k=0;k<shadow;k++)drawGroup(k);
 if(groups[unsigned(Part::Hand)].count){
  // Test all shells against the real scene depth. No shell may hide a
  // subsequent finger. Replacing RGBA with zero reveals the passthrough.
  glDepthMask(GL_FALSE);
  drawGroup(unsigned(Part::Hand));
  glDepthMask(GL_TRUE);
 }
 if(groups[unsigned(Part::Indicator)].count){
  glDisable(GL_DEPTH_TEST);drawGroup(unsigned(Part::Indicator));glEnable(GL_DEPTH_TEST);
 }
}
// Append conservative bounds only after prepare() has uploaded the drawable instances.
void addLabBounds(){
 if(!lab.visible)return;
 auto bound=[&](V p,float r){orb(lab.origin+lab.basis*(p*lab.scale),{r,r,r},{});};
 bound({0,.32f,-.48f},.163f);bound({0,.49f,-.07f},.153f);
 bound({0,.16f,0},.108f);bound(lab.skull.point({0,0,.115f}),.123f);
 for(int j:{2,20,21,34,35,36,37,40,41,42,43})bound(lab.world[j].t,.083f);
 if(lab.care.blend>0)for(int j:{3,4,5,6,7,8,9,10,22,25,26,27,28})bound(lab.world[j].t,.080f);
 for(int i=11;i<=18;i++)bound(lab.world[i].t,.049f);
}
#include "quality.hpp"
void glSetup(){
 auto d=XOpenDisplay(nullptr);require(d,"display");
 int attrs[]={GLX_RENDER_TYPE,GLX_RGBA_BIT,GLX_DRAWABLE_TYPE,GLX_PBUFFER_BIT|GLX_WINDOW_BIT,GLX_DOUBLEBUFFER,True,GLX_RED_SIZE,8,GLX_GREEN_SIZE,8,GLX_BLUE_SIZE,8,None};
 int n=0; auto cfg=glXChooseFBConfig(d,DefaultScreen(d),attrs,&n);require(n,"no glx config");
 int buf[]={GLX_PBUFFER_WIDTH,16,GLX_PBUFFER_HEIGHT,16,None};
 auto drawable=glXCreatePbuffer(d,cfg[0],buf);auto ctx=glXCreateNewContext(d,cfg[0],GLX_RGBA_TYPE,nullptr,True);
 require(ctx&&glXMakeContextCurrent(d,drawable,drawable,ctx),"GLX");
 auto visual=glXGetVisualFromFBConfig(d,cfg[0]);require(visual,"visual");
 XrGraphicsRequirementsOpenGLKHR req{XR_TYPE_GRAPHICS_REQUIREMENTS_OPENGL_KHR};
 XR(proc<PFN_xrGetOpenGLGraphicsRequirementsKHR>("xrGetOpenGLGraphicsRequirementsKHR")(xr,sys,&req));
 XrGraphicsBindingOpenGLXlibKHR binding{XR_TYPE_GRAPHICS_BINDING_OPENGL_XLIB_KHR,nullptr,d,(uint32_t)visual->visualid,cfg[0],drawable,ctx};
 XrSessionCreateInfo si{XR_TYPE_SESSION_CREATE_INFO,&binding,0,sys};
 XR(xrCreateSession(xr,&si,&session));XFree(visual);XFree(cfg);
 uint32_t count=0;int64_t formats[64];XR(xrEnumerateSwapchainFormats(session,64,&count,formats));
 require(find(formats,formats+count,GL_SRGB8_ALPHA8)!=formats+count,"no sRGB");
 XrViewConfigurationView views[2]={{XR_TYPE_VIEW_CONFIGURATION_VIEW},{XR_TYPE_VIEW_CONFIGURATION_VIEW}};
 XR(xrEnumerateViewConfigurationViews(xr,sys,XR_VIEW_CONFIGURATION_TYPE_PRIMARY_STEREO,2,&count,views));require(count==2,"stereo");
 GLint maxTex=0; glGetIntegerv(GL_MAX_TEXTURE_SIZE,&maxTex);
 int targetEdge=0;
 for(int i=0;i<2;++i){
  Eye& e=eyes[i];
  auto size=[&](uint32_t rec,uint32_t maximum){
   return min({max(2160u,rec),maximum,uint32_t(maxTex)});
  };
  e.w=size(views[i].recommendedImageRectWidth,views[i].maxImageRectWidth);
  e.h=size(views[i].recommendedImageRectHeight,views[i].maxImageRectHeight);
  targetEdge=max({targetEdge,e.w,e.h});
  XrSwapchainCreateInfo sc{XR_TYPE_SWAPCHAIN_CREATE_INFO};
  sc.usageFlags=XR_SWAPCHAIN_USAGE_COLOR_ATTACHMENT_BIT|XR_SWAPCHAIN_USAGE_SAMPLED_BIT;sc.format=GL_SRGB8_ALPHA8;
  sc.sampleCount=sc.faceCount=sc.arraySize=sc.mipCount=1; sc.width=e.w;sc.height=e.h;
  XR(xrCreateSwapchain(session,&sc,&e.chain));
  XR(xrEnumerateSwapchainImages(e.chain,0,&count,nullptr));e.imgs.resize(count,{XR_TYPE_SWAPCHAIN_IMAGE_OPENGL_KHR});
  XR(xrEnumerateSwapchainImages(e.chain,count,&count,(XrSwapchainImageBaseHeader*)e.imgs.data()));
  glGenFramebuffers(1,&e.fb);
 }
 require(quality.init(targetEdge),"MSAA framebuffer");
 printf("stereo=%dx%d alpha=1 MSAA=%d edge=%d\n",eyes[0].w,eyes[0].h,quality.samples,quality.edge);
}
void pipeline(){
 const char* vs=R"(#version 330 core
 layout(location=0) in vec3 p;
 layout(location=1) in vec3 center;
 layout(location=2) in vec3 a;
 layout(location=3) in vec3 b;
 layout(location=4) in vec3 c;
 layout(location=5) in vec4 color;
 layout(location=6) in vec2 bend;
 layout(location=7) in vec3 normal;
 uniform vec3 eye;
 uniform mat3 rotation;
 uniform vec4 fr;
 out vec3 norm, look, localPos;
 flat out vec4 paint;
 void main(){
   // Quadratic muzzle curvature in model space. Transform normals by inverse transpose.
   vec3 q=p+vec3(bend,0.)*p.z*p.z;
   if(color.a< -1.5)q=vec3(sign(p.x)*(bend.x+(2.*abs(p.x)-1.)*(1.-bend.x)),p.yz);
   vec3 adjusted=vec3(normal.xy,normal.z-2.*p.z*dot(normal.xy,bend));
   vec3 d=center+mat3(a,b,c)*q-eye;
   vec3 v=transpose(rotation)*d;
   gl_Position=vec4((2.*v.x+(fr.x+fr.y)*v.z)/(fr.y-fr.x),(2.*v.y+(fr.z+fr.w)*v.z)/(fr.w-fr.z),-1.002*v.z-.06006,-v.z);
   norm=mat3(a/dot(a,a),b/dot(b,b),c/dot(c,c))*adjusted;
   look=-d;paint=color;localPos=p;
 })";
 const char* fs=surface;
 prog=glCreateProgram();
 for(int i=0;i<2;++i){auto s=glCreateShader(i?GL_FRAGMENT_SHADER:GL_VERTEX_SHADER);glShaderSource(s,1,i?&fs:&vs,nullptr);glCompileShader(s);
  GLint ok;glGetShaderiv(s,GL_COMPILE_STATUS,&ok);if(!ok){char msg[4096];glGetShaderInfoLog(s,sizeof(msg),nullptr,msg);throw runtime_error(msg);}
  glAttachShader(prog,s);glDeleteShader(s);}
 glLinkProgram(prog);GLint ok;glGetProgramiv(prog,GL_LINK_STATUS,&ok);require(ok,"link");glUseProgram(prog);
 MeshLibrary library;
 auto& idx=library.indices;auto& verts=library.verts;
 indexCount=idx.size();
 glGenVertexArrays(1,&vao);glBindVertexArray(vao);GLuint buf[3];glGenBuffers(3,buf);
 glBindBuffer(GL_ELEMENT_ARRAY_BUFFER,buf[0]);glBufferData(GL_ELEMENT_ARRAY_BUFFER,idx.size()*sizeof(unsigned),idx.data(),GL_STATIC_DRAW);
 glBindBuffer(GL_ARRAY_BUFFER,buf[1]);glBufferData(GL_ARRAY_BUFFER,verts.size()*sizeof(Vertex),verts.data(),GL_STATIC_DRAW);
 glEnableVertexAttribArray(0);glVertexAttribPointer(0,3,GL_FLOAT,GL_FALSE,sizeof(Vertex),nullptr);
 glEnableVertexAttribArray(7);glVertexAttribPointer(7,3,GL_FLOAT,GL_FALSE,sizeof(Vertex),(const void*)offsetof(Vertex,normal));
 instanceBuffer=buf[2];glBindBuffer(GL_ARRAY_BUFFER,instanceBuffer);
 for(int i=1;i<=5;++i){
  glEnableVertexAttribArray(i);glVertexAttribPointer(i,i==5?4:3,GL_FLOAT,GL_FALSE,sizeof(Ball),(const void*)(sizeof(V)*(i-1)));glVertexAttribDivisor(i,1);
 }
 glEnableVertexAttribArray(6);glVertexAttribPointer(6,2,GL_FLOAT,GL_FALSE,sizeof(Ball),(const void*)offsetof(Ball,bendX));glVertexAttribDivisor(6,1);
 glEnable(GL_DEPTH_TEST);glEnable(GL_FRAMEBUFFER_SRGB);glClearColor(0,0,0,0);
}
void render(Eye& e,XrView v,XrCompositionLayerProjectionView& out){
 uint32_t k;XrSwapchainImageAcquireInfo ac{XR_TYPE_SWAPCHAIN_IMAGE_ACQUIRE_INFO};XR(xrAcquireSwapchainImage(e.chain,&ac,&k));
 XrSwapchainImageWaitInfo wait{XR_TYPE_SWAPCHAIN_IMAGE_WAIT_INFO,nullptr,XR_INFINITE_DURATION};XR(xrWaitSwapchainImage(e.chain,&wait));
 glBindFramebuffer(GL_FRAMEBUFFER,e.fb);glFramebufferTexture2D(GL_FRAMEBUFFER,GL_COLOR_ATTACHMENT0,GL_TEXTURE_2D,e.imgs[k].image,0);
 require(glCheckFramebufferStatus(GL_FRAMEBUFFER)==GL_FRAMEBUFFER_COMPLETE,"incomplete");glViewport(0,0,e.w,e.h);
 auto f=v.fov;M R=rot(v.pose.orientation);
 glUniformMatrix3fv(glGetUniformLocation(prog,"rotation"),1,GL_FALSE,&R.x.x);
 glUniform3fv(glGetUniformLocation(prog,"eye"),1,&v.pose.position.x);
 glUniform4f(glGetUniformLocation(prog,"fr"),tanf(f.angleLeft),tanf(f.angleRight),tanf(f.angleDown),tanf(f.angleUp));
 renderEye=vec(v.pose.position);renderView=R;
 renderFr={tanf(f.angleLeft),tanf(f.angleRight),tanf(f.angleDown),tanf(f.angleUp)};
 auto area=coverage(e.w,e.h,vec(v.pose.position),R,tanf(f.angleLeft),tanf(f.angleRight),tanf(f.angleDown),tanf(f.angleUp));
 quality.draw(e.fb,area,e.w,e.h,indexCount);
 glBindFramebuffer(GL_FRAMEBUFFER,0);
 out={XR_TYPE_COMPOSITION_LAYER_PROJECTION_VIEW};out.pose=v.pose;out.fov=f;
 out.subImage={e.chain,{{0,0},{e.w,e.h}},0};
}

// Both swapchains share the same GL context. Submit all rendering before
// waiting once per stereo pair so neither eye can expose a clear or partial resolve.
void finishStereo(){
 glFinish();
 require(glGetError()==GL_NO_ERROR,"stereo draw error");
}
void renderStereo(XrView* v,XrCompositionLayerProjectionView* views){
 for(int i=0;i<2;++i)render(eyes[i],v[i],views[i]);
 finishStereo();
 XrSwapchainImageReleaseInfo rel{XR_TYPE_SWAPCHAIN_IMAGE_RELEASE_INFO};
 for(auto& e:eyes)XR(xrReleaseSwapchainImage(e.chain,&rel));
}

#include "hands.hpp"
#include "dog.hpp"

void run(bool test,bool camera,bool gaze,bool bench){
 vector<const char*> names={XR_KHR_OPENGL_ENABLE_EXTENSION_NAME,XR_EXT_HAND_TRACKING_EXTENSION_NAME,XR_EXT_HAND_TRACKING_DATA_SOURCE_EXTENSION_NAME,XR_EXT_LOCAL_FLOOR_EXTENSION_NAME,XR_EXT_USER_PRESENCE_EXTENSION_NAME};
 uint32_t n=0;XR(xrEnumerateInstanceExtensionProperties(nullptr,0,&n,nullptr));
 vector<XrExtensionProperties> exts(n,{XR_TYPE_EXTENSION_PROPERTIES});
 XR(xrEnumerateInstanceExtensionProperties(nullptr,n,&n,exts.data()));
 auto available=[&](const char* name){return any_of(exts.begin(),exts.end(),[&](auto& e){return !strcmp(e.extensionName,name);});};
 refresh.supported=available(XR_FB_DISPLAY_REFRESH_RATE_EXTENSION_NAME);
 if(refresh.supported)names.push_back(XR_FB_DISPLAY_REFRESH_RATE_EXTENSION_NAME);
 attention.enabled=(gaze||mailbox.active)&&available(XR_EXT_EYE_GAZE_INTERACTION_EXTENSION_NAME);
 if(attention.enabled)names.push_back(XR_EXT_EYE_GAZE_INTERACTION_EXTENSION_NAME);
 attention.valve=available("XR_VALVE_frame_controller_interaction");
 if(attention.valve)names.push_back("XR_VALVE_frame_controller_interaction");
 XrInstanceCreateInfo ci{XR_TYPE_INSTANCE_CREATE_INFO};ci.enabledExtensionCount=names.size();ci.enabledExtensionNames=names.data();
 strcpy(ci.applicationInfo.applicationName,"FrameAI Companion");ci.applicationInfo.apiVersion=XR_MAKE_VERSION(1,0,34);
 XR(xrCreateInstance(&ci,&xr));
 XrSystemGetInfo info{XR_TYPE_SYSTEM_GET_INFO,nullptr,XR_FORM_FACTOR_HEAD_MOUNTED_DISPLAY};XR(xrGetSystem(xr,&info,&sys));
 XrSystemUserPresencePropertiesEXT presence{XR_TYPE_SYSTEM_USER_PRESENCE_PROPERTIES_EXT};
 XrSystemEyeGazeInteractionPropertiesEXT tracking{XR_TYPE_SYSTEM_EYE_GAZE_INTERACTION_PROPERTIES_EXT};
 if(attention.enabled)presence.next=&tracking;
 XrSystemProperties props{XR_TYPE_SYSTEM_PROPERTIES,&presence};XR(xrGetSystemProperties(xr,sys,&props));
 attention.enabled=attention.enabled&&tracking.supportsEyeGazeInteraction;
 bool worn=!presence.supportsUserPresence;
 glSetup();pipeline();
 if(!camera&&access("labrador.k10",R_OK)==0)lab.init("labrador.k10");
 XrActionSetCreateInfo act{XR_TYPE_ACTION_SET_CREATE_INFO};
 strcpy(act.actionSetName,"companion");strcpy(act.localizedActionSetName,"Companion");
 XrActionSet set{};XR(xrCreateActionSet(xr,&act,&set));
 attention.bind(set);
 // Register an independent optional set. It stays inactive until the local
 // checkbox explicitly requests it. No gaze polling in controller-only mode.
 XrActionSet sets[]={set,attention.gazeSet};
 XrSessionActionSetsAttachInfo attach{XR_TYPE_SESSION_ACTION_SETS_ATTACH_INFO,nullptr,attention.enabled?2u:1u,sets};
 XR(xrAttachSessionActionSets(session,&attach));
 XrReferenceSpaceCreateInfo space{XR_TYPE_REFERENCE_SPACE_CREATE_INFO};space.poseInReferenceSpace.orientation.w=1;
 space.referenceSpaceType=XR_REFERENCE_SPACE_TYPE_LOCAL_FLOOR_EXT;
 if(XR_FAILED(xrCreateReferenceSpace(session,&space,&floorSpace))){
  space.referenceSpaceType=XR_REFERENCE_SPACE_TYPE_STAGE;
  XR(xrCreateReferenceSpace(session,&space,&floorSpace));}
 auto create=proc<PFN_xrCreateHandTrackerEXT>("xrCreateHandTrackerEXT");
 auto locate=proc<PFN_xrLocateHandJointsEXT>("xrLocateHandJointsEXT");
 XrHandTrackerEXT trackers[2]={};
 XrHandTrackingDataSourceEXT src=XR_HAND_TRACKING_DATA_SOURCE_UNOBSTRUCTED_EXT;
 XrHandTrackingDataSourceInfoEXT filter{XR_TYPE_HAND_TRACKING_DATA_SOURCE_INFO_EXT,nullptr,1,&src};
 for(int h=0;h<2;h++){
  XrHandTrackerCreateInfoEXT tc{XR_TYPE_HAND_TRACKER_CREATE_INFO_EXT,&filter,h?XR_HAND_RIGHT_EXT:XR_HAND_LEFT_EXT,XR_HAND_JOINT_SET_DEFAULT_EXT};
  auto res=create(session,&tc,&trackers[h]);printf("free-hand tracker %d result=%d\n",h,res);
 }
 double start=now(),last=start,log=start,anchorAfter=start,lastHand=start,unfocused=start;
 bool running=false,anchored=false,focused=false,seenFocus=false;
 int frames=0,native=0,touches=0,visible=0,rendered=0;
 bool touching=false;
 V origin; M axes; Dog dog; Optical optical;
 Timing timings; bool ratesReady=false;
 FreeHands hands;
 PetHaptics haptics;
 int external=0,contours=0,checks=0,tracked=0,failed=0;
 XrSessionState state=XR_SESSION_STATE_UNKNOWN;
 while(!stopFlag&&now()-start<(test?12.:1790.)){
  XrEventDataBuffer event{XR_TYPE_EVENT_DATA_BUFFER};
  while(xrPollEvent(xr,&event)==XR_SUCCESS){
   if(event.type==XR_TYPE_EVENT_DATA_USER_PRESENCE_CHANGED_EXT){
    worn=((XrEventDataUserPresenceChangedEXT*)&event)->isUserPresent;
    if(!worn)haptics.stop();
    if(worn){anchored=false;anchorAfter=now()+.5;}
   }else if(event.type==XR_TYPE_EVENT_DATA_SESSION_STATE_CHANGED){
    state=((XrEventDataSessionStateChanged*)&event)->state;
    printf("XR state=%d\n",state);focused=state==XR_SESSION_STATE_FOCUSED;
    if(!focused)haptics.stop();
    if(state==XR_SESSION_STATE_READY){XrSessionBeginInfo begin{XR_TYPE_SESSION_BEGIN_INFO,nullptr,XR_VIEW_CONFIGURATION_TYPE_PRIMARY_STEREO};XR(xrBeginSession(session,&begin));running=true;}
    if(state==XR_SESSION_STATE_STOPPING){refresh.reset(session);xrEndSession(session);running=false;stopFlag=1;}
    if(state==XR_SESSION_STATE_EXITING||state==XR_SESSION_STATE_LOSS_PENDING)stopFlag=1;
   }else if(event.type==XR_TYPE_EVENT_DATA_INTERACTION_PROFILE_CHANGED){
    haptics.stop();
    XrInteractionProfileState right{XR_TYPE_INTERACTION_PROFILE_STATE};
    if(XR_SUCCEEDED(xrGetCurrentInteractionProfile(session,attention.path("/user/hand/right"),&right)))
     attention.frameButtons=attention.valve&&right.interactionProfile==attention.path("/interaction_profiles/valve/frame_controller_valve");
   }else if(event.type==XR_TYPE_EVENT_DATA_REFERENCE_SPACE_CHANGE_PENDING){anchored=false;anchorAfter=now()+.5;}
   else if(event.type==XR_TYPE_EVENT_DATA_INSTANCE_LOSS_PENDING)stopFlag=1;
   event={XR_TYPE_EVENT_DATA_BUFFER};
  }
  mailbox.tick(now(),min(.08,now()-last));
  if(!running||stopFlag){usleep(15000);continue;}
  XrFrameState fs{XR_TYPE_FRAME_STATE}; XrFrameWaitInfo wi{XR_TYPE_FRAME_WAIT_INFO};
  XR(xrWaitFrame(session,&wi,&fs));
  XrFrameBeginInfo bi{XR_TYPE_FRAME_BEGIN_INFO};XR(xrBeginFrame(session,&bi));
  double tm=now();float dt=min(.08,tm-last);last=tm;
  if(focused||(!seenFocus&&state==XR_SESSION_STATE_VISIBLE))unfocused=tm;
  bool useHands=worn&&(focused||(!seenFocus&&state==XR_SESSION_STATE_VISIBLE));
  if(centerFlag){anchored=false;anchorAfter=tm+.12;centerFlag=0;}
  attention.valid=false;attention.toyActive=false;
  for(auto& p:attention.pad)p.clear();
  int inputs=0;
  bool allowHands=useHands&&!bench&&anchored&&fs.shouldRender&&(!mailbox.active||tm-mailbox.last<.45);
  hands.begin(allowHands);
  bool wantEyes=mailbox.active&&(cue.mic&32)&&tm-mailbox.last<.45;
  bool useEyes=wantEyes&&attention.enabled;
  if(focused&&worn){
   XrActiveActionSet activeSets[]={{set,XR_NULL_PATH},{attention.gazeSet,XR_NULL_PATH}};
   XrActionsSyncInfo sync{XR_TYPE_ACTIONS_SYNC_INFO,nullptr,useEyes?2u:1u,activeSets};
   if(xrSyncActions(session,&sync)==XR_SUCCESS)attention.poll(fs.predictedDisplayTime,useEyes);
  }
  for(auto& p:attention.pad)if(!p.valid&&!p.palmValid)p.trigger(false,0);
  if(!useEyes)attention.forget();
  if(focused&&!seenFocus){seenFocus=true;if(!anchored)anchorAfter=tm+.5;}
  XrCompositionLayerProjectionView views[2];XrCompositionLayerProjection layer{XR_TYPE_COMPOSITION_LAYER_PROJECTION};
  layer.space=floorSpace;layer.layerFlags=XR_COMPOSITION_LAYER_BLEND_TEXTURE_SOURCE_ALPHA_BIT;layer.viewCount=2;layer.views=views;
  XrCompositionLayerBaseHeader* header=(XrCompositionLayerBaseHeader*)&layer;
  XrFrameEndInfo end{XR_TYPE_FRAME_END_INFO};end.displayTime=fs.predictedDisplayTime;end.environmentBlendMode=XR_ENVIRONMENT_BLEND_MODE_ALPHA_BLEND;
  bool show=false,toyDrawn=false,located=false;
  PetHaptics::Touch petHands[2]{};
  static int roomEpoch=0;
  static double viewSent=0;
  static double soundSent=0;
  static V lastSound{};
  bool hasRoomView=false,hasSound=false;
  if(fs.shouldRender){
   XrView v[2]={{XR_TYPE_VIEW},{XR_TYPE_VIEW}};uint32_t count;
   XrViewLocateInfo li{XR_TYPE_VIEW_LOCATE_INFO,nullptr,XR_VIEW_CONFIGURATION_TYPE_PRIMARY_STEREO,fs.predictedDisplayTime,floorSpace};
   XrViewState vs{XR_TYPE_VIEW_STATE};XR(xrLocateViews(session,&li,&vs,2,&count,v));
   if(count==2&&(vs.viewStateFlags&3)==3){
    located=true;
    V eye=(vec(v[0].pose.position)+vec(v[1].pose.position))*.5;
    M R=rot(v[0].pose.orientation);
    V forward=R.z*(-1);forward.y=0;
    if(tm>=anchorAfter&&!anchored&&forward.len()>.09&&eye.y>.20&&eye.y<2.6){
     forward=forward.unit();origin=eye+forward*((mailbox.active||lab.enabled)?.73f:.45f);origin.y=0;
     V fwd=ry(.38f)*(forward*(-1));axes={fwd,Y,fwd.cross(Y)};
     if(lab.enabled){lab.body.reset();teddy.reset();}
     sceneFocus.reset();++roomEpoch;anchored=true;puts("floor anchor ready");}
    if(bench){
     // A repeatable in-view workload, independent of headset orientation. No tracking input to the face.
     V toward=R.z;
     axes={toward,R.y,toward.cross(R.y)};
     origin=eye-toward*1.12f-R.y*.258f;
     cue.jaw=.54f+.44f*sinf((tm-start)*13);cue.round=.5f+.45f*sinf((tm-start)*6);
     cue.tip=.5f+.4f*cosf((tm-start)*9);cue.mood=sinf((tm-start)*1.8);
     anchored=true;
    }
    if(mailbox.active&&anchored&&worn){
     static bool notified=false;
     if(!notified){puts("DOG_READY");notified=true;}
    }
    if(mailbox.active&&anchored&&useHands&&(cue.mic&18)==18&&forward.len()>.66f&&
       (vs.viewStateFlags&12)==12){
     hasRoomView=true;
     if(tm-viewSent>.085){
      // OpenXR forward is -Z. Positive heading turns toward +X (right).
      printf("DOG_VIEW %d %.3f %.3f %.2f\n",roomEpoch,eye.x,eye.z,atan2f(forward.x,-forward.z)*57.29578f);
      viewSent=tm;
     }
    }
    if(mailbox.active&&anchored&&useHands&&!bench&&(cue.mic&2)&&(vs.viewStateFlags&12)==12){
     float half=(tanf(v[0].fov.angleRight)-tanf(v[0].fov.angleLeft)+
                 tanf(v[1].fov.angleRight)-tanf(v[1].fov.angleLeft))*.25f;
     const V dogPosition=lab.enabled?lab.body.root(origin,axes.x):origin;
     sceneFocus.track(tm,eye,R,half,lab.enabled?&dogPosition:nullptr);
    }else sceneFocus.reset();
    if(anchored){
     vector<V> joints;
     if(allowHands&&(vs.viewStateFlags&12)==12){
      for(int i=0;i<2;++i)if(trackers[i]){
       XrHandJointsLocateInfoEXT hi{XR_TYPE_HAND_JOINTS_LOCATE_INFO_EXT,nullptr,floorSpace,fs.predictedDisplayTime};
       XrHandTrackingDataSourceStateEXT source{XR_TYPE_HAND_TRACKING_DATA_SOURCE_STATE_EXT};
       XrHandJointLocationEXT js[XR_HAND_JOINT_COUNT_EXT]{};
       XrHandJointLocationsEXT hl{XR_TYPE_HAND_JOINT_LOCATIONS_EXT,&source,XR_FALSE,XR_HAND_JOINT_COUNT_EXT,js};
       ++checks;
       if(XR_SUCCEEDED(locate(trackers[i],&hi,&hl))){
        if(hl.isActive&&source.isActive&&source.dataSource==src)++tracked;
        hands.pair[i].fromXR(hl,source,eye);
       }else ++failed;
      }
      const M right=rot(v[1].pose.orientation);
      const V back=(R.z+right.z).unit(),side=(R.y+right.y).cross(back).unit();
      hands.collect(joints,tm,eye,{side,back.cross(side),back},tm+fs.predictedDisplayPeriod*1e-9);
      if(hands.source==1)native++;
      if(hands.source==2)external++;
      if(!joints.empty())lastHand=tm;
     }else hands.begin(false);
     bool fallback=camera&&useHands&&tm-lastHand>2.0;
     balls.clear();
     if(!joints.empty())inputs|=1;
     if(!focused)inputs|=4;
     int selected=0;
     if(lab.enabled&&lab.visible&&mailbox.active&&worn&&(cue.mic&4)){
      int area=(cue.mic>>7)&7;
      selected=area<=5?max(1,area):0;
     }
     // Dashboard focus affects physical inputs, not local toy simulation.
     bool showToy=lab.enabled&&lab.visible&&worn&&!bench&&(focused||state==XR_SESSION_STATE_VISIBLE);
     if(showToy){
      bool petting[2]{};
      for(int h:{0,1}){
       auto& p=attention.pad[h];
       if(p.valid||p.palmValid)inputs|=2;
       if(focused&&allowHands&&(vs.viewStateFlags&12)==12){
        petHands[h]=PetHaptics::contact(p,lab);
        petting[h]=petHands[h].zone!=0;
       }
      }
      teddy.step(dt,(cue.mic&8)!=0,lab.origin,lab.basis.z,lab.bite(),
                 lab.body.actual()==Posture::Sniff,(cue.mic&64)!=0,petting);
      int handZone=PetHaptics::interact(lab.care,petHands,attention.pad,teddy.blocked,dt);
      if(handZone)selected=handZone;
     }else for(auto& r:lab.care.rub)r={};
     if(sceneFocus.mode>=5&&(!useHands||!mailbox.active||tm-mailbox.last>.45||!(cue.mic&2)||(teddy.state&&!teddy.onFloor())))
      sceneFocus.clear();
     ToyPose play{teddy.point,teddy.taken(),teddy.state==Teddy::Teased,teddy.mine(),teddy.state==Teddy::Cuddling,showToy&&teddy.onFloor()};
     bool contact=lab.enabled?lab.animate(tm-start,dt,origin,axes,eye,R,joints,bench,play,nullptr,selected):
       dog.update(tm-start,dt,origin,axes,eye,R,joints,optical,fallback);
     // Only export a local source offset during speech mode. No world
     // coordinates, visual attention or eye tracking are needed for sound.
     if(mailbox.active&&(cue.mic&1)&&worn&&(focused||state==XR_SESSION_STATE_VISIBLE)&&
        (vs.viewStateFlags&12)==12){
      const V mouth=lab.enabled?lab.bite():dog.head;
      const V sound=listenerOffset(mouth,eye,R,rot(v[1].pose.orientation));
      hasSound=isfinite(sound.len())&&sound.len()<100;
      if(hasSound&&(!soundSent||tm-soundSent>=.12||
          (tm-soundSent>=.015&&(sound-lastSound).len()>.003f))){
       printf("DOG_AUDIO %.3f %.3f %.3f\n",sound.x,sound.y,sound.z);
       lastSound=sound;soundSent=tm;
      }
     }
     if(showToy){
      teddy.attach(lab.bite(),lab.muzzle());
      size_t startToy=balls.size();
      teddy.draw();
      toyDrawn=balls.size()>startToy;
     }
     if(contact&&!touching)touches++;
     touching=contact;show=useHands;
     V rel=R.inv((lab.enabled?lab.face:dog.head)-eye);
     bool inView=rel.z<-.03f&&rel.x>-rel.z*tanf(v[0].fov.angleLeft)&&rel.x<-rel.z*tanf(v[0].fov.angleRight)&&rel.y>-rel.z*tanf(v[0].fov.angleDown)&&rel.y<-rel.z*tanf(v[0].fov.angleUp);
     if(inView)visible++;
    }else {balls.clear();lab.visible=false;}
    if(lab.visible&&lab.enabled)floorShadows(toyDrawn,origin.y);
    if(lab.visible&&lab.enabled){
     hands.draw(eye);
     if(hands.outlined)contours++;
     inputs|=hands.source<<3;
    }
    if(mailbox.active)micIndicator(eye,R);
    prepare();
    addLabBounds();
    renderStereo(v,views);
    end.layerCount=1;end.layers=&header;frames++;rendered++;
   }
  }
  if(!located||!anchored){
   sceneFocus.reset();hands.begin(false);
   for(auto& r:lab.care.rub)r={};
  }
  if(!hasSound&&soundSent){
   puts("DOG_AUDIO paused");soundSent=0;lastSound={};
  }
  if(!hasRoomView&&viewSent){
   puts("DOG_VIEW paused");viewSent=0;
  }
  if(!show)optical.enable(false);
  XR(xrEndFrame(session,&end));
  const int setting=mailbox.active?(cue.mic>>10)&3:2;
  if(focused&&worn&&allowHands&&lab.enabled&&lab.visible&&end.layerCount&&setting&&!test&&!stopFlag&&!centerFlag)
   haptics.frame(tm-start,dt,petHands,setting,lab.mood[1]+lab.mood[3],lab.phase);
  else haptics.stop();
  if(mailbox.active&&lab.enabled){
   // Only acknowledge the pose after submitting a visible, worn frame.
   bool published=end.layerCount&&lab.visible&&worn&&(focused||state==XR_SESSION_STATE_VISIBLE);
   // Only coarse state goes to the panel. Keep camera permission and hand
   // tracking gated even while a toy can be drawn underneath the dashboard.
   static double lastValid=-1;
   if(attention.valid)lastValid=tm;
   if(!wantEyes)lastValid=-1;
   int eyes=!wantEyes?0:!attention.enabled?1:!focused?2:lastValid>0&&tm-lastValid<.32?4:3;
   int buttons=attention.toyActive?(attention.frameButtons?2:1):0;
   int stage=!worn?1:!fs.shouldRender?2:!located?3:!anchored?4:published?0:5;
   const int goal=published&&show&&(cue.mic&2)&&sceneFocus.mode==8&&lab.body.approachId==sceneFocus.floorSample.id?lab.body.approachId:0;
   array<int,14> msg={lab.body.lastId,published?lab.actual():7,published?inputs:4,
                     published&&touching?lab.care.zone:0,published&&show&&(cue.mic&2)?1:0,published&&toyDrawn?teddy.state:0,eyes,buttons,stage,published&&show?lab.looking:0,
                     published&&show&&lab.looking&&(cue.mic&2)?sceneFocus.depthOrder(tm):0,
                     published&&touching&&lab.care.zone==lab.care.scratched()?1:0,goal,goal?lab.body.approachState(lab.origin,sceneFocus.point):0};
   static array<int,14> previous{};
   static double sent=0;
   if(msg!=previous||tm-sent>.65){
    printf("DOG_BODY %d %d %d %d %d %d %d %d %d %d %d %d %d %d\n",msg[0],msg[1],msg[2],msg[3],msg[4],msg[5],msg[6],msg[7],msg[8],msg[9],msg[10],msg[11],msg[12],msg[13]);
    previous=msg;sent=tm;
   }
  }
  // SteamVR may report 120 as a placeholder before its first visible frame.
  if(!ratesReady && rendered>=36 && (focused||state==XR_SESSION_STATE_VISIBLE)){
   refresh.enable(session);ratesReady=true;
  }
  const double period=fs.predictedDisplayPeriod/1e6;
  if(end.layerCount)timings.tick(tm,period);
  if(tm-log>=2.0){
   refresh.sample(session);
   char msg[512];snprintf(msg,sizeof msg,"model=%s move=%d state=%d worn=%d fps=%.1f anchor=%d inView=%d/%d checks=%d freeActive=%d failed=%d hands3d=%d stereoHands=%d outlineFrames=%d %s near=%d touches=%d\n",lab.enabled?"labrador":"robot",lab.body.request,state,worn,frames/(tm-log),anchored,visible,frames,checks,tracked,failed,native,external,contours,optical.status().c_str(),dog.approaches,touches);
   size_t used=strlen(msg);
   if(mailbox.active&&lab.enabled){
    snprintf(msg+used,sizeof msg-used,"pose=%d focused=%d controllers=%d pet=%d sharing=%d toy=%d toyDrawn=%d render=%d located=%d layers=%d button=%d vibration=%d/%d errors=%d\n",
     lab.actual(),focused,int(attention.pad[0].valid||attention.pad[0].palmValid)+int(attention.pad[1].valid||attention.pad[1].palmValid),touching,!!(cue.mic&2),teddy.state,toyDrawn,int(fs.shouldRender),located,int(end.layerCount),attention.toyActive,
     haptics.out[0].commands,haptics.out[1].commands,haptics.out[0].failures+haptics.out[1].failures);
    used=strlen(msg);
   }
   snprintf(msg+used,sizeof msg-used,"eye=%dx%d msaa=%d requested=%.1f displayHz=%.1f xrPeriodMs=%.2f intervalP95Ms=%.2f late=%d tiles=%u\n",
    eyes[0].w,eyes[0].h,quality.samples,refresh.requested,refresh.current,period,timings.p95(),timings.late,quality.tiles);
   if(mailbox.active){
    printf("DOG_STATUS %d %d %d %.1f %.1f %.2f %d %d %d %d\n",
     worn,useEyes,attention.valid,refresh.current,frames/(tm-log),timings.p95(),timings.late,eyes[0].w,eyes[0].h,quality.samples);
   }
   timings.clear();quality.tiles=0;
   printf("%s",msg);
   if(auto file=fopen("status","w")){fputs(msg,file);fclose(file);}
   log=tm;frames=native=external=contours=checks=tracked=failed=visible=0;
  }
  if(tm-unfocused>150&&seenFocus)break;
  if(test&&rendered>=500&&tm-start>=6.1)break;
 }
 haptics.stop();
 optical.enable(false);
 if(running){refresh.reset(session);xrRequestExitSession(session);}
 quality.release();
 xrDestroyInstance(xr);
 printf("stopped frames=%d\n",rendered);
}
#ifndef FRAMEAI_ROOM
int main(int argc,char** argv){
 setbuf(stdout,nullptr);setenv("DISPLAY",":0",0);signal(SIGUSR1,[](int){centerFlag=1;});signal(SIGINT,stopSignal);signal(SIGTERM,stopSignal);
 // In sofa mode the parent launcher already owns the exclusive installation lock.
 if(argc!=2||(string(argv[1])!="sofa"&&string(argv[1])!="eyes")){
  int fd=open("../.lock",O_RDONLY|O_NOFOLLOW);if(fd<0||flock(fd,LOCK_SH|LOCK_NB)!=0)return 2;
 }
 int guard=open(".run",O_CREAT|O_RDWR|O_NOFOLLOW,0600);if(guard<0||flock(guard,LOCK_EX|LOCK_NB)!=0)return 2;
 Profile profile;profile.apply();
 try{
  string mode=argc==2?argv[1]:"";
  if(mode=="sofa"||mode=="eyes")mailbox.start();
  run(mode=="test"||mode=="bench",mode=="start",mode=="eyes",mode=="bench");
 }
 catch(const exception& e){fprintf(stderr,"FrameAI: %s\n",e.what());return 1;}
 return 0;
}
#endif
