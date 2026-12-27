// Offscreen production draw path. Compare identical dog poses with/without
// the toy. Never open OpenXR, capture the desktop or store the test pixels.
#define main companionMain
#include "dog.cpp"
#undef main

// Read the alpha that OpenXR will receive, including the production MSAA
// resolve. All viewpoints, poses and backgrounds are synthetic.
void testFloor(int w){
 GLuint fb,rgba;glGenFramebuffers(1,&fb);glBindFramebuffer(GL_FRAMEBUFFER,fb);
 glGenRenderbuffers(1,&rgba);glBindRenderbuffer(GL_RENDERBUFFER,rgba);
 glRenderbufferStorage(GL_RENDERBUFFER,GL_SRGB8_ALPHA8,w,w);
 glFramebufferRenderbuffer(GL_FRAMEBUFFER,GL_COLOR_ATTACHMENT0,GL_RENDERBUFFER,rgba);
 require(glCheckFramebufferStatus(GL_FRAMEBUFFER)==GL_FRAMEBUFFER_COMPLETE,"shadow target");
 require(quality.init(w),"MSAA init");
 auto camera=[](V eye,V at){
  V back=(eye-at).unit(),right=Y.cross(back).unit();
  renderEye=eye;renderView={right,back.cross(right),back};renderFr={-.465,.465,-.465,.465};
  glUniformMatrix3fv(glGetUniformLocation(prog,"rotation"),1,GL_FALSE,&renderView.x.x);
  glUniform3fv(glGetUniformLocation(prog,"eye"),1,&renderEye.x);
  glUniform4fv(glGetUniformLocation(prog,"fr"),1,renderFr.data());
 };
 auto draw=[&](bool cropped=false){
  prepare();
  auto f=renderFr;
  DrawBounds area=cropped?coverage(w,w,renderEye,renderView,f[0],f[1],f[2],f[3]):DrawBounds{0,0,w,w};
  quality.draw(fb,area,w,w,indexCount);
  glBindFramebuffer(GL_FRAMEBUFFER,fb);
  vector<unsigned char> img(w*w*4);
  glReadPixels(0,0,w,w,GL_RGBA,GL_UNSIGNED_BYTE,img.data());
  GLboolean write;glGetBooleanv(GL_DEPTH_WRITEMASK,&write);
  require(write&&!glIsEnabled(GL_BLEND)&&glGetError()==GL_NO_ERROR,"shadow GL state");
  return img;
 };
 auto peak=[](const auto& img){
  int a=0;
  for(size_t i=3;i<img.size();i+=4)a=max(a,int(img[i]));
  return a;
 };
 teddy.reset();lab.body.reset();
 teddy.state=Teddy::Near;teddy.point={.21f,Teddy::floorY,.158f};teddy.upright(ry(-.12f)*Z);
 V eye{.33f,.78f,.94f},toward=ry(.38f)*Z;
 float t=8;
 for(int pose:{Posture::Sit,Posture::Stand,Posture::Lie}){
  cue.action=pose;++cue.serial;
  for(int step=0;step<600;step++){
   t+=1.f/120;
   lab.animate(t,1.f/120,{-.115f,0,0},{toward,Y,toward.cross(Y)},eye,{},{},false,{});
  }
  require(lab.body.actual()==pose,"shadow pose");
  for(float shift:{-.032f,.032f}){
   camera(eye+X*shift,{0,.20f,-.04f});
   balls.clear();teddy.draw();
   auto plain=draw();
   // Compare visible floor alpha at identical poses. Ignore the silhouettes
   // of the opaque models, including any partially covered MSAA pixels.
   auto modelCount=balls.size();
   FloorLight original;original.strength=1;
   floorShadows(false,0,original);
   auto oldDog=draw();
   FloorShadows(0,original).toy();
   auto oldBoth=draw();
   balls.resize(modelCount);
   floorShadows(false,0);
   auto dogOnly=draw();
   FloorShadows(0,{}).toy();
   auto shaded=draw();
   int dog=0,toy=0,clear=0,opaque=0,peakDog=0,peakToy=0;
   double beforeDog=0,beforeToy=0,afterDog=0,afterToy=0;
   for(int j=0;j<w*w;j++){
    int i=j*4,a=i+3;
    if(plain[a]==255){
     require(equal(plain.begin()+i,plain.begin()+i+4,shaded.begin()+i),"shadow over model");
     opaque++;
    }
    if(!plain[a]){
     if(!shaded[a])clear++;
     else require(!(shaded[i]|shaded[i+1]|shaded[i+2]),"shadow RGB must be black");
     int d=dogOnly[a],b=int(shaded[a])-d;
     beforeDog+=oldDog[a];beforeToy+=int(oldBoth[a])-oldDog[a];
     afterDog+=d;afterToy+=b;
     if(d>4){dog++;peakDog=max(peakDog,d);}
     if(b>4){toy++;peakToy=max(peakToy,b);}
    }
   }
   printf("shadow pose=%d shift=%.3f dog=%d toy=%d peaks=%d/%d solid=%d samples=%d\n",
          pose,shift,dog,toy,peakDog,peakToy,opaque,quality.samples);
   require(dog>800&&toy>100&&opaque>5000&&clear>w*w/3,"shadow areas");
   require(beforeDog>0&&beforeToy>0,"reference floor shadows");
   double dogGain=afterDog/beforeDog,toyGain=afterToy/beforeToy;
   printf("visible floor alpha gain dog=%.3f toy=%.3f\n",dogGain,toyGain);
   require(dogGain>1.08&&dogGain<1.25&&toyGain>1.08&&toyGain<1.25,"floor shadow contrast");
   require(peakDog>25&&peakToy>25&&peakDog<245&&peakToy<245,"shadow transparency");
   lab.visible=false;balls.clear();floorShadows(true,0);
   for(const auto& b:balls)require(b.mesh==Part::Shadow&&b.p.y==0&&b.x.y==0&&b.z.y==0,"floor placement");
   auto full=draw(),crop=draw(true);
   for(size_t i=3;i<full.size();i+=4)require(abs(full[i]-crop[i])<=1,"shadow clipped");
   lab.visible=true;
  }
 }
 lab.visible=false;
 auto toyAlpha=[&](float lift){
  teddy.point.y=Teddy::floorY+lift;balls.clear();FloorShadows(0,{}).toy();
  return peak(draw(true));
 };
 int low=toyAlpha(0),mid=toyAlpha(.12f),high=toyAlpha(.6f);
 teddy.reset();
 require(low>mid&&mid>high&&high<12&&toyAlpha(0)==0,"lift and hide toy");
 printf("toy shadow peak alpha /255 floor=%d lift12cm=%d lift60cm=%d hidden=0\n",low,mid,high);
 quality.release();glDeleteFramebuffers(1,&fb);glDeleteRenderbuffers(1,&rgba);
}

int main(){
 setenv("DISPLAY",":0",1);

 auto d=XOpenDisplay(nullptr);require(d,"display");
 constexpr int w=600;
 int attrs[]={GLX_RENDER_TYPE,GLX_RGBA_BIT,GLX_DRAWABLE_TYPE,GLX_PBUFFER_BIT,GLX_RED_SIZE,8,GLX_GREEN_SIZE,8,GLX_BLUE_SIZE,8,GLX_DEPTH_SIZE,24,0};
 int n=0; auto cfg=glXChooseFBConfig(d,DefaultScreen(d),attrs,&n);require(n,"no glx config");
 int buf[]={GLX_PBUFFER_WIDTH,w,GLX_PBUFFER_HEIGHT,w,0};
 auto drawable=glXCreatePbuffer(d,cfg[0],buf);auto ctx=glXCreateNewContext(d,cfg[0],GLX_RGBA_TYPE,nullptr,True);
 require(ctx&&glXMakeContextCurrent(d,drawable,drawable,ctx),"GLX");
 printf("GL %s\n",glGetString(GL_RENDERER));
 glViewport(0,0,w,w);glEnable(GL_DEPTH_TEST);

 pipeline();lab.init("labrador.k10");
 V eye{0,1.30f,.73f};V toward=ry(.38f)*Z;M axes={toward,Y,toward.cross(Y)};
 V forward=(eye-V{0,.23f,.08f}).unit(), side=Y.cross(forward).unit();
 renderEye=eye;renderView={side,forward.cross(side),forward};renderFr={-.47,.47,-.47,.47};
 glUseProgram(prog);
 glUniformMatrix3fv(glGetUniformLocation(prog,"rotation"),1,GL_FALSE,&renderView.x.x);
 glUniform3fv(glGetUniformLocation(prog,"eye"),1,&eye.x);
 glUniform4fv(glGetUniformLocation(prog,"fr"),1,renderFr.data());
 auto draw=[&](bool show){
  balls.clear();
  if(show)teddy.draw();
  glClear(GL_COLOR_BUFFER_BIT|GL_DEPTH_BUFFER_BIT);
  prepare();drawParts();
  vector<unsigned char> rgb(w*w*3);
  glReadPixels(0,0,w,w,GL_RGB,GL_UNSIGNED_BYTE,rgb.data());
  require(glGetError()==GL_NO_ERROR,"GL error");
  return rgb;
 };
 cue.serial=5;cue.action=3;
 constexpr float dt=1.f/120;
 for(int i=0;i<850;i++){
  V p=lab.bite();
  if(i)teddy.step(dt,i<60,lab.origin,lab.basis.z,p,lab.body.actual()==Posture::Sniff);
  ToyPose play{teddy.point,teddy.taken(),teddy.state==Teddy::Teased,teddy.mine(),teddy.state==Teddy::Cuddling};
  lab.animate(i*dt,dt,{},axes,eye,{}, {},false,play);
  teddy.attach(lab.bite(),lab.muzzle());
  if(i==60||i==270||i==510||i==765){
   auto a=draw(false),b=draw(true);
   int diff=0;for(int j=0;j<w*w;j++)if(abs(a[3*j]-b[3*j])+abs(a[3*j+1]-b[3*j+1])+abs(a[3*j+2]-b[3*j+2])>12)diff++;
   require(diff>250,"Toy not visible");
   require(teddy.state==(i==60?Teddy::Near:i==765?Teddy::Cuddling:Teddy::Carried),"Unexpected toy pose");
   printf("frame %d state %d changed pixels %d\n",i,teddy.state,diff);
  }
 }
 testFloor(w);
 return 0;
}
