// Offscreen. No physical input, network, microphone, shared feed or saved images.
#define main companionMain
#include "dog.cpp"
#undef main
constexpr int w=768;
GLuint fb[2],rgba[2];
void load(){
 setenv("DISPLAY",":0",1);
 auto d=XOpenDisplay(nullptr);require(d,"display");

 int attrs[]={GLX_RENDER_TYPE,GLX_RGBA_BIT,GLX_DRAWABLE_TYPE,GLX_PBUFFER_BIT,
              GLX_RED_SIZE,8,GLX_GREEN_SIZE,8,GLX_BLUE_SIZE,8,0};
 int n=0;auto cfg=glXChooseFBConfig(d,DefaultScreen(d),attrs,&n);require(n,"no glx config");
 int buf[]={GLX_PBUFFER_WIDTH,16,GLX_PBUFFER_HEIGHT,16,0};
 auto drawable=glXCreatePbuffer(d,cfg[0],buf);
 auto ctx=glXCreateNewContext(d,cfg[0],GLX_RGBA_TYPE,nullptr,True);
 require(ctx&&glXMakeContextCurrent(d,drawable,drawable,ctx),"GLX");
 printf("GL %s %s\n",glGetString(GL_RENDERER),glGetString(GL_VERSION));
 pipeline();lab.init("labrador.k10");

 glGenFramebuffers(2,fb);glGenTextures(2,rgba);
 for(int i=0;i<2;i++){
  glBindFramebuffer(GL_FRAMEBUFFER,fb[i]);
  glBindTexture(GL_TEXTURE_2D,rgba[i]);
  glTexImage2D(GL_TEXTURE_2D,0,GL_SRGB8_ALPHA8,w,w,0,GL_RGBA,GL_UNSIGNED_BYTE,nullptr);
  glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_MIN_FILTER,GL_LINEAR);
  glFramebufferTexture2D(GL_FRAMEBUFFER,GL_COLOR_ATTACHMENT0,GL_TEXTURE_2D,rgba[i],0);
  require(glCheckFramebufferStatus(GL_FRAMEBUFFER)==GL_FRAMEBUFFER_COMPLETE,"eye");
 }
 require(quality.init(w),"MSAA init");
 printf("samples=%d edge=%d\n",quality.samples,quality.edge);

}

BareHand sample(V wrist,V eye){
 BareHand h;
 h.set(0,wrist,.02f,eye);
 for(int i=0;i<5;i++){
  V p=wrist+V{(i-2.5f)*.021f,i?.085f:.026f,0};
  for(int j=0;j<4;j++){
   h.set(i*4+j+1,p,0,eye);
   p=p+V{i?(i-2.5f)*.004f:-.016f,i?.028f:.021f,0};
  }
 }
 require(h.valid==0x1fffff&&h.coherent(),"bad fixture");
 return h;
}
void sources(){
 V wrist{.05f,-.2f,-.35f};
 auto h=sample(wrist,{});
 XrHandJointLocationEXT js[26]{};
 XrHandJointLocationsEXT hl{XR_TYPE_HAND_JOINT_LOCATIONS_EXT,nullptr,XR_TRUE,26,js};
 XrHandTrackingDataSourceStateEXT source{XR_TYPE_HAND_TRACKING_DATA_SOURCE_STATE_EXT};
 source.isActive=XR_TRUE;
 for(int k=0;k<21;++k){
  auto& j=js[k+1+(k+3)/4-(k?1:0)];V v=h.point[k];
  j.pose.position={v.x,v.y,v.z};j.locationFlags=10;
 }
 BareHand a;
 source.dataSource=XR_HAND_TRACKING_DATA_SOURCE_CONTROLLER_EXT;
 require(!a.fromXR(hl,source,{}),"controller masquerading as a hand");
 source.dataSource=XR_HAND_TRACKING_DATA_SOURCE_UNOBSTRUCTED_EXT;
 require(a.fromXR(hl,source,{})&&a.valid==h.valid&&(a.point[8]-h.point[8]).len()<1e-5,"XR mapping");
 js[10].locationFlags=2;
 require(a.fromXR(hl,source,{})&&!a.has(8),"untracked index tip");
 js[1].locationFlags=0;
 require(!a.fromXR(hl,source,{}),"lost wrist");
 LocalSkeleton s;
 LocalSkeleton::Packet p{};memcpy(p.magic,"FHHANDS1",8);
 p.version=4;p.size=5152;p.capture=1000000000;p.publish=1030000000;p.count=2;p.seq=4;
 for(auto& x:p.hand){
  x.flags=2;x.confidence=.87f;
  copy(h.point.begin(),h.point.end(),x.p);
 }
 array<BareHand,2> pair{};
 V head{.2f,1.35f,.2f};M view=ry(.25f);
 s.remember(1,head,view);s.remember(1.055,head+X*.02f,ry(.4f));
 require(s.decode(p,1.05,pair)&&pair[0].valid&&pair[1].valid,"two valid stereo hands");
 require((pair[0].point[0]-(head+view*wrist)).len()<1e-5,"used latest pose instead of capture pose");
 require(!s.decode(p,1.12,pair)&&!pair[0].valid,"stale pose");
 p.seq=5;require(!s.decode(p,1.06,pair),"partial write");p.seq=6;
 p.hand[0].flags=0;p.hand[1].confidence=.1f;
 require(s.decode(p,1.06,pair)&&!pair[0].valid&&!pair[1].valid,"low quality or monocular");
 p.hand[0].flags=2;p.hand[0].p[4].x=NAN;
 require(s.decode(p,1.06,pair)&&!pair[0].valid,"NaN");
 s.clear();require(!s.decode(p,1.06,pair),"lost tracking history");
 puts("XR source, missing joints, stereo, timestamp, two hands, uncertainty and lost tracking OK");
}
using Image=vector<unsigned char>;
Image renderTest(FreeHands hands,V eye,int side,bool drawMic=false){
 glUseProgram(prog);glBindVertexArray(vao);
 renderView={};renderFr={-.48,.48,-.48,.48};
 renderEye=eye+X*(side?.032f:-.032f);
 balls.clear();floorShadows(false,0);hands.draw(eye);
 if(drawMic)micIndicator(eye,{});
 prepare();addLabBounds();
 glUniformMatrix3fv(glGetUniformLocation(prog,"rotation"),1,GL_FALSE,&renderView.x.x);
 glUniform3fv(glGetUniformLocation(prog,"eye"),1,&renderEye.x);
 glUniform4fv(glGetUniformLocation(prog,"fr"),1,renderFr.data());
 auto area=coverage(w,w,renderEye,renderView,-.48,.48,-.48,.48);
 quality.draw(fb[side],area,w,w,indexCount);
 finishStereo();glBindFramebuffer(GL_FRAMEBUFFER,fb[side]);
 Image img(w*w*4);glReadPixels(0,0,w,w,GL_RGBA,GL_UNSIGNED_BYTE,img.data());
 require(glGetError()==GL_NO_ERROR,"readback");return img;
}
int main(){
 setbuf(stdout,nullptr);sources();load();
 float t=.1f,dt=1.f/120;
 V eye{0,.4f,.8f};M axes{Z,Y,Z.cross(Y)};
 cue.action=Posture::Sit;cue.serial=1;
 auto step=[&](vector<V> joints={}){
  t+=dt;return lab.animate(t,dt,{},axes,eye,{},joints,false,{});
 };
 for(int i=0;i<220;i++)step();
 eye=lab.face+Z*.68f;
 FreeHands front,behind;
 front.pair[0]=sample(lab.face-Y*.055f+Z*.25f,eye);
 behind.pair[0]=sample(lab.face-Y*.055f-Z*.17f,eye);
 require(behind.pair[0].nearby(eye),"behind-hand fixture must be rendered for depth test");
 FreeHands both=front;
 both.pair[1]=sample(lab.face-Y*.138f+Z*.22f+X*.013f,eye);
 double center[2]{};
 for(int side:{0,1}){
  auto base=renderTest({},eye,side),cut=renderTest(front,eye,side),hidden=renderTest(behind,eye,side);
  int clear=0,rim=0,dark=0,leak=0;
  for(size_t j=0;j<base.size();j+=4){
   if(base[j+3]==255&&cut[j+3]==0){
    require(cut[j]+cut[j+1]+cut[j+2]==0,"unassociated alpha");
    ++clear;center[side]+=(j/4)%w;
   }
   if(base[j+3]==255&&hidden[j+3]!=255)++leak;
   if(cut[j+3]==255&&cut[j]<165&&cut[j+1]>248&&cut[j+2]>225)++rim;
   if(cut[j+3]==255&&cut[j]<30&&cut[j+1]<48&&cut[j+2]<54&&cut[j+2]>39)++dark;
  }
  printf("eye=%d cleared=%d mint=%d dark=%d background leaks=%d\n",side,clear,rim,dark,leak);
  require(clear>2000&&rim>180&&dark>80&&!leak,"occlusion / rim");
  center[side]/=clear;
  auto overlap=renderTest(both,eye,side);
  int more=0;
  for(size_t j=3;j<base.size();j+=4)if(base[j]==255){
   if(cut[j]==0)require(overlap[j]==0,"internal contour on crossing hands");
   else if(overlap[j]==0)++more;
  }
  printf("extra cutout with second hand %d\n",more);
  require(more>120,"second hand did not contribute");
  require(renderTest({},eye,side)==base,"stale cutout");
 }
 require(center[0]>center[1]+35,"stereo parallax");
 vector<V> joints;
 FreeHands pet;pet.pair[0]=sample(lab.face-Y*.165f+Z*.058f,eye);
 pet.pair[0].contacts(joints);
 for(int i=0;i<20;i++)step(joints);
 require(lab.care.zone==Comfort::Head,"no head contact");
 auto img=renderTest(pet,eye,0);
 int warm=0;
 for(size_t j=0;j<img.size();j+=4)if(img[j]>250&&img[j+1]>195&&img[j+2]<160&&img[j+3]==255)warm++;
 require(warm>60,"no touch feedback");
 pet.begin(false);require(!pet.pair[0].valid,"no reset");
 for(int i=0;i<20;i++)step();
 require(!lab.care.zone,"contact stuck");
 puts("Parallax, head contact, warm feedback, release, clean redraw OK");
}
