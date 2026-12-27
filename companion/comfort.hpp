#pragma once
// Pose-space contact with an animated K10 rig. World offsets, never pixels.
// Only a zone id is exported. Tests and the panel use the same landmarks.
struct Comfort {
 enum Zone {NoTouch,Head,Back,Rump,Tail,Belly};
 using Pose=Posture::Pose;
 static float breathing(float t){return sinf(t*2.7f);}
 struct Surface {V normal{};float depth=0;bool ear=false;};
 int zone=0,mode=0,side=1;
 float pressure[6]{},gap=0,blend=0,elapsed=0,held=0;
 int candidate=0;
 bool leaving=false;
 // A single, short, one-way scritch per trigger edge. The two hands run
 // independently and pressure resumes without repeating the gesture.
 struct Rub {
  int area=0;
  float elapsed=0,amount=0,side=0;
  void step(int zone,bool click,float direction,float dt){
   if(area!=zone||!zone)*this={};
   if(click&&zone){area=zone;elapsed=0;side=direction;}
   if(!area)return;
   elapsed+=dt;
   if(elapsed>=.20f){*this={};return;}
   amount=ease(elapsed/.045f)*ease((.20f-elapsed)/.155f);
  }
 } rub[2];
 float scratch(int area)const{
  float strength=0;
  for(auto& r:rub)if(r.area==area)strength=max(strength,r.amount);
  return strength;
 }
 float scratchSide(int area)const{
  float response=0;
  for(auto& r:rub)if(r.area==area)response+=r.side*r.amount;
  return clamp(response,-1.f,1.f);
 }
 int scratched()const{
  for(auto& r:rub)if(r.area)return r.area;
  return 0;
 }
 void touch(int hit,float dt){
  gap=hit?0:gap+dt;
  if(hit!=candidate){candidate=hit;held=0;}
  held+=dt;
  if((hit&&(!zone||held>.055f))||gap>.092f)zone=hit;
  for(int j=1;j<=5;j++)pressure[j]+=((j==zone?1.f:0.f)-pressure[j])*(1-expf(-dt*(j==zone?10:4)));
 }
 // Delay locomotion until the paw is down or the dog has rolled onto its chest.
 bool tick(Posture& body,float dt,bool busy,bool focus){
  const bool changed=body.lastId!=cue.serial;
  if(mode&&(changed||busy||focus||(mode==Posture::Scratch&&zone)))leaving=true;
  if(leaving){
   blend=max(0.f,blend-dt/(mode==Posture::Belly?.98f:.48f));
   if(blend>0)return true;
   mode=0;elapsed=0;leaving=false;
  }
  if(changed&&!busy&&(cue.action==Posture::Belly||cue.action==Posture::Scratch)){
   mode=cue.action;elapsed=0;
   if(mode==Posture::Scratch)side=-side;
  }
  const int base=mode==Posture::Belly?Posture::Lie:Posture::Sit;
  if(!mode||changed||body.actual()!=base)return false;
  blend=min(1.f,blend+dt/(mode==Posture::Belly?1.32f:.68f));
  if(blend==1){
   elapsed+=dt;
   if(mode==Posture::Belly&&zone)elapsed=min(elapsed,4.f);
   if(elapsed>(mode==Posture::Belly?9.f:2.06f))leaving=true;
  }
  return false;
 }
 int actual(const Posture& body)const{
  if(!mode)return body.actual();
  if(blend<1)return 6;
  return mode==Posture::Belly?10:11;
 }
 float showBelly()const{return mode==Posture::Belly?ease(blend):0;}
 template<class Visit>void targets(const Pose& w,V face,V crown,V origin,M basis,float scale,Visit visit)const{
  auto joint=[&](int i){return origin+basis*(w[i].t*scale);};
  auto row=[&](int z,V a,V b,int n,float r){
   for(int i=0;i<=n;++i)visit(z,a+(b-a)*(float(i)/n),r);
  };
  visit(Head,face,.099f);visit(Head,crown,.077f);
  for(int j=25;j<=28;j++)visit(Head,joint(j),.056f);
  V top=(joint(20)-joint(46)).unit(),fore=(joint(21)-joint(45)).unit();
  V along=(joint(21)-joint(2)).unit();
  row(Back,joint(20)+top*.031f-along*.014f,joint(21)+fore*.028f+along*.066f,5,.084f);
  row(Rump,joint(2)+top*.012f,joint(2)+top*.024f+along*.042f,2,.091f);
  for(int i=11;i<18;i++)row(Tail,joint(i),joint(i+1),1,.042f-.001f*(i-11));
  visit(Tail,joint(18)+(joint(18)-joint(17))*.75f,.036f);
  // Sternum and abdominal helper follow the spine through the roll.
  if(showBelly()>.65f)row(Belly,joint(46)+along*(-.040f),joint(45),5,.089f);
 }
 // Contact points or a controller ray. Choose the front surface on the ray,
 // the nearest normalised centre on contact. Do not select through the dog.
 template<class Lab>int hit(const Lab& lab,V p,V dir={},float* distance=nullptr,Surface* surface=nullptr,float margin=0)const{
  V crown=lab.origin+lab.basis*(lab.skull.point({0,.105f,.02f})*lab.scale);
  float best=distance?2.25f:1.f;
  int result=NoTouch;
  targets(lab.world,lab.face,crown,lab.origin,lab.basis,lab.scale,[&](int z,V c,float radius){
   V v=c-p;
   float reach=radius+(distance?0.f:margin);
   float d=v.dot(v)/(reach*reach);
   if(distance){
    float t=v.dot(dir);
    if(t<0)return;
    V miss=v-dir*t;
    float h=radius*radius-miss.dot(miss);
    if(h<0)return;
    d=max(0.f,t-sqrtf(h));
   }
   if(d<best){
    best=d;result=z;
    if(surface){
     V outward=distance?dir*d-v:v*(-1);
     *surface={outward.unit(),max(0.f,reach-outward.len()),z==Head&&radius<.06f};
    }
   }
  });
  if(distance)*distance=best;
  return result;
 }
 // Sparse samples of the weighted skin, selected once from the coat during
 // loading. Re-evaluate only while rolling so the shoulders stay on the floor.
 struct Support {V p;array<int,4> joint;array<float,4> weight;};
 vector<Support> skin;
 void support(const vector<float>& vertices){
  array<array<int,26>,47> found{};
  array<array<float,26>,47> extent{};
  for(auto& row:extent)row.fill(-1e9f);
  for(size_t i=0;i<vertices.size();i+=46){
   auto p=&vertices[i];
   int a=int(p[11+(max_element(p+15,p+19)-(p+15))]);
   if(a<0||a>=47)continue;
   int k=0;
   for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++)for(int z=-1;z<=1;z++)if(x||y||z){
    float d=p[0]*x+p[1]*y+p[2]*z;
    if(d>extent[a][k]){extent[a][k]=d;found[a][k]=int(i);}
    ++k;
   }
  }
  vector<int> indices;
  for(int i=0;i<47;i++)for(int j=0;j<26;j++)if(extent[i][j]>-1e8f)indices.push_back(found[i][j]);
  sort(indices.begin(),indices.end());indices.erase(unique(indices.begin(),indices.end()),indices.end());
  skin.clear();
  for(auto i:indices){
   auto p=&vertices[i]; Support s{{p[0],p[1],p[2]},{},{}};
   for(int j=0;j<4;j++){
    s.joint[j]=int(p[11+j]);s.weight[j]=p[15+j];
    require(s.joint[j]>=0&&s.joint[j]<47,"skin support");
   }
   skin.push_back(s);
  }
 }
 template<class Lab>void ground(Lab& lab,float floor)const{
  if(skin.empty()||showBelly()==0)return;
  Pose palette;
  for(int i=0;i<47;i++)palette[i]=lab.world[i]*lab.bones[i].bind;
  float low=1e6f;
  for(auto& v:skin){
   float y=0;
   for(int j=0;j<4;j++)if(v.weight[j]>0){
    auto& m=palette[v.joint[j]];
    y+=v.weight[j]*(m.t.y+m.r.x.y*v.p.x+m.r.y.y*v.p.y+m.r.z.y*v.p.z);
   }
   low=min(low,y);
  }
  float clearance=.005f+.006f*pulse(blend,0,.20f,.83f,1);
  lab.origin.y+=(floor+clearance-low*lab.scale-lab.origin.y)*ease(blend*22);
  lab.origin=lab.origin-lab.basis.x*(.112f*showBelly());
 }
 // Rotate whole branches around their true joints, keeping the skinning
 // palette, eyes, jaw, contact volumes and positional audio in one frame.
 void shape(Pose& w,float t,float scale)const{
  auto turn=[&](int first,int last,M r){
   V p=w[first].t;
   for(int i=first;i<=last;i++){
    w[i].t=p+r*(w[i].t-p);
    w[i].r=r*w[i].r;
   }
  };
  auto point=[&](int i,int end,V target,float f){
   V axis=(w[i+1].t-w[i].t).unit();
   V toward=(axis*(1-f)+target.unit()*f).unit();
   turn(i,end,alignAxis(axis,toward));
  };
  float back=pressure[Back]+.34f*scratch(Back),rump=pressure[Rump]+.41f*scratch(Rump),tail=pressure[Tail]+.33f*scratch(Tail);
  if(back>.001f){
   turn(20,46,rx(-.055f*back));
   turn(21,45,rx(.094f*back));
   turn(22,32,rx(.087f*back));
  }
  if(rump+tail>.001f){
   const float sway=.10f*rump*sinf(t*12)+.045f*tail*sinf(t*8);
   turn(2,18,ry(sway));
   // Inverse turn around each hip keeps paws close to their planted positions.
   for(int i:{3,7})turn(i,i+3,ry(-sway));
   turn(11,18,rx(.22f*rump+.08f*tail));
  }
  if(blend<=0)return;
  float f=ease(blend);
  if(mode==Posture::Scratch){
   // Sit, shift the chest away from the raised paw, curl the neck towards
   // the itchy ear and solve the lifted three-segment hind leg in rig space.
   float s=float(side);
   int i=side>0?3:7,ear=side>0?26:28;
   float beat=elapsed*26.7f+.46f*sinf(elapsed*5.1f);
   float tempo=pulse(elapsed,0,.13f,.91f,1.04f)+pulse(elapsed,1.16f,1.29f,1.86f,2.03f);
   float rub=sinf(beat)*tempo;
   turn(19,46,rz(.054f*s*f)*rx(-.009f*f));
   turn(22,32,ry(-.88f*s*f)*rz(-1.09f*s*f)*rx(-.20f*f));
   turn(23,32,rz(-.30f*s*f)*ry(-.24f*s*f));
   turn(24,32,ry(.64f*s*f)*rz((.59f+.044f*rub)*s*f)*rx(.28f*f));
   turn(ear-1,ear,rx(.18f*rub*f));
   V hip=w[i].t;
   V toe=w[ear].t+V{s*(.017f+.009f*cosf(beat)*tempo),-.018f+.025f*rub,-.017f-.008f*rub}*(1/scale);
   float a=(w[i+1].t-hip).len(),b=(w[i+2].t-w[i+1].t).len(),c=(w[i+3].t-w[i+2].t).len();
   V axis=(toe-hip).unit();
   V pole=V{s*.66f,-.2f,1};
   pole=(pole-axis*axis.dot(pole)).unit();
   float reach=clamp((toe-hip).len(),abs(a-b-c)+.002f,a+b+c-.003f);
   // A bent hock brings the toes back up towards the neck.
   float bc=clamp(b+c-.062f,max(abs(b-c)+.001f,reach-a+.001f),b+c-.001f);
   float d=(a*a+reach*reach-bc*bc)/(2*reach);
   V knee=hip+axis*d+pole*sqrtf(max(0.f,a*a-d*d));
   V end=hip+axis*reach;
   V line=(end-knee).unit(),out=V{s,0,-1};
   out=(out-line*line.dot(out)).unit();
   float h=(b*b+bc*bc-c*c)/(2*bc);
   V ankle=knee+line*h+out*sqrtf(max(0.f,b*b-h*h));
   float lift=ease((blend-.08f)/.92f);
   point(i,i+3,knee-hip,lift);
   point(i+1,i+3,ankle-knee,lift);
   point(i+2,i+3,end-ankle,lift);
   return;
  }
  // Start on the chest. Tuck the forepaws and relax the neck as the
  // shoulder leads the hips onto one side. The belly stays exposed.
  float tuck=ease(blend*1.35f),relax=ease((blend-.16f)/.84f);
  float wiggle=pressure[Belly]+.80f*scratch(Belly);
  turn(20,46,rx(.155f*f));
  turn(22,32,rx(.66f*relax));
  turn(23,32,rx(.38f*relax));
  turn(24,32,rz(-.64f*f)*rx(-.77f*relax));
  for(int n=0;n<2;++n){
   float s=n?1.f:-1.f;
   int rear=n?3:7,front=n?34:40;
   float kick=wiggle*sinf(15*t+s*.91f)+.21f*sinf(3.2f*t+s);
   float flex=ease(blend*(n?1.32f:1.55f));
   point(front,front+4,{s*.046f,-.064f,-.104f},flex);
   point(front+1,front+4,{s*.002f,-.089f,.114f+.026f*kick},flex);
   point(front+2,front+3,{-s*.017f,-.041f,-.024f},flex);
   point(rear,rear+3,{s*.080f,-.057f,.079f},tuck);
   point(rear+1,rear+3,{s*.009f,-.072f,-.12f+.037f*kick},tuck);
   point(rear+2,rear+3,{-s*.025f,-.065f,.050f+.02f*kick},tuck);
  }
  for(int k=11;k<=18;k++){
   V dir{.26f*sinf(t*4-.22f*k),-.22f+.303f*relax,-1};
   V axis=w[k].r.y;
   turn(k,18,alignAxis(axis,(axis*(1-tuck)+dir.unit()*tuck).unit()));
  }
  const float angle=2.94f*f+f*(.041f*sinf(2.4f*t)+.06f*wiggle*sinf(6*t));
  turn(19,46,rz(.30f*sinf(3.14159265f*f)));
  turn(1,46,rx(-.088f*relax)*rz(angle));
 }
};
