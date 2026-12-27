// The production rig with simulated interactions. No OpenXR or user data.
#define main companionMain
#include "dog.cpp"
#undef main
constexpr int w=384;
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
void capture(FILE* sheet,V camera,V focus,float field){
 V back=(camera-focus).unit(),right=Y.cross(back).unit();
 renderEye=camera;renderView={right,back.cross(right),back};renderFr={-field,field,-field,field};
 glUseProgram(prog);glBindVertexArray(vao);
 balls.clear();floorShadows(false,0);prepare();addLabBounds();
 glUniformMatrix3fv(glGetUniformLocation(prog,"rotation"),1,GL_FALSE,&renderView.x.x);
 glUniform3fv(glGetUniformLocation(prog,"eye"),1,&renderEye.x);
 glUniform4fv(glGetUniformLocation(prog,"fr"),1,renderFr.data());
 quality.draw(fb[0],{0,0,w,w},w,w,indexCount);
 finishStereo();glBindFramebuffer(GL_FRAMEBUFFER,fb[0]);
 vector<unsigned char> img(w*w*4);
 glReadPixels(0,0,w,w,GL_RGBA,GL_UNSIGNED_BYTE,img.data());
 require(glGetError()==GL_NO_ERROR,"render");
 int count=0;
 for(int y=w-1;y>=0;y--)for(int x=0;x<w;x++){
  auto p=&img[(y*w+x)*4];
  count+=p[3]==255;
  if(sheet)for(int c=0;c<3;c++)fputc(min(255,p[c]+(255-p[3])*(155+c*11)/255),sheet);
 }
 require(count>1300,"missing dog");
 glBindFramebuffer(GL_FRAMEBUFFER,0);
}
float skinFloor(bool log=false){
 static vector<float> skin;
 if(skin.empty()){
  auto f=fopen("labrador.k10","rb");
  fseek(f,8+sizeof(lab.bones)+sizeof(lab.localEye),SEEK_SET);
  unsigned count=0;require(fread(&count,4,1,f)==1,"mesh");fseek(f,4,SEEK_CUR);
  skin.resize(46*count);require(fread(skin.data(),4,skin.size(),f)==skin.size(),"skin");fclose(f);
 }
 array<Rigid,47> palette;
 for(int i=0;i<47;i++)palette[i]=lab.world[i]*lab.bones[i].bind;
 float low=10,mins[6]={10,10,10,10,10,10};
 for(size_t i=0;i<skin.size();i+=46){
  const float* p=&skin[i];V v{};
  int bone=int(p[11+(max_element(p+15,p+19)-(p+15))]);
  int group=bone>=33?3:bone>=22?4:bone>=19?2:bone>=11?5:bone>=3?1:0;
  for(int j=0;j<4;j++)if(p[15+j]>0)v=v+palette[int(p[11+j])].point({p[0],p[1],p[2]})*p[15+j];
  float h=lab.origin.y+v.y*lab.scale;
  low=min(low,h);mins[group]=min(mins[group],h);
 }
 if(log)printf("skin hip leg back front head tail mm %.1f %.1f %.1f %.1f %.1f %.1f\n",1000*mins[0],1000*mins[1],1000*mins[2],1000*mins[3],1000*mins[4],1000*mins[5]);
 return low;
}
int main(int argc,char** argv){
 setbuf(stdout,nullptr);load();
 FILE* sheet=argc==2?fopen(argv[1],"wbx"):nullptr;
 float t=0,dt=1.f/120;
 V eye{.04f,1.3f,.65f};M axes{Z,Y,Z.cross(Y)};
 auto step=[&](int area=0,vector<V> hands=vector<V>{},bool carried=false){
  t+=dt;
  lab.animate(t,dt,{},axes,eye,{},hands,false,{{},false,false,carried},nullptr,area);
 };
 auto cmd=[&](int action){cue.action=action;cue.serial++;};
 auto joint=[&](int i){return lab.origin+lab.basis*(lab.world[i].t*lab.scale);};
 auto shots=[&](bool ear){
  V f=ear?V{0,.23f,-.1f}:V{0,.145f,-.08f};
  capture(sheet,{-1.12f,.46f,.30f},f,.397f);
  capture(sheet,{.1f,.57f,1.0f},f,.355f);
  capture(sheet,{-.59f,1.13f,-.24f},f,.456f);
 };
 cmd(0);for(int i=0;i<120;i++)step();
 for(int action:{8,7}){
  cmd(action);
  int samples=0;float low=10,high=0,peak=0,bottom=1;V prev=joint(6);
  for(int n=0;n<800;n++){
   step();
   for(int j=1;j<47;j++){
    float expected=(lab.world[j].t-lab.world[lab.bones[j].parent].t).len();
    require(isfinite(expected)&&abs(lab.world[j].r.x.cross(lab.world[j].r.y).dot(lab.world[j].r.z)-1)<.01f,"rig");
   }
   V p=joint(action==8?10:6);
   if(n)peak=max(peak,(p-prev).len());
   prev=p;
   if(n%7==0){auto y=skinFloor();if(y<bottom&&y<-.002f)printf("floor at %.2f = %.1fmm\n",lab.care.blend,y*1000);bottom=min(bottom,y);}
   if(action==7&&lab.care.blend>.51f&&lab.care.blend<.52f&&lab.care.elapsed==0&&sheet&&ftell(sheet)==3*w*w*3)shots(false);
   if(lab.actual()==(action==8?11:10)){
    if(action==8){
     float gap=(joint(10)-joint(28)).len();
     low=min(low,gap);high=max(high,gap);
    }
    if(samples==24){skinFloor(true);shots(action==8);}
    if(++samples>=180)break;
   }
  }
  if(action==8)printf("Ear gap %.1f..%.1f mm\n",1000*low,1000*high);
  printf("action=%d samples=%d peakStep=%.1f mm supports=%zu\n",action,samples,1000*peak,lab.care.skin.size());
  printf("min skin=%.1f mm\n",bottom*1000);
  require(samples>=180&&peak<.036f,"action timeout or paw jump");
  require(bottom>-.004f,"floor penetration");
  if(action==8)require(low<.034f&&high-low>.012f,"scratch must approach and withdraw");
 }
 if(sheet)fclose(sheet);
 // Touch and ray checks use the same landmarks as the renderer.
 auto checkZones=[&](bool lying){
  int point[6]{},ray[6]{},ears=0;
  Interaction::Pointer pointer;pointer.valid=true;pointer.trigger(true,0);
  lab.care.targets(lab.world,lab.face,lab.face,lab.origin,lab.basis,lab.scale,[&](int z,V p,float){
   Comfort::Surface surface;
   if(lab.care.hit(lab,p,{},nullptr,&surface)==z){
    point[z]++;
    if(surface.ear)++ears;
    pointer.palm=p;pointer.palmValid=true;
    pointer.start={0,1.8f,1.7f};pointer.dir=X;
    auto h=PetHaptics::contact(pointer,lab);
    require(h.zone==z&&h.pressure>0&&h.ear==surface.ear&&h.palm,"buttonless grip even when pointing away");
    pointer.valid=false;
    require(PetHaptics::contact(pointer,lab).zone==z,"grip without aim");
    pointer.valid=true;pointer.palmValid=false;
    pointer.start=p-X*.055f;
    require(PetHaptics::contact(pointer,lab).zone==z,"aim fallback");
   }
   for(V dir:{X,X*(-1),Y*(-1),Z,Z*(-1)}){
    float dist=0;
    if(lab.care.hit(lab,p-dir,dir,&dist,&surface)==z&&dist<1&&dist>.75f){
     ++ray[z];
     pointer.palmValid=false;pointer.start=p-dir;pointer.dir=dir;
     pointer.trigger(true,1);
     require(!PetHaptics::contact(pointer,lab).zone,"no petting through the air");
     pointer.trigger(true,0);
    }
   }
  });
  for(int j=1;j<=5;j++){
   if(j==5&&!lying){require(!point[j]&&!ray[j],"no belly while sitting");continue;}
   require(point[j]&&ray[j],"missing landmark");
  }
  require(ears>=2,"missing ear material");
  require(!lab.care.hit(lab,{0,1.8f,1.7f}),"distant hand");
 };
 checkZones(true);
 V tummy=joint(46);
 for(int i=0;i<16;i++)step(0,{tummy});
 require(lab.care.zone==Comfort::Belly,"direct belly contact");
 for(int i=0;i<1350;i++)step(Comfort::Belly);
 require(lab.actual()==10&&lab.care.zone==5,"stay for belly rub");
 cmd(1);for(int i=0;i<620;i++)step();
 require(lab.actual()==1&&lab.care.zone==0,"interrupt and stand");
 checkZones(false);
 for(int area=1;area<=4;area++){
  for(int i=0;i<60;i++)step(area);
  require(lab.care.zone==area&&lab.care.pressure[area]>.98f,"zone pressure");
  for(int i=0;i<120;i++)step();
  require(lab.care.zone==0&&lab.care.pressure[area]<.04f,"release");
 }
 cmd(8);
 for(int i=0;i<480&&lab.actual()!=11;i++)step();
 require(lab.actual()==11,"other ear");
 float reach=1;
 for(int i=0;i<160;i++){step();reach=min(reach,(joint(6)-joint(26)).len());}
 printf("other ear %.1f mm\n",reach*1000);
 require(reach<.034f,"other ear out of reach");
 for(int i=0;i<180;i++)step();
 require(lab.actual()==0,"sit after scratching");
 cmd(7);
 for(int i=0;i<1800;i++)step();
 require(lab.actual()==5,"settle on chest");
 cmd(8);for(int i=0;i<540;i++)step(0,{},true);
 require(lab.actual()!=11,"no scratch carrying toy");
 puts("Touch, aim, release, roll hold, stand, alternating ears and toy guard OK");

 quality.release();
}
