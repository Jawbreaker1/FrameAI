// Linux GLX pbuffer regression test. No SteamVR, audio, gaze or headset required.
#define GL_GLEXT_PROTOTYPES
#include <GL/glx.h>
#include <X11/Xlib.h>
#include <array>
#include <vector>
#include <cmath>
#include <algorithm>
#include <stdexcept>
#include <cstring>
#include <cstdio>
using namespace std;
void require(bool ok,const char* msg){if(!ok)throw runtime_error(msg);}
#include "../companion/space.hpp"
struct {float jaw=0,listen=0,round=0,tip=0,mood=0,strength=1;int expression=0,action=0,serial=0;} cue;
struct {float lean=0,pupil=0,contact=0;void look(V,V,M,float){}} attention;
GLuint prog=0,vao=0;
#include "../companion/lab.hpp"

int main(int argc,char** argv){
 require(argc==3,"lab-stereo path-to-packed-data out-prefix");
 auto d=XOpenDisplay(nullptr);require(d,"display");
 constexpr int w=480;
 int attrs[]={GLX_RENDER_TYPE,GLX_RGBA_BIT,GLX_DRAWABLE_TYPE,GLX_PBUFFER_BIT|GLX_WINDOW_BIT,GLX_DOUBLEBUFFER,True,GLX_RED_SIZE,8,GLX_GREEN_SIZE,8,GLX_BLUE_SIZE,8,None};
 int n=0; auto cfg=glXChooseFBConfig(d,DefaultScreen(d),attrs,&n);require(n,"no glx config");
 int buf[]={GLX_PBUFFER_WIDTH,16,GLX_PBUFFER_HEIGHT,16,None};
 auto drawable=glXCreatePbuffer(d,cfg[0],buf);auto ctx=glXCreateNewContext(d,cfg[0],GLX_RGBA_TYPE,nullptr,True);
 require(ctx&&glXMakeContextCurrent(d,drawable,drawable,ctx),"GLX");
 fprintf(stderr,"GPU %s\n",glGetString(GL_RENDERER));
 glViewport(0,0,w,w);glEnable(GL_DEPTH_TEST);glEnable(GL_MULTISAMPLE);glEnable(GL_FRAMEBUFFER_SRGB);
 lab.init(argv[1]);
 GLuint fbs[2],rb[3];glGenFramebuffers(2,fbs);glGenRenderbuffers(3,rb);
 for(int i=0;i<3;i++){
  glBindFramebuffer(GL_FRAMEBUFFER,fbs[i==2]);
  glBindRenderbuffer(GL_RENDERBUFFER,rb[i]);
  if(i<2)glRenderbufferStorageMultisample(GL_RENDERBUFFER,4,i==0?GL_SRGB8_ALPHA8:GL_DEPTH_COMPONENT24,w,w);
  else glRenderbufferStorage(GL_RENDERBUFFER,GL_SRGB8_ALPHA8,w,w);
  glFramebufferRenderbuffer(GL_FRAMEBUFFER,i==1?GL_DEPTH_ATTACHMENT:GL_COLOR_ATTACHMENT0,GL_RENDERBUFFER,rb[i]);
  require(glCheckFramebufferStatus(GL_FRAMEBUFFER)==GL_FRAMEBUFFER_COMPLETE,"incomplete");
 }
 for(int p=0;p<8;p++){
  V eye{0,1.21,.86},toward=ry(.38f)*Z;M axes={toward,Y,toward.cross(Y)};
  cue.expression=p<4?1:(p<6?2:4);cue.jaw=p<4?0:.45f;
  for(int j=0;j<180;j++)lab.animate((j+120)/120.f,1.f/120,{},axes,eye,{},{},false);
  V center=lab.origin+lab.basis*(lab.skull.point({0,-.074,.243})*lab.scale);
  V front=lab.basis*lab.skull.r.z,side=lab.basis*lab.skull.r.x,up=lab.basis*lab.skull.r.y;
  V dir=(front+side*array{-.08f,.08f,-.89f,.89f,0.f,.85f,-.32f,.11f}[p]+up*(p==7?.54f:.09f)).unit();
  eye=center+dir*.32f;
  V right=up.cross(dir).unit();
  float zoom=.163f;
  glBindFramebuffer(GL_FRAMEBUFFER,fbs[0]);
  glClearColor(.018,.035,.038,1);glClear(GL_COLOR_BUFFER_BIT|GL_DEPTH_BUFFER_BIT);
  lab.draw(eye,{right,dir.cross(right),dir},{-zoom,zoom,-zoom,zoom});
  glBindFramebuffer(GL_DRAW_FRAMEBUFFER,fbs[1]);
  glBlitFramebuffer(0,0,w,w,0,0,w,w,GL_COLOR_BUFFER_BIT,GL_NEAREST);
  glBindFramebuffer(GL_FRAMEBUFFER,fbs[1]);
  vector<unsigned char> rgb(w*w*3);
  glReadPixels(0,0,w,w,GL_RGB,GL_UNSIGNED_BYTE,rgb.data());
  require(glGetError()==GL_NO_ERROR,"GL error");
  char path[2048];snprintf(path,sizeof path,"%s%d.ppm",argv[2],p);
  FILE* out=fopen(path,"wb");require(out,"output");
  fprintf(out,"P6\n%d %d\n255\n",w,w);
  for(int y=w-1;y>=0;--y)fwrite(rgb.data()+y*w*3,w*3,1,out);
  fclose(out);
 }
}
