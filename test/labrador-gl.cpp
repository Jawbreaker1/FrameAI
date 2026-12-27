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
#ifdef FRAMEAI_HEADLESS
#include "offscreen.hpp"
#endif
int main(int argc,char** argv){
 require(argc==3,"lab-gl path-to-packed-data out-prefix");
 constexpr int w=600;
#ifdef FRAMEAI_HEADLESS
 offscreenGL(w,w);
#else
 auto d=XOpenDisplay(nullptr);require(d,"display");
 int attrs[]={GLX_RENDER_TYPE,GLX_RGBA_BIT,GLX_DRAWABLE_TYPE,GLX_PBUFFER_BIT,GLX_RED_SIZE,8,GLX_GREEN_SIZE,8,GLX_BLUE_SIZE,8,GLX_DEPTH_SIZE,24,None};
 int n=0; auto cfg=glXChooseFBConfig(d,DefaultScreen(d),attrs,&n);require(n,"no glx config");
 int buf[]={GLX_PBUFFER_WIDTH,w,GLX_PBUFFER_HEIGHT,w,None};
 auto drawable=glXCreatePbuffer(d,cfg[0],buf);auto ctx=glXCreateNewContext(d,cfg[0],GLX_RGBA_TYPE,nullptr,True);
 require(ctx&&glXMakeContextCurrent(d,drawable,drawable,ctx),"GLX");
 #endif
 printf("GL %s\n",glGetString(GL_RENDERER));
 glViewport(0,0,w,w);glEnable(GL_DEPTH_TEST);
 lab.init(argv[1]);
 for(int p=0;p<13;p++){
  V eye{0,p==5?1.69f:1.21f,.86f};V toward=ry(.38f)*Z;M axes={toward,Y,toward.cross(Y)};
  cue.expression=p%4+1;cue.jaw=p==6?.6f:0;
  int count=240;
  if(p>=7){
   if(p==9)for(int j=0;j<190;j++)lab.animate(1.f,1.f/120,{},axes,eye,{},{},false);
   cue.serial=p;cue.action=array{1,2,2,3,4,5}[p-7];
   // Include both footstep turns around the return walk, with a bounded deadline.
   count=array{245,142,570,165,161,475}[p-7];
  }
  for(int j=0;j<count;j++){
   lab.animate((p*240+j)/120.f,1.f/120,{},axes,eye,{}, {},false);
   require(lab.body.travel>=0&&lab.body.travel<=.391f,"unbounded motion");
   for(auto m:lab.world)require(isfinite(m.t.len())&&abs(m.r.y.len()-1)<.01,"invalid rig");
   for(int i=11;i<19;i++)require(lab.world[i].t.y>.03,"tail under floor");
  }
  if(p<7)require(abs(atan2f(lab.aim.y,lab.aim.z))<=.45f&&abs(atan2f(lab.aim.x,lab.aim.z))<=.45f,"eyes out of range");
  if(p>=7){
   printf("clip %d actual %d facing %.3f step %.3f travel %.3f\n",p,lab.body.actual(),lab.body.facing,lab.body.pivot.phase(),lab.body.travel);
   require(lab.body.actual()==array{1,2,1,3,4,5}[p-7],"incorrect body acknowledgement");
   if(p==12){
    lab.body.reset();lab.body.update(1.f/120);
    require(lab.body.actual()==5,"recenter lost lying pose");
    V ear=lab.origin+lab.basis*(lab.world[25].t*lab.scale);
    require(lab.nearHead(ear)&&!lab.nearHead(ear+Y),"ear contact volume");
    for(int k=0;k<40;k++)lab.animate(1.f,1.f/120,{},axes,eye,{},{ear},false);
    require(lab.pet>.8f&&lab.blink>.7f,"missing pet reaction");
   }
  }
  if(p==7)require(lab.world[2].t.y>.78,"did not stand up");
  if(p==8)require(lab.body.travel>.1&&lab.body.travel<.33,"no walking");
  if(p==9)require(lab.body.travel<.01,"did not return");
  if(p==10)require(lab.world[24].t.y<.65,"no sniff");
  if(p==12)require(lab.world[24].t.y<.88,"no lie down");
  printf("aim %d pitch %.3f yaw %.3f\n",p,atan2f(lab.aim.y,lab.aim.z),atan2f(lab.aim.x,lab.aim.z));
  float zoom=p<4?.13f:p==5?.24f:.35f;
  if(p>=7){eye={-.48f,.74f,1.1f};zoom=.48f;}
  if(p==4)eye={-.83f,.64f,.35f};
  V forward=(eye-(p<4?lab.face:lab.origin+V{0,.26f,-.04f})).unit(), side=Y.cross(forward).unit();
  glClearColor(.018,.035,.038,1);glClear(GL_COLOR_BUFFER_BIT|GL_DEPTH_BUFFER_BIT);
  lab.draw(eye,{side,forward.cross(side),forward},{-zoom,zoom,-zoom,zoom});
  vector<unsigned char> rgb(w*w*3);
  glReadPixels(0,0,w,w,GL_RGB,GL_UNSIGNED_BYTE,rgb.data());
  require(glGetError()==GL_NO_ERROR,"GL error");
  char path[2048];snprintf(path,sizeof path,"%s%d.ppm",argv[2],p);FILE* file=fopen(path,"wb");require(file,"output");
  fprintf(file,"P6\n%d %d\n255\n",w,w);
  int covered=0;
  for(int y=w-1;y>=0;--y)for(int x=0;x<w;x++){
   auto pix=&rgb[(y*w+x)*3];
   if(pix[0]>25)covered++;
   for(int k=0;k<3;k++)fputc(int(255*pow(pix[k]/255.,1./2.2)+.5),file);
  }
  fclose(file);require(covered>w*w*.006,"no visible Labrador");
 }
 // The user stands beside the avatar and looks away. The route must
 // approach their floor position, independently of the view matrix.
 for(float side:{-1.f,1.f}){
  cue.action=6;cue.serial++;
  V anchor{0,0,-1.23f},user{side*.65f,1.65f,.15f};
  M axes={Z,Y,Z.cross(Y)};
  float last=10;
  bool walked=false;
  for(int j=0;j<1100;j++){
   lab.animate(2+j/120.f,1.f/120,anchor,axes,user,ry(side*1.53f),{},false);
   V d=user-lab.origin;d.y=0;
   require(d.len()<=last+.00002f&&d.len()>.535f,"approach left route");
   last=d.len();walked|=lab.body.actual()==8;
  }
  require(walked&&lab.body.actual()==9&&abs(last-.54f)<.01f,"did not arrive");
  require(lab.basis.z.dot((user-lab.origin).unit())>0,"facing away");
  lab.body.reset();
 }
}
