#pragma once
// Local units are 5.35 mm. Shell separation excludes the deliberate neck sockets.
// Cover the body by a swept volume and two shoulder volumes. Use a soft margin
// before contact and move the entire head assembly (including its touch zones).
struct Neck {
 static float clearance(V p,float r,float bob){
  V torso{clamp(p.x,-17.4f,15.8f),35.f+bob,0};
  float d=(p-torso).len()-19.2f-r;
  for(float s:{-1.f,1.f})
   d=min(d,(p-V{19,34+bob,s*15.3f}).len()-10.2f-r);
  return d;
 }
 static float gap(V p,M orient,V tip[2],float bob){
  float d=clearance(p,26.8f,bob);
  for(auto q:{V{23,-7,0},V{20,-16,0}})d=min(d,clearance(p+orient*q,11.8f,bob));
  for(int k=0;k<2;k++){
   V hinge{-5,11,k?21.f:-21.f};
   for(int i=0;i<=7;i++){
    float s=i/7.f;
    d=min(d,clearance(p+orient*(hinge+tip[k]*s),8.7f-.9f*s,bob));
   }
  }
  return d;
 }
 static V place(V rest,M orient,V tip[2],float bob){
  V p=rest;
  for(int i=0;i<12;i++){
   float d=gap(p,orient,tip,bob);
   if(d>=1.55f)break;
   p=p+V{.78,.626,0}*max(.015f,1.58f-d);
  }
  return p;
 }
};

inline M tangent(V axis,V guide){
 V x=axis.unit(),z=x.cross(guide).unit();
 if(z.len()<.5f)z=x.cross(Z).unit();
 return {x,z.cross(x).unit(),z};
}
