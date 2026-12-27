#pragma once
// A turn is a sequence of diagonal support changes. Angles are in the
// floor frame. A landing remains fixed until that paw's next swing.
struct Pivot {
 float start=0,arc=0,time=0;
 int steps=0;
 static constexpr float stepTime=.17f;
 bool active()const{return steps!=0;}
 void begin(float yaw,float angle){
  start=yaw;arc=angle;time=0;steps=max(2,int(ceilf(abs(angle)/.265f)));
 }
 float phase()const{return min(float(steps),time/stepTime);}
 float amount(float p)const{
  // Ease the first and last half step, with continuous angular velocity.
  p=clamp(p,0.f,float(steps));
  float q=p<.5f?p*p:p>steps-.5f?steps-.5f-(steps-p)*(steps-p):p-.25f;
  return arc*q/(steps-.5f);
 }
 void advance(float dt,float& facing){
  time+=dt;
  facing=start+amount(phase());
  if(phase()>=steps){steps=0;facing=atan2f(sinf(facing),cosf(facing));}
 }
 int pair()const{return (int(phase())&1)^(arc<0);}
 float swing()const{return sat((phase()-floorf(phase())-.06f)/.88f);}
 float lift()const{float x=swing();return 16*x*x*(1-x)*(1-x);}
 float pawYaw(int group)const{
  float k=floorf(phase());
  float stance=amount(k==0?0:k>=steps-1?float(steps):k+.5f);
  if(group==pair()){
   const float from=amount(k<=1?0:k-.5f);
   const float to=amount(k>=steps-2?float(steps):k+1.5f);
   stance=from+(to-from)*ease(swing());
  }
  return stance-amount(phase());
 }
};

// Two-bone solve for the elbow/knee. Keep segment lengths and the original
// bend plane. The ankle and paw retain their relative rotations.
struct TurnFeet {
 array<Rigid,4> neutral{};
 bool captured=false;
 void place(array<Rigid,47>& w,const Pivot& p){
  if(!p.active()){captured=false;return;}
  constexpr int first[]={3,7,34,40};
  for(int n=0;n<4;++n){
   const int i=first[n],group=(n==0||n==3)?0:1;
   if(!captured)neutral[n]=w[i+3];
   const Rigid old=w[i+3];
   const float angle=p.pawYaw(group);
   const M twist=ry(angle);
   const float height=group==p.pair()?p.lift()*.095f:0;
   const float release=ease((p.phase()-(p.steps-.35f))/.35f);
   V goal=twist*(neutral[n].t+(old.t-neutral[n].t)*release)+Y*height;
   const V shoulder=w[i].t,elbow=w[i+1].t,ankle=w[i+2].t;
   V end=goal-twist*(old.t-ankle);
   const float a=(elbow-shoulder).len(),b=(ankle-elbow).len();
   V axis=(end-shoulder).unit();
   const float reach=clamp((end-shoulder).len(),abs(a-b)+.0001f,a+b-.0001f);
   end=shoulder+axis*reach;
   V pole=elbow-shoulder;
   pole=(pole-axis*pole.dot(axis)).unit();
   float d=(a*a+reach*reach-b*b)/(2*reach);
   V joint=shoulder+axis*d+pole*sqrtf(max(0.f,a*a-d*d));
   M upper=alignAxis(elbow-shoulder,joint-shoulder);
   M lower=alignAxis(ankle-elbow,end-joint);
   w[i].r=upper*w[i].r;
   w[i+1]={lower*w[i+1].r,joint};
   w[i+2]={twist*w[i+2].r,end};
   w[i+3]={twist*old.r,end+twist*(old.t-ankle)};
   if(n>=2)w[i+4]={lower*w[i+4].r,joint+lower*(w[i+4].t-elbow)};
  }
  captured=true;
 }
};
