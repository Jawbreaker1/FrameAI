#pragma once
// Only the dog, gravity and the controller can move this toy. No camera pose.
struct Teddy {
 enum {Hidden,Near,Carried,Held,Teased,Cuddling,Far};
 static constexpr float size=.78f,floorY=.075f*size,reach=.377f;
 V point{},vel{},front=Z,grip{},pickup{};
 M frame{};
 int state=Hidden,owner=-1;
 float age=0,held=0,carried=0,settled=0,cooldown=0;
 bool requested=false,blocked[2]{};
 bool mine()const{return state==Carried||state==Cuddling;}
 bool taken()const{return state==Held||state==Teased;}
 bool onFloor()const{return state==Near||state==Far;}
 void reset(){*this=Teddy{};}
 void upright(V v){
  v.y=0;
  if(v.len()>.01f)front=v.unit();
  frame={Y.cross(front),Y,front};
 }
 void drop(){
  state=Far;owner=-1;age=held=carried=settled=0;vel={};
  upright(front);point.y=max(point.y,floorY);
 }
 void take(){pickup=point;state=Carried;owner=-1;carried=0;vel={};}
 // Bind AFTER this frame's jaw motion. The fabric loop is the only part in
 // the bite. Tip the plush out along the floor when the muzzle is lowered.
 void attach(V mouth,V forward){
  if(!mine())return;
  grip=mouth;
  upright(forward);
  const float length=.114f,standOff=.037f;
  float c=clamp((mouth.y-.004f)/(length+floorY),0.f,1.1f);
  if(c>.9f)c=1.f-2.5f*(1.1f-c)*(1.1f-c);
  float s=sqrtf(max(0.f,1-c*c));
  V hanging=grip+front*(length*s+standOff*c)+Y*(standOff*s-length*c);
  // Tug the toy towards the bite before it takes its full weight.
  float pull=ease(carried/.145f);
  point=pickup+(hanging-pickup)*pull;
  float angle=atan2f(s,c)*pull;
  frame=frame*rx(-angle);
 }
 void step(float dt,bool request,V base,V forward,V mouth,bool sniff,bool release=false,const bool* petting=nullptr){
  V spot=base+forward*reach;spot.y=floorY;
  // A new fetch may override the automatic re-grab delay, but never a hand.
  // Existing toys keep their floor position. Only a missing toy can spawn.
  if(request&&!requested&&onFloor()){cooldown=0;age=0;}
  if(request&&!requested&&state==Hidden){
   point=spot;state=Near;age=settled=cooldown=0;vel={};upright(forward);
  }
  requested=request;
  age+=dt;cooldown=max(0.f,cooldown-dt);
  for(int h=0;h<2;h++){
   auto& p=attention.pad[h];
   bool pressed=p.valid&&p.down;
   bool edge=pressed&&p.pressed;blocked[h]=false;
   if(owner==h){
    if(!pressed){
     // Only a deliberate release close to the jaws counts as handing it over.
     if(p.valid&&held>.18f&&(point-mouth).len()<.135f&&(point-base).dot(forward)>.08f)take();
     else drop();
     continue;
    }
    blocked[h]=true;
    V target=p.start+p.dir*.19f;
    target.y=max(floorY,target.y);
    point=point+(target-point)*(1-expf(-dt*24));
    held+=dt;
    state=held>1.55f&&(point-mouth).len()>.20f?Teased:Held;
   }else if(p.valid&&owner<0&&state!=Hidden){
    float d=(point-p.start).dot(p.dir);
    float radius=mine()?.091f:.081f;
    bool nearby=p.palmValid&&(point-p.palm).len()<radius+.03f;
    // An incidental ray through the dog must not steal a scratch. A hand
    // touching the toy may still pick it up deliberately with a fresh press.
    if(!nearby&&((petting&&petting[h])||d<0||d>2.25f||(p.start+p.dir*d-point).len()>radius))continue;
    if(!petting||!petting[h])orb(point-p.dir*.071f,{.009f,.009f,.009f},{.16f,1,.76f});
    if(edge){blocked[h]=true;owner=h;held=0;state=Held;vel={};upright(front);}
   }
  }
  if(state==Hidden)return;
  if(onFloor()){
   vel.y-=9.81f*dt;point=point+vel*dt;
   if(point.y<=floorY){point.y=floorY;vel={};settled+=dt;}
   state=settled>.10f&&(point-spot).len()<.125f?Near:Far;
   V hook=point+Y*.053f-forward*.042f;
   if(state==Near&&sniff&&cooldown<=0&&(hook-mouth).len()<.096f)take();
   else if(age>48&&!request){state=Hidden;return;}
  }
  if(mine()){
   carried+=dt;
   state=carried>3.2f?Cuddling:Carried;
   if(release||carried>11.f){drop();cooldown=2.5f;}
  }
 }
 void draw()const{
  if(state==Hidden)return;
  auto piece=[&](V at,V r,V rgb,float tilt=0,float style=13){
   orb(point+frame*(at*size),r*size,rgb,frame*rz(tilt),style);
  };
  V fur{.73f,.45f,.24f},cream{.98f,.80f,.58f},bean{.16f,.08f,.055f},scarf{.03f,.59f,.61f};
  // Two sewn ends join at the back of the crown.
  V knot=mine()?grip:point+frame*V{0,.081f,-.019f};
  for(float k:{-1.f,1.f}){
   V seam=point+frame*V{.017f*k,.061f,-.008f};
   V span=knot-seam;
   if(span.len()<.0001f)continue;
   V u=span.unit(),v=u.cross(abs(u.dot(frame.z))>.98f?frame.x:frame.z).unit();
   orb(seam+span*.5f,{span.len()*.55f,.005f,.0035f},scarf,{u,v,u.cross(v)},13);
  }
  piece({0,-.013f,0},{.041f,.047f,.033f},fur);
  piece({0,-.017f,.017f},{.030f,.033f,.020f},cream);
  for(float k:{-1.f,1.f}){
   piece({k*.037f,.071f,-.004f},{.019f,.019f,.011f},fur);
   piece({k*.037f,.071f,.004f},{.0125f,.0125f,.006f},cream);
   piece({k*.044f,-.01f,.004f},{.015f,.033f,.016f},fur,k*.61f);
   piece({k*.027f,-.053f,.013f},{.021f,.022f,.027f},fur);
   piece({k*.027f,-.053f,.034f},{.015f,.016f,.008f},cream);
  }
  piece({0,.017f,0},{.043f,.012f,.036f},scarf);
  piece({.019f,.002f,.033f},{.01f,.021f,.006f},scarf,.4f);
  piece({0,.048f,0},{.049f,.041f,.041f},fur);
  for(float k:{-1.f,1.f}){
   piece({k*.021f,.053f,.037f},{.0055f,.006f,.005f},bean,0,0);
   piece({k*.021f-.001f,.055f,.0415f},{.0015f,.0015f,.001f},{1,1,1},0,0);
  }
  piece({0,.039f,.034f},{.023f,.015f,.013f},cream);
  piece({0,.044f,.047f},{.008f,.005f,.003f},bean);
  for(float k:{-1.f,1.f})piece({k*.004f,.035f,.047f},{.005f,.001f,.001f},bean,k*.42f);
 }
} teddy;
