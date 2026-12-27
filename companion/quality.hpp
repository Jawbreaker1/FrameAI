#pragma once
// The runtime owns the swapchains. Both eyes reuse one multisample target.
// Rounded outward in pixels, so reprojection still gets a full-size transparent view.
struct DrawBounds { int x,y,w,h; };
DrawBounds coverage(int w,int h,V eye,M view,float left,float right,float down,float up){
 float x0=right,x1=left,y0=up,y1=down;
 for(const Ball& b:balls){
  const V v=view.inv(b.p-eye);
  if(b.mesh==Part::Shadow){
   // Tight planar bounds keep a low, wide shadow from inflating the MSAA tile.
   const V a=view.inv(b.x),c=view.inv(b.z);
   float extent=abs(a.z)+abs(c.z);
   if(-v.z+extent<.03f)continue;
   if(-v.z-extent>=.03f){
    for(V p:{v+a+c,v+a-c,v-a+c,v-a-c}){
     x0=min(x0,p.x/-p.z);x1=max(x1,p.x/-p.z);
     y0=min(y0,p.y/-p.z);y1=max(y1,p.y/-p.z);
    }
    continue;
   }
   // The near plane intersects this quad. Use the conservative bound below.
  }
  const float r=(b.mesh==Part::Shadow?sqrtf(b.x.dot(b.x)+b.z.dot(b.z)):
     1.28f*sqrtf(max({b.x.dot(b.x),b.y.dot(b.y),b.z.dot(b.z)})))+
    abs(b.bendX)*b.x.len()+abs(b.bendY)*b.y.len();
  if(-v.z+r<.03f)continue;
  const float a=1.f/max(.03f,-v.z-r),c=1.f/max(.03f,-v.z+r);
  x0=min(x0,(v.x-r)*(v.x<r?a:c)); x1=max(x1,(v.x+r)*(v.x>-r?a:c));
  y0=min(y0,(v.y-r)*(v.y<r?a:c)); y1=max(y1,(v.y+r)*(v.y>-r?a:c));
 }
 auto px=[&](float x){return sat((x-left)/(right-left))*w;};
 auto py=[&](float y){return sat((y-down)/(up-down))*h;};
 int x=max(0,int(px(x0))-3),y=max(0,int(py(y0))-3);
 return {x,y,max(0,min(w,int(px(x1))+4)-x),max(0,min(h,int(py(y1))+4)-y)};
}

struct Quality {
 GLuint fb=0,color=0,depth=0;
 int samples=0,edge=0;
 unsigned tiles=0;
 bool transient=false;
 void release(){
  glDeleteFramebuffers(1,&fb);glDeleteRenderbuffers(1,&color);glDeleteRenderbuffers(1,&depth);
  fb=color=depth=0;
 }
 bool init(int requested){
  GLint major=0,minor=0;
  glGetIntegerv(GL_MAJOR_VERSION,&major);glGetIntegerv(GL_MINOR_VERSION,&minor);
  transient=major>4||(major==4&&minor>=3);
  GLint maxSamples=0,limit=0;
  glGetIntegerv(GL_MAX_SAMPLES,&maxSamples);
  glGetIntegerv(GL_MAX_RENDERBUFFER_SIZE,&limit);
  // One pass per eye even when the dog fills the view. Cap the shared
  // allocation at 2160² and retry with the old small tile on constrained GPUs.
  const int full=min({requested,limit,2160});
  if(full<=0)return false;
  for(int size:{full,full>1280?1280:0})for(int n:{4,2,1}){
   if(size<=0||(n>maxSamples&&n>1))continue;
   edge=size;
   glGenFramebuffers(1,&fb);glBindFramebuffer(GL_FRAMEBUFFER,fb);
   auto attach=[&](GLuint& buffer,GLenum format,GLenum slot){
    glGenRenderbuffers(1,&buffer);glBindRenderbuffer(GL_RENDERBUFFER,buffer);
    if(n==1)glRenderbufferStorage(GL_RENDERBUFFER,format,edge,edge);
    else glRenderbufferStorageMultisample(GL_RENDERBUFFER,n,format,edge,edge);
    glFramebufferRenderbuffer(GL_FRAMEBUFFER,slot,GL_RENDERBUFFER,buffer);
   };
   attach(depth,GL_DEPTH_COMPONENT24,GL_DEPTH_ATTACHMENT);
   attach(color,GL_SRGB8_ALPHA8,GL_COLOR_ATTACHMENT0);
   GLint actual=0;glGetRenderbufferParameteriv(GL_RENDERBUFFER,GL_RENDERBUFFER_SAMPLES,&actual);
   bool ok=glCheckFramebufferStatus(GL_FRAMEBUFFER)==GL_FRAMEBUFFER_COMPLETE;
   while(glGetError()!=GL_NO_ERROR)ok=false;
   glBindFramebuffer(GL_FRAMEBUFFER,0);
   if(ok){samples=max(1,actual);glEnable(GL_MULTISAMPLE);return true;}
   release();
  }
  return false;
 }
 void draw(GLuint dest,DrawBounds area,int w,int h,GLuint count){
  glBindFramebuffer(GL_DRAW_FRAMEBUFFER,dest);
  glDisable(GL_SCISSOR_TEST);glClear(GL_COLOR_BUFFER_BIT);
  for(int y=area.y;y<area.y+area.h;y+=edge)for(int x=area.x;x<area.x+area.w;x+=edge){
   int tw=min(edge,area.x+area.w-x),th=min(edge,area.y+area.h-y);
   glBindFramebuffer(GL_FRAMEBUFFER,fb);
   // No scratch pixels survive between eyes. Let tile GPUs skip loading
   // the previous contents and storing depth. Keep the XR target intact.
   constexpr GLenum scratch[]={GL_COLOR_ATTACHMENT0,GL_DEPTH_ATTACHMENT};
   if(transient)glInvalidateFramebuffer(GL_FRAMEBUFFER,2,scratch);
   glViewport(-x,-y,w,h);glEnable(GL_SCISSOR_TEST);glScissor(0,0,tw,th);
   glClear(GL_COLOR_BUFFER_BIT|GL_DEPTH_BUFFER_BIT);
   drawParts();
   if(transient)glInvalidateFramebuffer(GL_FRAMEBUFFER,1,scratch+1);
   glDisable(GL_SCISSOR_TEST);
   glBindFramebuffer(GL_DRAW_FRAMEBUFFER,dest);
   glBlitFramebuffer(0,0,tw,th,x,y,x+tw,y+th,GL_COLOR_BUFFER_BIT,GL_NEAREST);
   if(transient)glInvalidateFramebuffer(GL_READ_FRAMEBUFFER,1,scratch);
   tiles++;
  }
 }
} quality;

struct Refresh {
 bool supported=false;
 float initial=0,current=0,requested=0;
 PFN_xrGetDisplayRefreshRateFB read=nullptr;
 PFN_xrRequestDisplayRefreshRateFB request=nullptr;
 void enable(XrSession s){
  if(!supported)return;
  read=proc<PFN_xrGetDisplayRefreshRateFB>("xrGetDisplayRefreshRateFB");
  request=proc<PFN_xrRequestDisplayRefreshRateFB>("xrRequestDisplayRefreshRateFB");
  auto rates=proc<PFN_xrEnumerateDisplayRefreshRatesFB>("xrEnumerateDisplayRefreshRatesFB");
  uint32_t n=0;
  if(XR_FAILED(read(s,&initial))||XR_FAILED(rates(s,0,&n,nullptr))||!n||n>128)return;
  vector<float> hz(n);
  if(XR_FAILED(rates(s,n,&n,hz.data())))return;
  current=initial;
  printf("display initial=%.2f supported=",initial);
  for(float f:hz)printf("%.2f ",f);
  for(float f:hz)if(f<=120.1f&&f>requested)requested=f;
  if(requested<initial&&abs(requested-120)>0.1f)requested=0;
  if(requested>0&&abs(initial-requested)>.1f){
   XrResult result=request(s,requested);
   printf("request=%.2f result=%d",requested,result);
   if(XR_FAILED(result))requested=0;
  }
  puts("");
 }
 void sample(XrSession s){float f=0;if(read&&XR_SUCCEEDED(read(s,&f))) current=f;}
 void reset(XrSession s){
  if(request&&initial>0&&requested>0&&abs(initial-requested)>.1f){
   sample(s);
   if(abs(current-requested)<.1f)request(s,initial);
  }
  requested=0;
 }
} refresh;

struct Timing {
 vector<double> gaps;
 double last=0;
 int late=0;
 void tick(double t,double period){
  if(last>0&&t>last){
   double ms=1000*(t-last);
   gaps.push_back(ms);
   if(period>0&&ms>period*1.5)late++;
  }
  last=t;
 }
 double p95(){
  if(gaps.empty())return 0;
  sort(gaps.begin(),gaps.end());
  return gaps[size_t(ceil(.95*gaps.size()))-1];
 }
 void clear(){late=0;gaps.clear();}
};
