// Render a close and a normal view of the same animated dog offscreen.
// No OpenXR session, camera, tracking, speech or pixel files.
#define main companionMain
#include "dog.cpp"
#undef main

int main(){
 setenv("DISPLAY",":0",1);
 auto d=XOpenDisplay(nullptr);require(d,"display");
 constexpr int w=2160;
 int attrs[]={GLX_RENDER_TYPE,GLX_RGBA_BIT,GLX_DRAWABLE_TYPE,GLX_PBUFFER_BIT,
              GLX_RED_SIZE,8,GLX_GREEN_SIZE,8,GLX_BLUE_SIZE,8,0};
 int n=0;auto cfg=glXChooseFBConfig(d,DefaultScreen(d),attrs,&n);require(n,"no glx config");
 int buf[]={GLX_PBUFFER_WIDTH,16,GLX_PBUFFER_HEIGHT,16,0};
 auto drawable=glXCreatePbuffer(d,cfg[0],buf);
 auto ctx=glXCreateNewContext(d,cfg[0],GLX_RGBA_TYPE,nullptr,True);
 require(ctx&&glXMakeContextCurrent(d,drawable,drawable,ctx),"GLX");
 printf("GL %s %s\n",glGetString(GL_RENDERER),glGetString(GL_VERSION));
 pipeline();lab.init("labrador.k10");
 GLuint fb[2],rgba[2];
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
 require(quality.edge==w&&quality.samples==4,"expected full-size 4x MSAA on Frame");
 printf("samples=%d edge=%d\n",quality.samples,quality.edge);
 teddy.reset();lab.body.reset();cue.action=Posture::Sit;cue.serial=1;cue.mic=3;
 constexpr float dt=1.f/120;
 float t=1;
 for(float dist:{1.25f,.40f,.24f,1.25f}){
  V eye=V{0,.23f,.08f}+V{0,.88f,.47f}*dist;
  V front=Z;M axes{front,Y,front.cross(Y)};
  auto animate=[&](){
   t+=dt;cue.jaw=.55f+.4f*sinf(t*8);
   lab.animate(t,dt,{},axes,eye,{},{},false,{});
  };
  for(int step=0;step<260;step++)animate();
  vector<double> times;
  quality.tiles=0;
  for(int step=0;step<48;step++){
   auto start=now();animate();
   V back=(eye-lab.face).unit(),right=Y.cross(back).unit();
   renderView={right,back.cross(right),back};renderFr={-1,1,-1,1};
   balls.clear();floorShadows(false,0);micIndicator(eye,renderView);prepare();
   addLabBounds();
   for(int i=0;i<2;i++){
    renderEye=eye+right*(i?.032f:-.032f);
    glUniformMatrix3fv(glGetUniformLocation(prog,"rotation"),1,GL_FALSE,&renderView.x.x);
    glUniform3fv(glGetUniformLocation(prog,"eye"),1,&renderEye.x);
    glUniform4fv(glGetUniformLocation(prog,"fr"),1,renderFr.data());
    auto area=coverage(w,w,renderEye,renderView,-1,1,-1,1);
    quality.draw(fb[i],area,w,w,indexCount);
   }
   finishStereo();
   if(step>=8)times.push_back(1000*(now()-start));
   require(glGetError()==GL_NO_ERROR,"GL error");
  }
  require(quality.tiles==96,"expected one pass per eye");
  sort(times.begin(),times.end());
  printf("view %.2f tiles/pair %.1f median %.2f ms p95 %.2f ms\n",dist,quality.tiles/48.,times[20],times[37]);
  for(auto target:fb){
   glBindFramebuffer(GL_FRAMEBUFFER,target);
   vector<unsigned char> img(w*w*4);
   glReadPixels(0,0,w,w,GL_RGBA,GL_UNSIGNED_BYTE,img.data());
   size_t solid=0;
   for(size_t j=3;j<img.size();j+=4)solid+=img[j]==255;
   const size_t minimum=dist<.30f?1000000:dist<.50f?200000:8000;
   require(solid>minimum&&solid<w*w*.80,"missing image or uncleared alpha");
   // The next empty view must clear all pixels of this same swapchain image.
   quality.draw(target,{0,0,0,0},w,w,indexCount);
   glBindFramebuffer(GL_FRAMEBUFFER,target);
   glReadPixels(0,0,w,w,GL_RGBA,GL_UNSIGNED_BYTE,img.data());
   require(glGetError()==GL_NO_ERROR&&all_of(img.begin(),img.end(),[](auto v){return v==0;}),"stale pixels after clear");
  }
 }
 quality.release();glDeleteFramebuffers(2,fb);glDeleteTextures(2,rgba);
 return 0;
}