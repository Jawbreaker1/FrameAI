#pragma once
// Only a frame number links a JPEG to its local OpenXR camera. No eye tracking.
struct SceneFocus {
 struct Sample {
  int id=0;double at=0;V eye;M view;float half=0;bool complete=false;
  V dog{};bool placed=false;
 };
 array<Sample,64> frames{};
 Sample current{};
 V point{};
 int mode=0;
 double until=0;
 Sample floorSample{};
 int order=0;
 void clear(){mode=0;until=0;point={};order=0;floorSample={};}
 // Only compare along a common line of sight. Use the dog and eye positions
 // from the same observation. No assumed depth for a held or floating object.
 static int floorOrder(const Sample& s,V target){
  if(!s.placed||s.eye.y<.35f||s.eye.y>2.6f)return 0;
  V toDog=s.dog-s.eye,toTarget=target-s.eye;
  toDog.y=toTarget.y=0;
  float dogDepth=toDog.len(),range=toTarget.len();
  if(dogDepth<.35f||range<.18f||range>min(3.2f,s.eye.y*2.35f))return 0;
  float along=toTarget.dot(toDog.unit());
  float across=(toTarget-toDog.unit()*along).len();
  if(along<=0||across>min(.30f,.35f*along))return 0;
  float margin=.24f+.12f*range;
  if(along<dogDepth-margin)return 1;
  if(along>dogDepth+margin)return 2;
  return 0;
 }
 int depthOrder(double tm){
  if(!order||!current.placed||tm-floorSample.at>8.5||tm-current.at>.16||
     (current.eye-floorSample.eye).len()>.16f||(current.dog-floorSample.dog).len()>.13f)order=0;
  return order;
 }
 void reset(){
  if(current.at||mode){frames={};current={};clear();}
 }
 void track(double tm,V eye,M view,float halfWidth,const V* dog=nullptr){
  current={0,tm,eye,view,clamp(halfWidth,.52f,1.55f),false};
  if(dog){current.dog=*dog;current.placed=true;}
  if(tm>=until)clear();
 }
 // Approximate a centred 16:9 crop. This is not a calibrated depth camera.
 static V ray(const Sample& s,float x,float y){
  return s.view*V{(2*x-1)*s.half,(1-2*y)*s.half*(9.f/16),-1.f};
 }
 bool read(const string& line,double tm,const char** reason=nullptr){
  if(reason)*reason="unstable";
  if(line=="F disengage"){if(mode>=5&&mode<=7)clear();return true;}
  if(line=="F clear"){clear();return true;}
  if(line=="F reset"){reset();return true;}
  int id=0,type=0;float x=0,y=0,base=0;
  if(!current.at||tm-current.at>.16)return false;
  int n=sscanf(line.c_str(),"F %d %d %f %f %f",&id,&type,&x,&y,&base);
  if(n<2||id<1)return false;
  auto& s=frames[unsigned(id)%frames.size()];
  if(type==0&&n==2){s=current;s.id=id;return true;}
  if(s.id!=id||tm-s.at>24)return false;
  if(type==-1&&n==2&&!s.complete){
   // Discard ambiguous poses during panning or loss of tracking.
   if(tm-s.at>1.8||(s.eye-current.eye).len()>.16f||
      s.view.z.dot(current.view.z)<.974f||s.view.x.dot(current.view.x)<.974f){s={};return false;}
   s=current;s.id=id;s.complete=true;return true;
  }
  const int requested=type;
  if(type==8){
   // A directed walk needs a fresh, stable, tracked floor observation.
   // The captured ray is in room coordinates. Looking back at the dog
   // while the result is in flight must not retarget or invalidate it.
   // Keep the stability gate DURING capture and reject lost tracking.
   if(n!=5||!s.placed||!current.placed||tm-s.at>8.5||(current.eye-s.eye).len()>.35f)return false;
   if(reason)*reason="floor";
   if(base-y<.014f||base>=.995f)return false;
   type=1;
  }else if(type>=5&&type<=7){
   // Autonomous attention is tied to a recent, stable view. The floor
   // estimate only controls a small virtual step, never a path for the user.
   if(tm-s.at>8.5f||(current.eye-s.eye).len()>.20f||s.view.z.dot(current.view.z)<.87f)return false;
   type-=4;
  }
  if(n!=5||type<1||type>4||!s.complete||!isfinite(x+y+base)||
     x<0||x>1||y<0||y>1||base<y||base>1)return false;
  V direction=ray(s,x,y);
  float scale=type==2?.82f:3.f;
  if(type==1){
   V foot=ray(s,x,base);
   if(foot.y>=-.08f||s.eye.y<.2f)return false;
   scale=-s.eye.y/foot.y;
   if(scale<.15f||scale>6)return false;
  }
  V target=s.eye+direction*scale;
  if(type==1){
   V below=s.eye+ray(s,x,base)*scale;
   target.x=below.x;target.z=below.z;
  }
  if(!isfinite(target.len())||target.y<-.12f||target.y>4.5f)return false;
  if(requested==8){
   V ground=target-s.eye;ground.y=0;
   if(s.eye.y<.35f||s.eye.y>2.6f)return false;
   // Include a seated viewer at a 3 m target. Keep a minimum downward
   // angle (~17 degrees) and a finite reach even when standing.
   if(reason)*reason="range";
   if(ground.len()>min(3.60f,s.eye.y*3.25f))return false;
  }
  point=target;point.y=max(.025f,point.y);
  floorSample=s;
  order=type==1&&base-y>=.014f?floorOrder(s,target):0;
  mode=requested;until=tm+(type==4?90:requested==8?20:11);
  s={};return true;
 }
};
inline SceneFocus sceneFocus;
