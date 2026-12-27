// Linux EGL preview, RGB24 bottom-to-top on stdout. No headset or sensor input.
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
#include "offscreen.hpp"
#include <unistd.h>
// Synthetic calibration scene. The animation uses the production Labrador rig,
// IK and timing. A fixed side camera shows the planted and swinging paws.
void solid(V p,V r,V color){
 V x=X*r.x,y=Y*r.y,z=Z*r.z;
 auto quad=[&](V normal,V a,V b,float light){
  auto u=color*light;
  glColor3f(u.x,u.y,u.z);
  for(auto q:{p+normal-a-b,p+normal+a-b,p+normal+a+b,p+normal-a+b})glVertex3f(q.x,q.y,q.z);
 };
 glBegin(GL_QUADS);
 quad(x,y,z,.68);quad(x*(-1),z,y,.75);quad(y,z,x,1.18);quad(y*(-1),x,z,.44);
 quad(z,x,y,1);quad(z*(-1),y,x,.48);glEnd();
}
void shadow(V p,float a,float b,float opacity){
 glEnable(GL_BLEND);glBlendFunc(GL_SRC_ALPHA,GL_ONE_MINUS_SRC_ALPHA);
 glBegin(GL_TRIANGLE_FAN);glColor4f(.006,.01,.018,opacity);glVertex3f(p.x,.002f,p.z);
 glColor4f(.006,.01,.018,0);
 for(int k=0;k<=64;k++){float t=k*.09817477f;glVertex3f(p.x+cosf(t)*a,.002f,p.z+sinf(t)*b);}
 glEnd();glDisable(GL_BLEND);
}
int main(int argc,char** argv){
 require(argc==2,"turn-preview labrador.k10");
 FILE* raw=fdopen(dup(1),"wb");dup2(2,1);
 constexpr int w=1280,h=800;
 offscreenGL(w,h);
 glViewport(0,0,w,h);glEnable(GL_DEPTH_TEST);
 lab.init(argv[1]);
 V eye{1.04f,.73f,1.50f};
 V z=(eye-V{.035f,.255f,-.04f}).unit(),x=Y.cross(z).unit(),y=z.cross(x);
 const float matrix[]={x.x,y.x,z.x,0,x.y,y.y,z.y,0,x.z,y.z,z.z,0,-x.dot(eye),-y.dot(eye),-z.dot(eye),1};
 glMatrixMode(GL_PROJECTION);glLoadIdentity();glFrustum(-.0165,.0165,-.0103125,.0103125,.03,30);
 glMatrixMode(GL_MODELVIEW);glLoadMatrixf(matrix);
 const V box{-.28f,.102f,.48f},tv{.39f,.39f,-.70f};
 const M axes={Z,Y,Z.cross(Y)};
 vector<unsigned char> rgb(w*h*3);
 constexpr float dt=1.f/120;
 for(int k=-120;k<1680;k++){
  float t=k*dt;
  if(k==90){sceneFocus.point=box;sceneFocus.mode=1;}
  if(k==300){sceneFocus.point=tv;sceneFocus.mode=4;}
  if(k==965)sceneFocus.clear();
  lab.animate(t+2,dt,{},axes,{0,.83f,1.36f},M{},{},false);
  if(k<0||k%4)continue;
  glClearColor(.06,.093,.13,1);glClear(GL_COLOR_BUFFER_BIT|GL_DEPTH_BUFFER_BIT);
  glUseProgram(0);glBindVertexArray(0);
  solid({0,-.015,0},{15,.015,15},{.112,.162,.178});
  for(int j=-16;j<=16;j++){
   solid({0,0,j*.22f},{4,.0002f,.0009f},{.081,.115,.13});
   solid({j*.22f,0,0},{.0009f,.0002f,4},{.081,.115,.13});
  }
  shadow({.035f,0,-.04f},.385,.37,.57);
  for(int i:{6,10,37,43})shadow(lab.origin+lab.basis*(lab.world[i].t*lab.scale),.073,.067,.65);
  shadow(box,.27,.25,.6);shadow(tv,.55,.24,.63);
  solid(box,{.134f,.101f,.116f},{.62,.31,.112});
  solid(box+Y*.102f,{.025,.001,.1165},{.76,.50,.23});
  solid(box+Z*.117f+Y*.069f,{.025,.032,.001},{.76,.50,.23});
  solid(box+X*.135f,{.001,.032,.052},{.82,.74,.57});
  for(int j=0;j<7;j++)solid(box+X*.137f+Z*((j-3)*.008f),{.001,.015,.0016},{.096,.047,.021});
  solid({tv.x,.058f,tv.z},{.425f,.053f,.135f},{.22,.107,.058});
  solid({tv.x,.118f,tv.z},{.44f,.010f,.15f},{.40,.207,.11});
  solid({tv.x,.157f,tv.z},{.034f,.038f,.032f},{.014,.016,.018});
  solid(tv,{.38,.214,.022},{.013,.018,.024});
  const float on=ease((t-2.37f)/.21f);
  solid(tv+Z*.023f,{.365f,.197f,.001f},V{.013,.018,.024}+V{.075,.45,.69}*on);
  if(on>0){
   for(int i=0;i<120;i++){
    float u=i/120.f;
    float q=.065f+.033f*sinf(9*u+t*.36f)+.008f*sinf(18*u+t*.45f);
    solid(tv+V{-.362f+u*.730f,-.196f+q,.026f},{.0032f,q,.001f},V{.032,.22,.21}*on);
   }
   glBegin(GL_TRIANGLE_FAN);glColor3f(1*on,.77f*on,.25f*on);
   float sx=tv.x-.12f+.06f*sinf(t);
   for(int i=0;i<=64;i++)glVertex3f(sx+.061f*cosf(.09817477f*i),tv.y+.08f+.061f*sinf(.09817477f*i),tv.z+.029f);
   glEnd();
  }
  lab.draw(eye,{x,y,z},{-.55,.55,-.34375,.34375});
  glReadPixels(0,0,w,h,GL_RGB,GL_UNSIGNED_BYTE,rgb.data());
  require(glGetError()==GL_NO_ERROR,"GL error");
  fwrite(rgb.data(),1,rgb.size(),raw);
 }
 fclose(raw);
}
