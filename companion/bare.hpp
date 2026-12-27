#pragma once
#include <sys/stat.h>

// All providers use the 21-point wrist + five fingers layout, in metres.
// The contacts and the two stereo views consume the same sample.
struct BareHand {
 array<V,21> point{};
 array<float,21> radius{};
 unsigned valid=0;
 bool has(int i)const{return valid&(1u<<i);}
 void set(int i,V p,float r,V eye){
  float d=(p-eye).len();
  if(!isfinite(d)||d<.075f||d>1.45f)return;
  point[i]=p;
  float nominal=i==0?.021f:(i<=4?.012f:.010f)-(i%4==0?.002f:0);
  radius[i]=isfinite(r)&&r>.002f?clamp(r,nominal*.82f,nominal*1.35f):nominal;
  valid|=1u<<i;
 }
 bool coherent()const{
  if(!has(0)||!has(5)||!has(9)||!has(17))return false;
  float width=(point[5]-point[17]).len();
  if(width<.028f||width>.112f)return false;
  for(int j=1;j<=20;j++)if(has(j)){
   int parent=j%4==1?0:j-1;
   if((point[j]-point[0]).len()>.275f)return false;
   if(!has(parent))continue;
   float d=(point[j]-point[parent]).len();
   if(d<.003f||d>(parent?.085f:.155f))return false;
  }
  return true;
 }
 bool fromXR(const XrHandJointLocationsEXT& hand,const XrHandTrackingDataSourceStateEXT& src,V eye){
  valid=0;
  if(!hand.isActive||!src.isActive||src.dataSource!=XR_HAND_TRACKING_DATA_SOURCE_UNOBSTRUCTED_EXT||
     hand.jointCount!=XR_HAND_JOINT_COUNT_EXT||!hand.jointLocations)return false;
  constexpr int map[]={1,2,3,4,5,7,8,9,10,12,13,14,15,17,18,19,20,22,23,24,25};
  constexpr auto flags=XR_SPACE_LOCATION_POSITION_VALID_BIT|XR_SPACE_LOCATION_POSITION_TRACKED_BIT;
  for(int i=0;i<21;++i){
   const auto& j=hand.jointLocations[map[i]];
   if((j.locationFlags&flags)==flags)set(i,vec(j.pose.position),j.radius,eye);
  }
  if(!coherent())valid=0;
  return valid;
 }
 V palm()const{return point[0]*.45f+point[9]*.55f;}
 void contacts(vector<V>& points)const{
  if(!valid)return;
  // Fingertips before the palm when two neighbouring zones overlap.
  for(int i:{8,12,16,20,4,7,11,15,19,3,6,10,14,18,5,9,13,17})if(has(i))points.push_back(point[i]);
  points.push_back(palm());
 }
 bool nearby(V eye)const{
  if(!valid||!lab.visible)return false;
  V offset=palm()-eye;
  float depth=offset.len();
  V direction=offset.unit();
  auto near=[&](V target){
   V v=target-eye;
   float projected=v.dot(direction);
   if(projected<=0||projected+.24f<depth)return false;
   return (offset-v*min(1.f,depth/projected)).len()<.335f;
  };
  if(near(lab.face))return true;
  for(int j:{2,11,15,18,20,21,6,10,38,43})
   if(near(lab.origin+lab.basis*(lab.world[j].t*lab.scale)))return true;
  return false;
 }
 void skin(int pass,V eye,bool touching)const{
  // Disjoint draw passes for the union. One dark rim, one bright rim and a
  // transparent core. Width scales in angle to remain visible at arm's length.
  const float pixel=clamp((palm()-eye).len()/1060.f,.00032f,.001f);
  const float pad=.0025f+pixel*(pass==0?6.5f:pass==1?4.f:0.f);
  const V color=pass==0?V{.004f,.02f,.028f}:touching?V{1,.68f,.18f}:V{.2f,1,.93f};
  auto segment=[&](V a,V b,float r){
   float length=(b-a).len();
   if(length<.001f)return;
   V u=(b-a).unit(),v=u.cross(abs(u.z)<.9f?Z:Y).unit();
   r+=pad;
   part(Part::Hand,(a+b)*.5f,{length*.5f+r,r,r},color,{u,v,u.cross(v)},pass==2?-3.f:-2.f);
   balls.back().bendX=length/(length+2*r);
  };
  V width=point[5]-point[17];
  for(int base:{1,5,9,13,17}){
   if(has(base)){
    V heel=point[0]+width*(base==1?0.f:.30f-(base-5)*.05f);
    segment(heel,point[base],base==1?.015f:.016f);
   }
   for(int j=base+1;j<=base+3;j++)if(has(j)&&has(j-1))
    segment(point[j-1],point[j],.5f*(radius[j-1]+radius[j]));
  }
  segment(point[0]-width*.29f,point[0]+width*.29f,.019f);
  segment(point[5],point[17],.014f);
 }
};

// Public FHHANDS1 contract, https://github.com/Frametop/frametop/blob/main/hands/include/fh_hands.md
// Only read the short fixed prefix of the local tracker output. Never start a
// camera, read a camera buffer, send landmarks or change Frametop settings.
struct LocalSkeleton {
 struct Hand {uint32_t id,flags;float confidence;uint32_t reserved;V p[21];uint32_t count;};
 struct Packet {
  char magic[8];uint32_t version,size;
  uint64_t seq,capture,publish;
  uint32_t count,capsules,reserved[4];
  Hand hand[2];
 };
 static_assert(sizeof(Hand)==272&&sizeof(Packet)==608&&offsetof(Packet,seq)==16);
 double retry=0;
 bool readPacket(Packet& packet,double t){
  if(t<retry)return false;
  string path="/run/user/"+to_string(getuid())+"/frametop-hands/hands";
  int fd=open(path.c_str(),O_RDONLY|O_NOFOLLOW|O_NONBLOCK|O_CLOEXEC);
  if(fd<0){retry=t+.7;return false;}
  struct stat st{};
  bool regular=fstat(fd,&st)==0&&S_ISREG(st.st_mode)&&st.st_uid==getuid()&&st.st_size>=2656;
  bool got=false;
  // pread avoids faults if a producer disappears/truncates while we read.
  for(int attempt=0;regular&&attempt<2&&!got;attempt++){
   uint64_t a=0,b=0;
   got=pread(fd,&a,8,16)==8&&!(a&1)&&pread(fd,&packet,sizeof packet,0)==sizeof packet&&
       pread(fd,&b,8,16)==8&&a==packet.seq&&a==b&&packet.size<=st.st_size;
  }
  close(fd);
  if(!regular)retry=t+.7;
  return got;
 }
 struct Head {double t;V position;M basis;};
 array<Head,48> history{};
 unsigned next=0;
 void clear(){history={};next=0;}
 void remember(double time,V head,M basis){
  history[next++%history.size()]={time,head,basis};
 }
 bool decode(const Packet& p,double t,array<BareHand,2>& out)const{
  out={};
  double stamp=p.capture*1.e-9;
  if(memcmp(p.magic,"FHHANDS1",8)||p.version<1||p.size<2656||p.seq%2||
     !p.capture||p.publish<p.capture||p.publish*1.e-9>t+.004||t-stamp>.105||p.count>2)return false;
  const Head* best=nullptr;
  for(auto& h:history)if(h.t&&abs(h.t-stamp)<.024&&(!best||abs(h.t-stamp)<abs(best->t-stamp)))best=&h;
  if(!best)return false;
  for(unsigned i=0;i<p.count;i++){
   const Hand& hand=p.hand[i];
   // Reject single-view depth guesses. A silhouette alone is not contact.
   if(!(hand.flags&2)||!(hand.confidence>=.50f&&hand.confidence<=1.f))continue;
   BareHand candidate;
   for(int j=0;j<21;j++)candidate.set(j,best->position+best->basis*hand.p[j],0,best->position);
   if(candidate.valid==0x1fffff&&candidate.coherent())out[i]=candidate;
  }
  return true;
 }
 bool read(double t,array<BareHand,2>& out){
  Packet p{};
  return readPacket(p,t)&&decode(p,t,out);
 }
};
struct FreeHands {
 LocalSkeleton local;
 array<BareHand,2> pair{};
 int source=0,outlined=0;
 void begin(bool enabled){
  pair={};source=outlined=0;
  if(!enabled)local.clear();
 }
 void collect(vector<V>& points,double t,V head,M view,double display){
  local.remember(display,head,view);
  if(pair[0].valid||pair[1].valid)source=1;
  else if(local.read(t,pair))source=(pair[0].valid||pair[1].valid)?2:3;
  for(auto& hand:pair)hand.contacts(points);
 }
 void draw(V eye){
  bool show[2]{},pet[2]{};
  for(unsigned i=0;i<2;++i)if(pair[i].nearby(eye)){
   outlined++;show[i]=true;
   vector<V> contacts;pair[i].contacts(contacts);
   for(auto p:contacts)if(lab.care.hit(lab,p)){pet[i]=true;break;}
  }
  for(int pass=0;pass<3;++pass)for(int i=0;i<2;++i)if(show[i])pair[i].skin(pass,eye,pet[i]);
 }
};
