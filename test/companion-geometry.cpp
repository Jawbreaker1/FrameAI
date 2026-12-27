// Include the real production geometry and animation code, but never start OpenXR.
#define main companionMain
#include "dog.cpp"
#undef main

void readRig(){
 auto f=fopen("labrador.k10","rb");
 require(f!=nullptr,"asset");
 auto read=[&](void* p,size_t n){require(fread(p,1,n,f)==n,"asset");};
 fseek(f,8,SEEK_SET);read(lab.bones.data(),sizeof lab.bones);read(&lab.localEye,sizeof lab.localEye);
 for(int i=0;i<2;++i){
  unsigned n,m;read(&n,4);read(&m,4);
  fseek(f,n*46*4+m*2+2048*2048*4,SEEK_CUR);
 }
 lab.body.read(read);fclose(f);
}

void testTeddy(){
 readRig();cue={};cue.serial=7;cue.action=3;
 constexpr float dt=1.f/120;
 bool caught=false;
 for(int i=0;i<800;i++){
  V p=lab.bite(),last=teddy.point;
  if(i)teddy.step(dt,i<60,lab.origin,lab.basis.z,p,lab.body.actual()==Posture::Sniff);
  ToyPose play{teddy.point,teddy.taken(),teddy.state==Teddy::Teased,teddy.mine(),teddy.state==Teddy::Cuddling};
  lab.animate(i*dt,dt,{},M{Z,Y,Z.cross(Y)},{0,1.5,.9},M{},{},false,play);
  teddy.attach(lab.bite(),lab.muzzle());
  if(teddy.mine()){
   require((teddy.point-last).len()<.035f,"no snap on pickup");
   caught=true;
   V crown=teddy.point+teddy.frame.y*(.048f*Teddy::size);
   V nose=lab.origin+lab.basis*(lab.skull.point({0,-.08f,.276f})*lab.scale);
   require((teddy.grip-p).len()<.05f&&(teddy.grip-lab.bite()).len()<.0001f,"current jaw");
   require((crown-nose).len()>.053f&&(crown-lab.bite()).len()>.055f,"keep plush clear of muzzle");
   require(teddy.point.y>=Teddy::floorY,"carry above floor");
  }
 }
 require(caught&&teddy.state==Teddy::Cuddling&&teddy.point.y>.16f,"Sniff and carry");
 balls.clear();teddy.draw();
 require(balls.size()>=20,"geometry");
 // Exercise the real stand -> sit -> lie clips while carrying. No toy
 // release and no second cue to help the posture controller finish.
 cue.action=Posture::Lie;++cue.serial;
 int steps=0;
 for(;steps<6*120&&lab.body.actual()!=Posture::Lie;++steps){
  teddy.step(dt,false,lab.origin,lab.basis.z,lab.bite(),false);
  ToyPose play{teddy.point,teddy.taken(),false,teddy.mine(),teddy.state==Teddy::Cuddling};
  lab.animate((800+steps)*dt,dt,{},M{Z,Y,Z.cross(Y)},{0,1.5,.9},M{},{},false,play);
  teddy.attach(lab.bite(),lab.muzzle());
  require(teddy.mine()&&teddy.point.y>=Teddy::floorY,"lie must retain plush above floor");
 }
 require(lab.body.actual()==Posture::Lie&&lab.body.lastId==cue.serial,"lie confirmed with toy");
 printf("Lie with plush confirmed after %d samples at 120 Hz\n",steps);
 auto tick=[](){
  teddy.step(1.f/120,false,{},Z,{0,.3,.28},false);
  // An OpenXR press belongs to one frame. A held button stays down.
  for(auto& p:attention.pad)p.pressed=false;
 };
 auto& hand=attention.pad[0];
 hand.valid=true;hand.dir=Z;hand.start=teddy.point-Z*.8f;
 hand.trigger(true,0);tick();
 require(teddy.owner==-1&&!teddy.blocked[0],"hover must not block petting or take the toy");
 bool petting[2]={true,false};
 hand.trigger(true,.8f);
 teddy.step(dt,false,{},Z,{0,.3,.28},false,false,petting);
 require(teddy.owner==-1&&!teddy.blocked[0],"scratch through a distant toy ray");
 hand.trigger(true,.8f);tick();require(teddy.owner==-1,"held is not a new grab");
 hand.trigger(true,0);hand.trigger(true,.8f);
 tick();require(teddy.owner==0&&teddy.taken()&&!teddy.mine(),"trigger must win");
 attention.pad[1]=hand;
 for(int i=0;i<250;i++)tick();
 require(teddy.owner==0&&teddy.state==Teddy::Teased,"one owner and protest");
 hand.valid=false;hand.trigger(false,0);tick();
 require(teddy.owner==-1&&!attention.pad[1].pressed&&attention.pad[1].down,"release on tracking loss");
 hand.valid=true;hand.trigger(true,1);tick();require(teddy.owner==-1,"no regrab until fresh click");
 for(int i=0;i<120;i++)tick();
 require(teddy.onFloor()&&teddy.point.y==Teddy::floorY,"floor contact");
 V rest=teddy.point,front=teddy.frame.z;
 for(int k=0;k<200;k++){
  balls.clear();tick();teddy.draw();
  require((teddy.point-rest).len()<1e-6f&&(teddy.frame.z-front).len()<1e-6f,"unwanted floor movement");
 }
 // Offer it at the mouth, then release the trigger. Keep the same toy.
 hand.valid=true;hand.trigger(true,0);hand.trigger(true,.8f);hand.start=rest-Z*.22f;
 tick();require(teddy.taken(),"second pickup");
 hand.start={0,.25f,.10f};
 for(int k=0;k<60;k++)tick();
 hand.down=false;tick();require(teddy.mine(),"return by hand");
 for(auto& pad:attention.pad)pad.valid=pad.down=false;
 teddy.step(dt,false,{},Z,{0,.3,.28},false,true);
 require(teddy.onFloor(),"release command");
 for(int k=0;k<120;k++)teddy.step(dt,false,{},Z,{0,.1,.29},true);
 require(teddy.onFloor(),"no immediate regrab");
 teddy.reset();require(teddy.state==0,"anchor reset");
 puts("Teddy 120 Hz rig: sniff, carry, cuddle, take, protest, drop, reset OK");
}

// Re-grab the same grounded teddy with the real rig, including manual
// releases to the side and just under the muzzle. No OpenXR or real sensors.
void testTeddyRecovery(){
 for(int hz:{72,120}){
  float dt=1.f/hz,t=0;
  cue={};cue.action=Posture::Stand;cue.serial=43;
  teddy.reset();lab.body.reset();sceneFocus.reset();
  for(auto& p:attention.pad)p.valid=p.down=false;
  auto step=[&](bool fetch=false,bool release=false){
   t+=dt;cue.mic=fetch?8:0;
   teddy.step(dt,fetch,lab.origin,lab.basis.z,lab.bite(),lab.body.actual()==Posture::Sniff,release);
   ToyPose play{teddy.point,teddy.taken(),teddy.state==Teddy::Teased,teddy.mine(),teddy.state==Teddy::Cuddling,teddy.onFloor()};
   lab.animate(t,dt,{},M{Z,Y,Z.cross(Y)},{0,1.5,.9},M{},{},false,play);
   teddy.attach(lab.bite(),lab.muzzle());
   for(auto& p:attention.pad)p.pressed=false;
  };
  auto run=[&](float seconds){for(int i=0;i<seconds*hz;i++)step();};
  run(4);
  auto fetch=[&](bool button,const char* label){
   V rest=teddy.point;float at=t;
   bool existing=teddy.onFloor();
   cue.action=Posture::Sniff;cue.serial++;
   for(int i=0;i<hz*14&&!teddy.mine();i++){
    step(button?i<3:true);
    if(existing&&!teddy.mine())require((rest-teddy.point).len()<.0001f,"toy teleported");
   }
   printf("Teddy %d Hz %s distance %.3f time %.2f state %d\n",hz,label,(rest-lab.origin).len(),t-at,teddy.state);
   require(teddy.mine(),"floor retrieval failed");run(3);
  };
  fetch(true,"spawn");
  step(false,true);run(.7f);
  require(teddy.onFloor()&&teddy.cooldown>0,"short release");
  fetch(false,"voice after drop");
  cue.action=Posture::Lie;++cue.serial;run(4);
  require(teddy.mine()&&lab.body.actual()==Posture::Lie,"ready for low drop");
  step(false,true);run(.6f);
  require(teddy.onFloor(),"lying release");
  fetch(false,"from lying");
  for(V destination:{V{.74f,.24f,.43f},V{.24f,.28f,.22f},V{-.55f,.34f,.13f}}){
   auto& pad=attention.pad[0];
   pad.valid=true;pad.trigger(true,0);pad.trigger(true,.8f);pad.dir=Z;pad.start=teddy.point-Z*.24f;
   step();require(teddy.taken(),"user takes");
   pad.start=destination-Z*.19f;run(.6f);
   pad.down=false;step();pad.valid=false;run(.5f);
   require(teddy.onFloor()&&teddy.point.y==Teddy::floorY,"user floor drop");
   fetch(true,"button after hand");
  }
  run(10);require(teddy.onFloor(),"automatic release");
  fetch(false,"automatic drop");
  teddy.reset();
 }
}

void testExplore(){
 readRig();cue={};cue.action=Posture::Stand;
 const V user{0,1.4f,-.85f},box{0,.10f,.80f};
 SceneFocus f;
 const V eye{0,1.4f,0},beyond{0,0,-1.85f},closer{0,0,-.70f},level{0,0,-1.24f};
 auto look=[&](V dog,const string& cmd){
  f={};f.track(1,eye,rx(-.85f),1,&dog);
  require(f.read("F 3 0",1)&&f.read("F 3 -1",1.01)&&f.read(cmd,1.02),"floor order sample");
  return f.depthOrder(1.02);
 };
 require(look(beyond,"F 3 1 .5 .4 .5")==1,"floor object between user and dog");
 require(look(closer,"F 3 5 .5 .4 .5")==2,"floor object farther than dog");
 f.track(1.15,eye+X*.21f,rx(-.85f),1,&closer);
 require(!f.depthOrder(1.15),"withdraw stale order on head translation");
 require(look(level,"F 3 1 .5 .4 .5")==0,"similar distance");
 require(look(closer,"F 3 1 .81 .4 .5")==0,"off axis");
 require(look(beyond,"F 3 2 .5 .4 .4")==0,"never infer held depth");
 require(look(closer,"F 3 1 .5 .4 .5")==2,"restore floor order");
 f.track(10,eye,rx(-.85f),1,&closer);
 require(!f.depthOrder(10),"expire old floor estimate");
 f={};f.track(1,user,rx(-.85f),1);
 require(f.read("F 3 0",1)&&f.read("F 3 -1",1.01),"autonomous sample");
 f.track(2,user,rx(-.85f),1);
 require(f.read("F 3 5 .5 .5 .66",2)&&f.mode==5,"floor estimate");
 require(f.read("F disengage",2)&&!f.mode,"stop exploring");
 require(f.read("F 4 0",2)&&f.read("F 4 -1",2.01),"second sample");
 f.track(2.5,user+X*.3f,rx(-.85f),1);
 require(!f.read("F 4 5 .5 .5 .66",2.5),"head moved away");
 f.track(3,user,rx(-.85f),1);
 require(f.read("F 7 0",3)&&f.read("F 7 -1",3.01),"third sample");
 f.track(12,user,rx(-.85f),1);
 require(!f.read("F 7 7 .5 .5 .66",12),"expired exploration");
 for(float hz:{72.f,120.f}){
  auto& b=lab.body;
  auto step=[&](V eye,bool investigate){
   b.update(1.f/hz,{},Z,eye,box,true,false,false,nullptr,investigate);
  };
  auto prepare=[&](){
   b.reset();cue.serial++;
   for(int i=0;i<3*hz;i++)step(user,false);
  };
  prepare();bool sniff=false;
  for(int i=0;i<8*hz;i++){
   step(user,true);
   sniff|=b.actual()==Posture::Sniff;
   require(b.root({},Z).len()<=.431f,"approach budget");
  }
  float dist=b.root({},Z).z;
  require(dist>.34f&&dist<.37f&&sniff&&b.actual()==Posture::Stand,"one approach then sniff");
  prepare();
  for(int i=0;i<6*hz;i++)step({0,1.4f,.70f},true);
  require(b.root({},Z).len()<.001f,"wearer in path");
  prepare();
  for(int i=0;i<3*hz&&b.root({},Z).z<.08f;i++)step(user,true);
  float paused=b.root({},Z).z;
  require(paused>=.08f,"started moving");
  for(int i=0;i<3*hz;i++)step(user,false);
  require(abs(b.root({},Z).z-paused)<.001f&&b.actual()==Posture::Stand,"stop with attention");
  printf("explore %.0f Hz floor=%.3fm sniff=%d cancelled=%.3fm\n",hz,dist,sniff,paused);
  // Same request pair as a spoken look followed by a walk. Start lying
  // down or sitting. The first request may turn but must not translate.
  const V anchor{0,0,-.70f};
  b.reset();cue.serial++;cue.action=hz==72?Posture::Lie:Posture::Sit;
  auto& goal=sceneFocus;goal={};
  M axes{Z,Y,Z.cross(Y)};
  float clock=0;
  auto sample=[&](int id,int mode,double tm){
   goal.track(tm,eye,rx(-.58f),1,&anchor);
   string prefix="F "+to_string(id)+" ";
   require(goal.read(prefix+"0",tm)&&goal.read(prefix+"-1",tm+.01),"directed sample");
   return goal.read(prefix+to_string(mode)+" .60 .39 .5",tm+.02);
  };
  auto advance=[&](V viewer){
   clock+=1.f/hz;
   lab.animate(clock,1.f/hz,anchor,axes,viewer,M{},{},false);
   require((lab.origin-b.root(anchor,Z)).len()<.007f,"rendered dog follows root");
  };
  require(sample(5,1,1),"look at box");
  for(int k=0;k<6*hz;k++)advance(eye);
  require((b.root(anchor,Z)-anchor).len()<.001f,"looking must not walk");
  require(sample(6,8,7)&&goal.read("F disengage",7.1)&&goal.mode==8,"direct command independent of idle roaming");
  bool walking=false;
  for(int k=0;k<12*hz;k++){
   advance(eye);
   walking|=b.approachState(b.root(anchor,Z),goal.point)==2;
  }
  V final=b.root(anchor,Z),gap=final-goal.point;gap.y=0;
  require(walking&&b.approachId==6&&b.approachState(final,goal.point)==3&&abs(gap.len()-.44f)<.012f,"arrive beside box");
  require((final-anchor).len()>.8f&&final.x>.05f,"walk to object rather than sideways");
  printf("directed %.0f Hz walked=%.3fm finalGap=%.3fm\n",hz,(final-anchor).len(),gap.len());
  cue.action=Posture::Stand;
  prepare();
  for(int k=0;k<4*hz;k++)advance({0,1.4f,-1.02f});
  require(b.approachState(b.root(anchor,Z),goal.point)==4&&(b.root(anchor,Z)-anchor).len()<.001f,"blocked path");
  prepare();
  for(int k=0;k<8*hz&&(b.root(anchor,Z)-anchor).len()<.1f;k++)advance(eye);
  const V pausedAt=b.root(anchor,Z);
  require((pausedAt-anchor).len()>=.1f,"directed walk began");
  goal.reset();
  for(int k=0;k<2*hz;k++)advance(eye);
  require((pausedAt-b.root(anchor,Z)).len()<.001f&&!b.approachId,"tracking loss cancels walk");
  // Seated observer, a tall object leaning on a stand near the wall,
  // off to one side. The user turns back to watch the dog after capture.
  prepare();
  const V seated{0,1.0f,0};
  auto targetAt=[&](int id,float range,bool blur=false){
   const M aim=rx(-atan2f(seated.y,range));
   goal.track(31,seated,aim,1,&anchor);
   const string prefix="F "+to_string(id)+" ";
   require(goal.read(prefix+"0",31),"start stand sample");
   goal.track(31.3,seated,blur?ry(1.f)*aim:aim,1,&anchor);
   bool stable=goal.read(prefix+"-1",31.32);
   require(stable!=blur,"stability gate during capture");
   goal.track(35,seated,ry(1.05f),1,&anchor);
   const char* reason=nullptr;
   bool accepted=goal.read(prefix+"8 .65 .345 .5",35,&reason);
   if(!accepted)require(reason&&string(reason)==(blur?"unstable":"range"),"rejection reason");
   return accepted;
  };
  require(!targetAt(7,2.88f,true)&&!targetAt(8,4.0f),"reject panning and distant floor");
  require(targetAt(9,2.88f),"seated stand accepted");
  V ground=goal.point;ground.y=0;
  require(ground.len()>3.f&&ground.len()<3.1f&&ground.x>.8f,"use captured floor ray");
  bool stepped=false;
  for(int k=0;k<16*hz;k++){
   advance(seated);
   stepped|=b.approachState(b.root(anchor,Z),goal.point)==2;
  }
  final=b.root(anchor,Z);
  require(stepped&&b.approachState(final,goal.point)==3&&abs((ground-final).len()-.44f)<.012f,"standing beside tall target");
  printf("seated %.0f Hz range=%.3fm walked=%.3fm gap=%.3fm\n",hz,ground.len(),(final-anchor).len(),(ground-final).len());
  goal.reset();prepare();
  const V standing{0,1.52f,0};
  // Target near the edge of the old reach limit, still within this room.
  auto aim=ry(-.84f)*rx(-atan2f(standing.y,3.20f));
  goal.track(51,standing,aim,1,&anchor);
  require(goal.read("F 10 0",51)&&goal.read("F 10 -1",51.01)&&goal.read("F 10 8 .5 .35 .5",51.02),"second tall target");
  for(int k=0;k<16*hz;k++)advance(standing);
  final=b.root(anchor,Z);
  require((final-anchor).len()>2.10f&&b.approachState(final,goal.point)==3,"longer directed walk");
  printf("standing %.0f Hz walked=%.3fm\n",hz,(final-anchor).len());
  goal.reset();
 }
}

void testFocus(){
 readRig();cue={};attention.forget();sceneFocus={};
 V eye{0,1.52f,.76f};M axes{Z,Y,Z.cross(Y)};
 sceneFocus.track(1,eye,rx(-.85f),1);
 require(sceneFocus.read("F 1 0",1)&&sceneFocus.read("F 1 -1",1.01),"sample");
 sceneFocus.track(1.1,eye,ry(1.f),1);
 require(sceneFocus.read("F 1 1 .8 .49 .66",1.1),"floor location");
 V box=sceneFocus.point;
 require(box.x>0&&box.y>.05f&&box.y<.5f&&box.z<0,"box below and to the right");
 require(!sceneFocus.read("F 1 4 .5 .5 .5",1.1),"replayed frame");
 sceneFocus.read("F 2 0",1.1);sceneFocus.track(1.2,eye,M{},1);
 require(!sceneFocus.read("F 2 -1",1.2),"motion blur");
 sceneFocus.reset();require(!sceneFocus.mode&&!sceneFocus.read("F 2 2 .5 .5 .5",1.2),"loss of tracking");
 auto tick=[&](int i,V user,float hz=120.f){
  lab.animate(i/hz,1.f/hz,{},axes,user,M{},{},false);
 };
 for(float hz:{72.f,120.f}){
  for(int side:{-1,1}){
   lab.body.reset();lab.visible=false;cue.serial++;cue.action=0;
   sceneFocus={};for(int i=0;i<300;i++)tick(i,eye,hz);
   int ticks=0,plants=0,swings=0;float drift=0,lift=0,stretch=0;
   array<V,4> planted{};
   bool held[4]{};
   sceneFocus.track(1,eye,M{},1);
   require(sceneFocus.read("F 10 0",1)&&sceneFocus.read("F 10 -1",1.01),"tv sample");
   require(sceneFocus.read(side>0?"F 10 4 .52 .5 .5":"F 10 4 .48 .5 .5",1.01),"tv target");
   const V screen=sceneFocus.point;
   for(int k=0;k<7*hz;k++){
    tick(k,eye+X*(.15f*sinf(k/hz)),hz);
    const auto& pivot=lab.body.pivot;
    require(lab.body.root({},Z).len()<.0001f,"unwanted travel");
    if(!pivot.active())continue;
    ticks++;
    require(lab.body.sit==0&&lab.body.lie==0,"turn while sitting");
    int n=0;
    for(int id:{6,10,37,43}){
     const bool swing=((n==0||n==3)?0:1)==pivot.pair();
     V paw=lab.origin+lab.basis*(lab.world[id].t*lab.scale);
     require(isfinite(paw.len()),"invalid IK");
     if(!swing){
      if(!held[n]){planted[n]=paw;plants++;}
      if(pivot.phase()<pivot.steps-.35f)drift=max(drift,(paw-planted[n]).len());
     }else{
      swings++;
      lift=max(lift,(lab.world[id].t.y-lab.feet.neutral[n].t.y)*lab.scale);
     }
     held[n++]=!swing;
     for(int j=id-2;j<=id;j++)stretch=max(stretch,abs((lab.world[j].t-lab.world[j-1].t).len()-(lab.sit[j].t-lab.sit[j-1].t).len())*lab.scale);
    }
   }
   printf("turn %.0f Hz side=%d pivotFrames=%d plants=%d lift=%.2fmm plantedDrift=%.3fmm stretch=%.4fmm facing=%.3f\n",hz,side,ticks,plants,lift*1000,drift*1000,stretch*1000,lab.basis.z.dot(V{screen.x,0,screen.z}.unit()));fflush(stdout);
   require(ticks>hz&&plants>=16&&swings>0&&lift>.025f&&drift<.003f&&stretch<.0002f,"pivot feet");
   require(lab.basis.z.dot(V{screen.x,0,screen.z}.unit())>.99f&&lab.body.actual()==0,"facing screen after sitting");
   require(lab.looking==2&&lab.aim.z>0&&abs(atan2f(lab.aim.x,lab.aim.z))<.45f,"eyes towards screen");
   sceneFocus.clear();
   for(int k=0;k<7*hz;k++)tick(k,eye,hz);
   require(lab.basis.z.z>.99f&&lab.body.actual()==0&&!lab.looking,"return to viewer");
  }
 }
 sceneFocus.mode=1;sceneFocus.point=box;
 for(int k=0;k<840;k++)tick(k,eye);
 require(lab.looking==1&&lab.tilt<0&&lab.basis.z.x>.36f,"looking down at box");
 sceneFocus.clear();cue.action=6;cue.serial++;
 V user{1.13f,1.62f,.32f};
 for(int k=0;k<1100;k++)tick(k,user);
 V delta=user-lab.body.root({},Z);delta.y=0;
 require(lab.body.actual()==9&&abs(delta.len()-.54f)<.01f,"recall arrival");
 puts("scene targeting, neck, eyes, step turns and recall OK");
 lab=Labrador{};sceneFocus={};cue={};
}

int main(){
 MeshLibrary library;
 vector<V> vertices[int(Part::Count)];
 for(int i=0;i<int(Part::Count);i++){
  auto span=shapes[i];
  vector<bool> seen(library.verts.size());
  for(unsigned k=span.start;k<span.start+span.count;k++){
   auto idx=library.indices.at(k);
   V p=library.verts.at(idx).point;
   if(!isfinite(p.x+p.y+p.z))return 1;
   if(!seen[idx])vertices[i].push_back(p);
   seen[idx]=true;
  }
 }
 // Projection extrema of every triangle occur at vertices. Reproduce the
 // vertex shader's bend before projecting. A positive gap proves separation.
 auto support=[&](const Ball& b,V n){
  float offset=n.dot(b.p),best=-1e9f;
  V a{n.dot(b.x),n.dot(b.y),n.dot(b.z)};
  float bend=a.x*b.bendX+a.y*b.bendY;
  for(V p:vertices[int(b.mesh)])best=max(best,p.dot(a)+bend*p.z*p.z);
  return offset+best;
 };
 Optical optical;
 float proxy=1e9f,verified=1e9f;
 int poses=0,failures=0;
 for(float t:{.06f,.83f,1.9f,3.8f,4.27f,5.92f,7.44f,9.1f})
 for(int yaw=-4;yaw<=4;yaw++)for(int pitch=0;pitch<=6;pitch++)
 for(int mood=-1;mood<=1;mood++)for(int pet=0;pet<2;pet++){
  Dog d;
  d.turn=yaw*1.23f/4;d.pitch=-.34f+pitch*.3f;
  d.pet=pet; d.side=yaw<0?-1:1;
  cue.mood=mood;cue.jaw=cue.tip=(mood+1)*.5f;cue.round=1-cue.jaw;
  balls.clear();
  d.update(t,0,{},M{},{1,1,0},M{},{},optical,false);
  if(!isfinite(d.gap)||d.firstBody>=d.afterBody||d.firstHead>=d.afterHead)return 1;
  ++poses;
  proxy=min(proxy,d.gap);
  // Exclude the deliberately joined throat and collar. Each head piece
  // needs at least one plane separating it from the entire body and legs.
  const V axes[]={{.72,.69,0},{.5,.87,0},{.87,.5,0},{.64,.77,.25},{.64,.77,-.25},{.28,.96,0},{.97,.25,0},X,Y};
  float limits[size(axes)]={};
  size_t cached=0;
  for(size_t h=d.firstHead;h<d.afterHead;h++){
   float best=-1e9f;
   for(size_t k=0;k<size(axes)&&best<=.0001f;k++){
    V axis=axes[k].unit();
    if(k>=cached){
     float limit=-1e9f;
     for(size_t i=d.firstBody;i<d.afterBody;i++)limit=max(limit,support(balls[i],axis));
     limits[k]=limit;cached++;
    }
    best=max(best,-support(balls[h],axis*(-1))-limits[k]);
   }
   if(best<=0){
    // Concave silhouette at the shoulders. Try pairwise separation when there
    // is no single plane separating this piece from every body part at once.
    best=1e9f;
    const auto& a=balls[h];
    for(size_t i=d.firstBody;i<d.afterBody;i++){
     const auto& b=balls[i];
     float split=-1e9f;
     auto check=[&](V n){
      if(n.len()<.0001f||split>.0001f)return;
      n=n.unit(); if((a.p-b.p).dot(n)<0)n=n*(-1);
      split=max(split,-support(a,n*(-1))-support(b,n));
     };
     check(a.p-b.p);
     for(auto q:axes)check(q);
     for(auto x:{a.x,a.y,a.z}){
      check(x);
      for(auto y:{b.x,b.y,b.z}){check(y);check(x.cross(y));}
     }
     if(split<=0&&failures++<4)printf("no proof t=%g yaw=%d pitch=%d pet=%d part=%zu vs %zu gap=%.4f\n",t,yaw,pitch,pet,h-d.firstHead,i-d.firstBody,split);
     best=min(best,split);
    }
   }
   verified=min(verified,best);
  }
 }
 printf("poses=%d minProxyMm=%.3f verifiedPlaneMarginMm=%.3f unproven=%d\n",poses,proxy*1000,verified*1000,failures);
 if(proxy<=0||failures||poses!=3024)return 1;
 auto look=[](int frames){
  for(int n=0;n<frames;n++)attention.look({0,0,-1},{},M{},.01f);
 };
 attention.valid=true;attention.direction=V{.4,0,-1}.unit();
 look(19);if(attention.pupil||attention.lean)return 1;
 look(19);if(attention.pupil<.8||attention.lean)return 1;
 look(32);if(attention.lean<.5)return 1;
 attention.valid=false;look(1);
 if(attention.pupil||attention.lean||attention.held)return 1;
 puts("synthetic gaze timing and reset OK");
 if(access("labrador.k10",R_OK)==0){testFocus();testTeddy();testTeddyRecovery();testExplore();}
 return 0;
}
