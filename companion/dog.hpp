#pragma once
#include "anatomy.hpp"
struct Dog{
 V head,ears[2],ends[2];
 float gap=0;size_t firstHead=0,afterHead=0,firstBody=0,afterBody=0;
 int approaches=0;
 float pet=0,side=0,pitch=.62f,turn=.35f;
 double until=0,seenPalm=0;
 static constexpr float scale=.00535f;
 static float segment(V p,V a,V b){V d=b-a;return (p-(a+d*sat((p-a).dot(d)/max(d.dot(d),.0000001f)))).len();}
 bool update(float t,float dt,V origin,M B,V eye,M view,const vector<V>& joints,Optical& optical,bool fallback){
  V white{.957,.941,.9},dark{.089,.116,.148},steel{.335,.395,.47};
  V gold{1,.537,.155},light{.18,.99,.96},black{.026,.039,.065};
  auto shell=[&](V p,V r,V paint,M rot=M{},float style=0){orb(origin+B*(p*scale),r*scale,paint,B*rot,style);};
  float beat=fmodf(t,10.6f);
  float tilt=.44f*pulse(beat,1.52,2.1,3.8,4.52)-.34f*pulse(beat,6.16,6.8,8.0,8.76);
  float bob=.55f*sinf(t*2.7f);
  V rest{49+.9f*sinf(t*1.87f),64.3f+bob+pet*1.7f,side*pet*3};
  head=origin+B*(rest*scale);
  attention.look(head,eye,view,dt);
  float focus=max(attention.contact,cue.listen);
  tilt=tilt*(1-focus)+.27f*focus*ease((attention.dwell-1.3f)/.48f);
  V toEye=B.inv(eye-head);
  float lateral=B.inv(view.x).z;
  float angle=atan2f(toEye.z,toEye.x)+lateral*attention.lean*.38f;
  float lookUp=atan2f(toEye.y,hypotf(toEye.x,toEye.z));
  const float smooth=1-expf(-dt*(focus>0?6:5));
  turn+=(clamp(angle,-1.23f,1.23f)-turn)*smooth;
  pitch+=(clamp(lookUp,-.34f,1.46f)-pitch)*smooth;
  M O=ry(turn+.036f*sinf(2*t)*(1-focus))*rz(pitch+.032f*sinf(3*t)*(1-focus)+.028f*cue.jaw+.06f*pet)*rx(tilt*(1-pet)+.28f*side*pet+.03f*sinf(3.1f*t));
  M H=B*O;
  V offset[2];
  for(int k=0;k<2;k++){
   float sig=k?1.f:-1.f;
   float up=k?pulse(beat,.25,.68,3.7,4.5):.97f*pulse(beat,.72,1.23,4.45,5.1);
   if(!k)up+=.96f*pulse(beat,5.84,6.25,8.14,8.94);
   up=sat(max(up,focus*(k?.77f:.94f))+.2f*cue.mood);
   float lift=-.92f+2.14f*up-.27f*pet+.085f*sinf(t*4.2f+sig);
   offset[k]=V{-.29f+.19f*up,sinf(lift),sig*cosf(lift)}.unit()*25.5f;
  }
  V pos=Neck::place(rest,O,offset,bob);
  head=origin+B*(pos*scale);gap=Neck::gap(pos,O,offset,bob)*scale;
  auto hp=[&](float x,float y,float z){return head+H*(V{x,y,z}*scale);};
  auto face=[&](V p,V r,V paint,M rot=M{},float style=0){orb(head+H*(p*scale),r*scale,paint,H*rot,style);};
  auto mask=[&](Part kind,V p,V r,V paint,M rot=M{},float style=0){
   part(kind,head+H*(p*scale),r*scale,paint,H*rot,style);
  };
  auto body=[&](Part kind,V p,V r,V paint,M rot=M{},float style=0){
   part(kind,origin+B*(p*scale),r*scale,paint,B*rot,style);
  };
  auto section=[&](Part kind,V p,V q,float a,float b,V paint,float style,V guide=Z){
    V axis=q-p;
    body(kind,(p+q)*.5f,{axis.len()*.5f,a,b},paint,tangent(axis,guide),style);
  };
  for(int k=0;k<2;k++){
   ears[k]=hp(-5,11,k?21:-21);
   ends[k]=ears[k]+H*(offset[k]*scale);
  }
  float bias=0,dist=.0f;
  bool active=false;
  for(V p:joints){
   float d=(p-head).len()-scale*22.4f-.014f;
   if(d<dist){dist=d;bias=clamp(H.inv(p-head).z/.10f,-1.f,1.f);active=true;}
   for(int k=0;k<2;k++){
    d=segment(p,ears[k],ends[k])-.045f;
    if(d<dist){dist=d;bias=k?1:-1;active=true;}
   }
  }
  V rel=view.inv(head-eye);
  bool near=(eye-head).len()<1.65f;
  bool facing=rel.z<-.09f&&abs(rel.x)<-rel.z*1.26f&&abs(rel.y)<-rel.z*.9f;
  optical.enable(fallback&&facing);
  if(fallback&&facing){
   auto s=optical.latest();
   if(now()-s.stamp<.22&&s.confidence>=.58f){
    float tx=96-96*rel.x/rel.z,ty=54+96*rel.y/rel.z;
    if(s.mx>=0&&hypotf(tx-s.mx,ty-s.my)<37){tx=s.mx;ty=s.my;}
    float rad=clamp(96*.126f/-rel.z,10.f,54.f);
    float dx=s.px-tx,dy=s.py-ty;
    // Nearest point on the estimated hand segment to the crown, in mirror pixels.
    float u=sat(-(dx*s.fx+(dy+.52f*rad)*s.fy)/(1+s.fx*s.fx+s.fy*s.fy));
    dx+=u*s.fx;dy+=u*s.fy;
    bool close=near&&hypotf(dx,dy+.50f*rad)<rad*1.56f+min(.84f*s.span,19.f)+4&&dy<rad*1.40f+5;
    if(close){
     if(!seenPalm){seenPalm=s.stamp;approaches++;}
     if(s.stamp-seenPalm>.04||s.confidence>.78){active=true;bias=clamp(-dx/rad,-1.f,1.f);}
    }else seenPalm=0;
    // The dot shows a projected guess, never a measured 3D hand.
    V hint=eye+(head-eye+view*V{dx,-dy,0}*(-rel.z/96.f))*.62f;
    orb(hint,{.007,.007,.007},close?light:gold,{},1);
   }else seenPalm=0;
  }else seenPalm=0;
  if(active){until=t+.54;side+=(bias-side)*(1-expf(-dt*14));}
  float target=t<until?1:0;pet+=(target-pet)*(1-expf(-dt*(target?13.f:4.7f)));

  // Broad planted soles and a lifted hock distinguish the rear legs.
  shell({0,.15,0},{46,.12,27},dark,{},-.34f);
  firstBody=balls.size();
  body(Part::Trunk,{0,35+bob,0},{34,17,16.9},white,{},7);
  for(float side:{-1.f,1.f})for(bool fore:{false,true}){
   float z=side*15.5f;
   V hip{fore?19.f:-18.f,34+bob,z},knee{fore?16.f:-11.f,20.5f+bob*.36f,z};
   V heel{fore?20.5f:-20.f,9.3f,z};
   V toe{heel.x+2.25f,5.f,z};
   M joint=ry(side*1.5707963f);
   shell({toe.x,.19f,z},{12.3,.14,9.7},dark,{},-.65f);
   section(Part::Haunch,hip+Y*6,knee-Y*2,fore?7.3f:8.1f,fore?8.1f:9.f,white,0);
   body(Part::Joint,hip+Z*(side*3),{5.22f,7.44f,7.44f},steel,joint,6);
   body(Part::Ring,hip+Z*(side*8.46f),{.48f,3.9f,3.9f},dark,joint,3);
   body(Part::Joint,hip+Z*(side*8.95f),{.52f,3.19f,3.19f},steel,joint,6);
   body(Part::Joint,knee,{5.81f,4.78f,4.78f},steel,joint,6);
   auto axis=(heel-knee).unit();
   section(Part::Shin,knee+axis*1.7f,heel,5.02f,5.12f,white,8);
   body(Part::Joint,heel,{4.2f,4.74f,4.74f},steel,joint,6);
   body(Part::Shoe,toe,{9.58f,4.88f,7.15f},white,{},9);
   body(Part::Shoe,{toe.x-.1f,2.14f,z},{9.69f,2.12f,7.31f},dark,{},3);

  }
  afterBody=balls.size();
  // Continuous tail with articulated root and brass ferrule.
  V tailStart{-30,39+bob,0};
  V tailDir=V{-.78f,.87f+.12f*sinf(t*2.7f),(.41f+.43f*pet)*sinf(t*(5+pet*4))}.unit();
  V tailEnd=tailStart+tailDir*30;
  section(Part::Wire,tailStart,tailEnd,3.7f,3.85f,steel,12,Y);
  balls.back().bendY=-1.24f;
  balls.back().p=balls.back().p+balls.back().y*1.24f;
  M tailBase=tangent(tailDir,Y);
  V top=tailEnd;tailBase=tangent(tailDir-tailBase.y*.56f,Y);
  body(Part::Ring,tailStart+tailDir*2,{3.4f,5.4f,5.4f},dark,tailBase,3);
  body(Part::Muzzle,top,{6.6f,4.82f,4.82f},gold,tailBase);
  body(Part::Ring,top-tailBase.x*3.54f,{.59f,4.63f,4.63f},dark,tailBase,3);

  // Flexible neck between two fixed sockets. Only the sockets enter the shells.
  V throat{21,43+bob,0},axis=(pos-throat).unit();
  M spine=tangent(axis,Y);
  V socket=pos-axis*19;
  section(Part::Shin,throat-axis*5,socket+axis*2,11.65f,10.3f,dark,3);
  for(int k=0;k<4;k++)
   body(Part::Ring,throat+axis*(5.6f+k*3.1f),{1.4f,11.05f-.28f*k,10.3f-.26f*k},steel,spine,4);
  V band=throat+axis*7.9f;
  body(Part::Collar,band,{3.92f,13.1f,13.1f},gold,spine,11);
  body(Part::Ring,socket,{3.25f,10.55f,10.55f},black,spine,3);
  // Enamel tag carried under the collar, with a luminous paw print.
  V badge=band-spine.y*13.26f-Y*1.3f;
  M tag=rz(-.49f);
  body(Part::Joint,badge,{1.8f,5.12f,5.12f},steel,tag,4);
  body(Part::Joint,badge+tag.x*1.61f,{.59f,4.49f,4.49f},dark,tag,3);
  shell(badge+tag*V{2.27f,-.79f,0},{.35f,1.18f,1.64f},gold,tag,1);
  for(float i:{-1.f,0.f,1.f})shell(badge+tag*V{2.3f,1.39f-.53f*i*i,1.73f*i},{.31f,.76f,.58f},gold,tag,1);

  firstHead=balls.size();
  V aim=H.inv((eye-head).unit());
  float blink=1-.97f*powf(max(0.f,cosf(6.283f*(t-2.54f)/3.3f)),270);
  const float glance=H.inv(view.x).z*attention.pupil;
  visor={clamp(aim.z*.254f+glance*.15f,-.097f,.097f),clamp(aim.y*.29f,-.081f,.081f),blink,cue.mood,pet};
  mask(Part::Head,{0,0,0},{24.35f,20.9f,24.8f},white,{},2);
  for(int k=0;k<2;k++){
   float sign=k?1.f:-1.f;
   V pivot{-5,11,sign*21};
   M hinge=ry(sign*1.57f);
   mask(Part::Joint,pivot,{5.5f,6.38f,6.38f},steel,hinge,6);
   mask(Part::Ring,pivot+Z*(4.15f*sign),{.57f,5.97f,5.97f},gold,hinge);
   mask(Part::Joint,pivot+Z*(5.16f*sign),{1.32f,4.89f,4.89f},steel,hinge,6);
   M pinna=tangent(offset[k],X);
   mask(Part::Ear,pivot+offset[k]*.56f,{12.85,4.64,8.08},dark,pinna,5);
   // Curve the tips and turn the two inner ear surfaces slightly towards the viewer.
   balls.back().bendX=0;balls.back().bendY=-.29f;
  }
  // Dark recessed mouth, flexible lip line, hinged lower jaw and two tongue segments.
  const float open=cue.jaw, width=9.4f-2.5f*cue.round, depth=1.2f*cue.round;
  const float smile=clamp(cue.mood+.54f*pet+.19f*attention.contact,-1.f,1.f);
  M jaw=rz(-.36f*open);
  auto lower=[&](V v){V pivot{14,-9,0};return pivot+jaw*(v-pivot);};
  mask(Part::Muzzle,{21.37,-7.2,0},{6.6,4.81,10.6},white);
  balls.back().bendY=.39f*smile;
  mask(Part::Nose,{27.25,-5.65,0},{3.8,3.14,5.01},dark,{},10);
  mask(Part::Muzzle,lower({21.2,-13.52,0}),{6.16,2.58,8.7},white,jaw);
  balls.back().bendY=.61f*smile;
  auto curve=[&](V pos,V radii,V paint,float bow,float rise){
   face(pos,radii,paint,{},3);
   balls.back().bendX=bow/radii.x;balls.back().bendY=rise/radii.y;
  };
  const float bow=-4.25f+1.15f*cue.round,raise=2.66f*smile;
  float x=27.54f+depth;
  curve({x-.84f-.57f*open,-11.55f-2.37f*open,0},{1.15f,.59f+2.55f*open,width-.16f},{.105,.039,.08},bow,raise+2.37f*open);
  if(open>.065f){
   float lift=cue.tip*min(open*3.5f,1.f);
   float fat=min(1.f,open*3);
   curve({x-.36f,-11.41f,0},{.97f,.28f*fat,width*.47f},{.83,.78,.70},bow*.22f,raise*.22f);
   curve({x-.77f-.41f*open,-11.62f-3.55f*open,0},{1.17f,1.08f*fat,width*.66f},{.68,.22,.29},bow*.45f,(raise+2.6f*open)*.43f);
   curve({x-.17f-.30f*open,-11.68f-open*(3.25f-2.2f*lift),0},{.98f,.80f*fat,width*.48f},{.97,.45,.48},bow*.27f,(raise+1.82f*open)*.20f);
  }
  curve({x,-11.04f,0},{1.09f,.64f,width},steel,bow,raise);
  curve({x-.15f-1.10f*open,-11.99f-4.45f*open,0},{1.01f,.75f,width},dark,bow,raise+4.38f*open);
  afterHead=balls.size();
  if(pet>.28){
   V center=head+Y*(.205f+.012f*sinf(t*4));
   V normal=(eye-center).unit(),right=Y.cross(normal).unit(),up=normal.cross(right);M heart{right,up,normal};
   for(float s:{-1.f,1.f})orb(center+right*(s*.009f*pet),V{.015,.026,.008}*pet,{1,.22,.21},heart*rz(-s*.58),1);
  }
  return target>0;
 }
};
