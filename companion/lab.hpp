#pragma once
#include <map>
#include "labshader.hpp"
// The portable asset is preprocessed on the PC. No glTF parser, model inference
// or network is needed for animation on the headset.
struct Rigid {
 M r; V t;
 V point(V p)const{return t+r*p;}
 V inv(V p)const{return r.inv(p-t);}
 Rigid operator*(const Rigid& b)const{return {r*b.r,point(b.t)};}
 void write(float* f)const{
  int k=0;
  for(V v:{r.x,r.y,r.z,t}){f[k++]=v.x;f[k++]=v.y;f[k++]=v.z;f[k++]=0;}
  f[15]=1;
 }
};
M alignAxis(V a,V b){
 a=a.unit();b=b.unit();
 V v=a.cross(b);float d=1+a.dot(b);
 if(d<1e-5f){
  V axis=a.cross(abs(a.x)<.8?X:Y).unit();
  auto flip=[&](V x){return axis*(2*axis.dot(x))-x;};
  return {flip(X),flip(Y),flip(Z)};
 }
 auto rotate=[&](V x){return x+v.cross(x)+v.cross(v.cross(x))*(1/d);};
 return {rotate(X),rotate(Y),rotate(Z)};
}
#include "posture.hpp"
#include "comfort.hpp"
#include "focus.hpp"
struct ToyPose {
 V target{};
 bool held=false,teased=false,carried=false,cuddling=false,floorToy=false;
};
struct Labrador {
 Posture body;
 Comfort care;
 int actual()const{return care.actual(body);}
 TurnFeet feet;
 int looking=0;
 float interest=0;
 struct Bone { int parent; Rigid start,bind; };
 static_assert(sizeof(Bone)==100);
 struct Surface { GLuint vao=0,tex=0; unsigned count=0; };
 Surface part[3]; GLuint program=0;
 array<Bone,47> bones{};
 Rigid localEye,skull;
 array<Rigid,47> world{},sit{};
 V origin,face,aim;
 M basis;
 float weights[8]{},mood[4]{},phase=0,blink=0,pan=0,tilt=0,pet=0,rest=0;
 float scale=.392f;
 bool enabled=false,visible=false;
 GLint loc(const char* key){return glGetUniformLocation(program,key);}
 // A robust colour envelope for the muzzle, built once in bind space. Several
 // UV islands meet on narrow slivers. At 4x MSAA a sample can otherwise pick
 // up pale fur on the black nose. Combine triangles across split UV vertices.
 static void muzzleGuard(const vector<float>& vertices,const vector<unsigned short>& triangles,
                         const vector<unsigned char>& rgba){
  using Key=array<int,3>;
  using Sample=array<unsigned char,3>;
  map<Key,vector<Sample>> neighbours;
  const size_t n=vertices.size()/46;
  vector<array<float,4>> guard(n);
  auto key=[&](int i){
   const auto* v=&vertices[i*46];
   return Key{int(roundf(100000*v[0])),int(roundf(100000*v[1])),int(roundf(100000*v[2]))};
  };
  for(size_t i=0;i<n;++i){
   const auto* v=&vertices[i*46];
   guard[i][3]=ease((v[2]-.707f)/.068f)*ease((.119f-abs(v[0]))/.039f)*
      ease((v[1]-.908f)/.064f)*ease((1.197f-v[1])/.056f);
  }
  for(size_t k=0;k<triangles.size();k+=3)for(int j=0;j<3;j++){
   int a=triangles[k+j],b=triangles[k+(j+1)%3],c=triangles[k+(j+2)%3];
   if(guard[a][3]==0)continue;
   auto texel=[&](int axis,float f){
    auto uv=[&](int i){return vertices[i*46+6+axis];};
    return clamp(int(2048*(uv(a)+f*(uv(b)+uv(c)-2*uv(a)))),0,2047);
   };
   auto& samples=neighbours[key(a)];
   for(float f:{.12f,.23f,.33f}){
    auto idx=4*(texel(0,f)+2048*texel(1,f));
    samples.push_back({rgba[idx],rgba[idx+1],rgba[idx+2]});
   }
  }
  for(size_t i=0;i<n;i++)if(guard[i][3]>0){
   auto& samples=neighbours[key(i)];
   if(samples.empty()){guard[i][3]=0;continue;}
   for(int k=0;k<3;k++){
    auto mid=samples.begin()+samples.size()/2;
    nth_element(samples.begin(),mid,samples.end(),[k](const Sample& a,const Sample& b){return a[k]<b[k];});
    float s=(*mid)[k]/255.f;
    guard[i][k]=s<.04045f?s/12.92f:powf((s+.055f)/1.055f,2.4f);
   }
  }
  GLuint buffer;glGenBuffers(1,&buffer);glBindBuffer(GL_ARRAY_BUFFER,buffer);
  glBufferData(GL_ARRAY_BUFFER,guard.size()*sizeof(guard[0]),guard.data(),GL_STATIC_DRAW);
  glEnableVertexAttribArray(15);glVertexAttribPointer(15,4,GL_FLOAT,GL_FALSE,0,nullptr);
 }
 void init(const char* path){
  FILE* in=fopen(path,"rb");require(in,"missing Labrador");
  auto readData=[&](void* p,size_t bytes){require(fread(p,1,bytes,in)==bytes,"short Labrador data");};
  char magic[8];readData(magic,8);require(!memcmp(magic,"FRAMEK10",8),"wrong Labrador version");
  readData(bones.data(),sizeof bones);readData(&localEye,sizeof localEye);
  for(int i=0;i<47;i++){
   auto& b=bones[i];
   require((i==0&&b.parent==-1)||(i>0&&b.parent>=0&&b.parent<i),"invalid rig");
   sit[i]=i?sit[b.parent]*b.start:b.start;
  }
  program=glCreateProgram();
  for(auto code:{labVS,labFS}){
   GLuint sh=glCreateShader(code==labVS?GL_VERTEX_SHADER:GL_FRAGMENT_SHADER);
   glShaderSource(sh,1,&code,nullptr);glCompileShader(sh);
   GLint ok=0;glGetShaderiv(sh,GL_COMPILE_STATUS,&ok);
   if(!ok){char msg[2048];glGetShaderInfoLog(sh,sizeof msg,nullptr,msg);throw runtime_error(msg);}
   glAttachShader(program,sh);glDeleteShader(sh);
  }
  glLinkProgram(program);GLint ok=0;glGetProgramiv(program,GL_LINK_STATUS,&ok);
  if(!ok){char msg[2048];glGetProgramInfoLog(program,sizeof msg,nullptr,msg);throw runtime_error(msg);}
  for(int i=0;i<3;i++){
   auto& s=part[i];glGenVertexArrays(1,&s.vao);glBindVertexArray(s.vao);
   vector<unsigned short> idx;
   if(i<2){
    unsigned n;readData(&n,4);readData(&s.count,4);
    require(n==(i?13167u:36417u)&&s.count==(i?22554u:49609u)*3,"mesh version");
    vector<float> data(n*46);readData(data.data(),data.size()*sizeof(float));
    GLuint vb;glGenBuffers(1,&vb);glBindBuffer(GL_ARRAY_BUFFER,vb);
    glBufferData(GL_ARRAY_BUFFER,data.size()*4,data.data(),GL_STATIC_DRAW);
    unsigned at=0,k=0;
    for(unsigned size:{3,3,2,3,4,4,3,3,3,3,3,3,3,3,3}){
     glEnableVertexAttribArray(k);glVertexAttribPointer(k,size,GL_FLOAT,GL_FALSE,46*4,(void*)(size_t(at)*4));at+=size;k++;
    }
    idx.resize(s.count);readData(idx.data(),2*idx.size());
    require(*max_element(idx.begin(),idx.end())<n,"bad mesh index");
    vector<unsigned char> rgba(2048*2048*4);
    readData(rgba.data(),rgba.size());
    if(i==0){muzzleGuard(data,idx,rgba);care.support(data);}
    glGenTextures(1,&s.tex);glBindTexture(GL_TEXTURE_2D,s.tex);
    glTexImage2D(GL_TEXTURE_2D,0,GL_SRGB8_ALPHA8,2048,2048,0,GL_RGBA,GL_UNSIGNED_BYTE,rgba.data());
    glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_MAG_FILTER,GL_LINEAR);
    glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_MIN_FILTER,GL_LINEAR_MIPMAP_LINEAR);glGenerateMipmap(GL_TEXTURE_2D);
   }else{
    for(int r=0;r<40;r++)for(int x=0;x<64;x++){
     int a=r*65+x;
     for(int j:{a,a+1,a+65,a+1,a+66,a+65})idx.push_back(j);
    }
    s.count=idx.size();
   }
   GLuint ib;glGenBuffers(1,&ib);glBindBuffer(GL_ELEMENT_ARRAY_BUFFER,ib);
   glBufferData(GL_ELEMENT_ARRAY_BUFFER,idx.size()*2,idx.data(),GL_STATIC_DRAW);
  }
  body.read(readData);
  require(fgetc(in)==EOF,"unexpected Labrador data");fclose(in);
  require(glGetError()==GL_NO_ERROR,"Labrador setup");
  glBindVertexArray(vao);enabled=true;
  puts("Labrador ready: Feral Motion / FrameAI K10");
 }
 // Measured in the animated skull's local space between lip and incisors.
 V bite()const{return origin+basis*(skull.point({0,-.176f,.253f})*scale);}
 V muzzle()const{return basis*skull.r.z;}
 // Blend the mouth, social expression and attention independently each XR frame.
 bool animate(float t,float dt,V point,M axes,V eye,M view,const vector<V>& hands,bool bench,ToyPose play={},const V* walkTarget=nullptr,int selected=0){
  int hit=selected;
  if(visible&&!bench&&!hit)for(auto p:hands)if((hit=care.hit(*this,p)))break;
  if(hit==Comfort::Belly&&care.showBelly()<=.65f)hit=0;
  care.touch(!bench&&visible?hit:0,dt);
  bool contact=care.zone!=0;
  visible=true;
  if(!bench&&body.lastId!=cue.serial&&(cue.action==Posture::Walk||cue.action==Posture::Come||cue.action==Posture::Belly||cue.action==Posture::Scratch))sceneFocus.clear();
  const bool seek=!bench&&play.floorToy&&cue.action==Posture::Sniff&&
    ((cue.mic&8)||body.request==Posture::Fetch);
  if(seek&&body.lastId!=cue.serial)sceneFocus.clear();
  if(sceneFocus.mode>=5&&(contact||play.held||play.carried||play.cuddling||care.mode||
     body.lastId!=cue.serial))sceneFocus.clear();
  const bool attend=!bench&&!seek&&sceneFocus.mode&&!play.held&&!play.cuddling&&!play.carried;
  const bool screen=attend&&sceneFocus.mode==4;
  // A hand or toy can temporarily interrupt TV viewing. Do not swivel
  // the whole dog back and forth every time the owner changes.
  const int directed=attend&&sceneFocus.mode==8?sceneFocus.floorSample.id:0;
  if(!care.tick(body,dt,play.held||play.carried||seek,attend))
   body.update(dt,point,axes.x,walkTarget?*walkTarget:eye,sceneFocus.point,attend,screen,play.held||play.carried||care.mode,seek?&play.target:nullptr,directed||(attend&&sceneFocus.mode==5&&!play.floorToy),directed);
  const bool approaching=body.request==Posture::Inspect||body.perform==Posture::Inspect;
  looking=attend?(body.pivot.active()||approaching?3:screen?2:sceneFocus.mode>=5&&!directed?4:1):0;
  origin=body.root(point,axes.x)+Y*.006f;
  V front=ry(body.facing)*axes.x;
  basis={Y.cross(front),Y,front};
  array<Rigid,47> base;
  for(int i=0;i<47;i++){
   base[i]=body.sample(i,t,bones[i].start);
   if(i==1&&body.pivot.active()){
    const auto& p=body.pivot;
    float shift=p.lift();
    base[i].t=base[i].t+V{(p.pair()?1.f:-1.f)*.018f*shift,-.022f*shift,.008f*shift};
    base[i].r=rz((p.pair()?1.f:-1.f)*.022f*shift)*base[i].r;
   }
   sit[i]=i?sit[bones[i].parent]*base[i]:base[i];
  }
  V focus=attend?sceneFocus.point:eye;
  if(!attend&&body.pivot.active()&&(body.request==Posture::Walk||body.returning))
   focus=origin+ry(body.pivot.start+body.pivot.arc)*axes.x*1.25f+Y*.42f;
  if(!bench&&(play.held||seek))focus=play.target;
  if(!bench&&play.carried)
   focus=origin+front*.66f+Y*(play.cuddling?.24f+.028f*cosf(3.2f*t):.46f);
  V target=basis.inv(focus-origin)*(1/scale);
  V toward=target-sit[24].t;
  attention.look(origin+basis*(sit[24].t*scale),eye,view,dt);
  auto follow=[&](float& x,float y,float rate){x+=(y-x)*(1-expf(-dt*rate));};
  // ry() uses positive rotation toward -X. Turn back towards the viewer.
  const bool fixed=attend||seek||play.held||play.carried||body.pivot.active();
  float yaw=-atan2f(toward.x,toward.z)-(fixed?0:.23f*attention.lean);
  // A target behind the dog must not flip the neck between its two limits.
  if(body.pivot.active()&&abs(yaw)>2.35f)yaw=copysignf(abs(yaw),body.pivot.arc);
  float up=atan2f(toward.y,hypotf(toward.x,toward.z));
  float free=body.headFree*(1-ease(care.blend*1.6f));
  follow(pan,clamp(yaw,-.84f,.84f)*free,6);
  follow(tilt,clamp(up-.155f,attend?-.59f:-.41f,.84f)*free,6);
  follow(interest,attend?1.f:0.f,7);
  follow(pet,contact?1:0,contact?9:2.4f);
  float listen=cue.listen;
  int which=cue.expression;
  float power=cue.strength;
  if(bench||which==5){which=1+int(t/3.3f)%4;if(bench)power=1;}
  float levels[4]{};
  if(which>=1&&which<=4)levels[which-1]=power;
  else if(which==0){
   float interested=listen*(.62f+.2f*sinf(t*1.3f));
   levels[2]=interested;
   levels[1]=(1-interested)*sat(.30f+.48f*cue.mood+.19f*attention.contact+.33f*pulse(t,0,.4,3,5));
   levels[0]=(1-interested-levels[1])*.66f;
  }
  if(which==0&&!bench&&play.teased){
   levels[0]=levels[1]=0;levels[2]=.16f;levels[3]=.81f;
  }else if(which==0&&!bench&&play.carried){
   levels[0]=.12f;levels[1]=.84f;levels[2]=0;
  }
  if(which==0)for(float& v:levels)v*=power;
  for(int i=0;i<4;i++)follow(mood[i],levels[i]*(1-pet)+(i==1?pet:0.f),8);
  float c=mood[0],h=mood[1],d=mood[2],a=mood[3];
  phase=fmodf(phase+dt*6.2831853f*(.73f+.99f*h-.36f*c-.25f*d+.1f*a),6.2831853f);
  float roll=-.264f*d+.082f*h+.102f*a+.017f*c*sinf(1.37f*t)-.235f*care.pressure[Comfort::Head]+.08f*care.pressure[Comfort::Back];
  roll+=.065f*care.scratchSide(Comfort::Head)+.027f*care.scratchSide(Comfort::Back);
  if(!bench&&play.cuddling)roll+=.22f*sinf(t*3.1f);
  float pitch=.067f*c-.073f*h+.143f*a-.05f*d+.13f*care.pressure[Comfort::Head]+.06f*care.pressure[Comfort::Belly];
  pitch+=.051f*care.scratch(Comfort::Head)+.027f*care.scratch(Comfort::Belly);
  float smile=h-.31f*d-.56f*a;
  follow(rest,cue.jaw>.022f?1:0,cue.jaw>.022f?60:4);
  float open=sat(cue.jaw+(1-rest)*(.54f*h+.292f*a)), round=cue.round;
  if(!bench&&play.carried){open=.32f;round=0;}
  weights[0]=smile*(1-.35f*round)*(.64f+.36f*ease(open/.15f));
  weights[1]=round;weights[2]=.75f*h-.42f*c+.18f*listen;weights[3]=1-ease((open-.015f)/.155f);
  weights[4]=h;weights[5]=d;weights[6]=a;weights[7]=a*ease((open-.015f)/.195f);
  blink=max(max(pet*.76f,.9f*care.pressure[Comfort::Head]),sat(1-abs(fmodf(t,4.36f)-3.72f)/.098f));
  constexpr float drops[]={.89,.79,.74,.46,.15,.035,-.09,-.18};
  for(int i=0;i<47;i++){
   auto& b=bones[i];Rigid m=base[i];
   if(i==23)m.r=m.r*ry(.23f*roll);
   if(i==24)m.r=m.r*ry(.77f*roll)*rx(-pitch)*rz(-.093f*d);
   if(i>=25&&i<=28){
    float s=i<27?1:-1,lift=s<0?d:0,low=s>0?d:0;
    float u=(fmodf(t+(s>0?1.18f:0),3.3f)-.46f)/.12f;
    float twitch=expf(-u*u),bounce=sinf(phase*2+s*.46f);
    float tension=(.095f+.28f*lift+.055f*h-.078f*c)*twitch;
    tension+=.13f*max(0.f,s*care.scratchSide(Comfort::Head));
    if(i%2){
     float out=.20f*interest+.085f*listen+.33f*h+.55f*lift+.045f*low+.24f*a-.045f*c;
     m.r=m.r*rz(s*(out+tension+.1f*h*bounce+.034f*sinf(2.4f*t+s)))*
         rx(.28f*h+.27f*lift-.32f*low-1.10f*a-.12f*c+.1f*h*bounce+.09f*twitch);
     m.t.z+=.011f*h+.014f*lift-.009f*c-.010f*a+.007f*tension;
    }else m.r=m.r*rz(s*(-.29f*h-.28f*lift+.16f*a+.185f*h*sinf(2*phase+s*.46f-1.1f)+.14f*twitch))*
       rx(-.32f*h-.28f*lift+.20f*a+(.028f+.088f*h+.055f*lift)*sinf(phase-.9f+s*.7f)+.22f*twitch);
   }
   if(i==29)m.r=m.r*rx(.143f-.515f*open-.012f*smile*ease(open/.16f));
   if(i==30){
    m.t.y+=-.025f+.026f*ease((open-.06f)/.39f)-.033f*a;
    m.r=m.r*rx(open*((play.carried?0.f:.23f*cue.tip)-.08f*round));
   }
   if(i==31||i==32){
    m.t.x+=(m.t.x>0?1:-1)*(.006f*smile-.009f*round);
    m.t.y+=-.006f*smile+.007f*round;
    m.t.z+=(.008f*smile+.008f*a)*ease((open-.01f)/.18f)+.003f*open;
   }
   world[i]=i?world[b.parent]*m:m;
   if(i>=22&&i<=24){
    float portion=i==22?.19f:i==23?.34f:.47f;
    float wave=.012f*Comfort::breathing(t)+.013f*cue.jaw;
    float current=pan*(i==22?.19f:i==23?.53f:1.f);
    world[i].r=ry(current)*rx(-(tilt+wave)*portion)*ry(portion*pan-current)*world[i].r;
   }
   if(i>=11&&i<19){
    float u=(i-11)/7.f,wag=phase-u*.96f;
    float flick=sinf(3*t-u)*powf(.5f+.5f*sinf(2.1f*t-u*.3f),5);
    float swing=(1-c-h-d-a)*(.34f+.17f*u+.2f*sinf(wag))+
     c*(.58f+.28f*u+.14f*sinf(wag))+h*(.97f+.28f*u)*sinf(wag)+
     d*(-.49f-.26f*u+.52f*flick+.105f*sinf(wag))+a*(.06f+.055f*sinf(wag)+.018f*sinf(5*t));
    float down=drops[i-11]*(1-.96f*h-.89f*a-.41f*d)+c*(.018f-.08f*u)+
     h*(-.035f-.55f*u+.125f*cosf(2*wag))+d*(-.13f*u-.19f*flick)+a*(-.30f-.26f*u);
    swing*=1-.76f*care.pressure[Comfort::Tail];
    swing+=.27f*care.pressure[Comfort::Rump]*sinf(wag*2);
    V dir{sinf(swing)*cosf(down),-sinf(down),-cosf(swing)*cosf(down)};
    world[i].r=alignAxis(sit[i].r.y,dir)*sit[i].r;
   }
  }
  feet.place(world,body.pivot);
  care.shape(world,t,scale);
  care.ground(*this,point.y);
  target=basis.inv(focus-origin)*(1/scale);
  skull=world[24]*localEye;
  face=origin+basis*(skull.point({0,0,.10f})*scale);
  aim=skull.inv(target);
  if(!fixed)aim.x+=attention.pupil*.34f*max(.5f,aim.len());
  else if(body.pivot.active()&&aim.z<0)aim.x=-copysignf(max(abs(aim.x),.3f),body.pivot.arc);
  return contact;
 }
 void draw(V eye,M view,array<float,4> fr){
  if(!enabled||!visible)return;
  glUseProgram(program);
  float palette[47*16],head[16];
  for(int i=0;i<47;i++)(world[i]*bones[i].bind).write(palette+i*16);
  skull.write(head);
  glUniformMatrix4fv(loc("skin[0]"),47,GL_FALSE,palette);
  glUniformMatrix4fv(loc("head"),1,GL_FALSE,head);
  glUniform1fv(loc("shape[0]"),8,weights);glUniform4fv(loc("feeling"),1,mood);
  glUniform1f(loc("blink"),blink);glUniform3fv(loc("aim"),1,&aim.x);
  glUniform3fv(loc("origin"),1,&origin.x);glUniform3fv(loc("eye"),1,&eye.x);
  M scaled{basis.x*scale,basis.y*scale,basis.z*scale};
  glUniformMatrix3fv(loc("basis"),1,GL_FALSE,&scaled.x.x);
  glUniformMatrix3fv(loc("view"),1,GL_FALSE,&view.x.x);
  glUniform4fv(loc("fr"),1,fr.data());glUniform1i(loc("coat"),0);
  glActiveTexture(GL_TEXTURE0);
  for(int i=0;i<4;i++){
   const auto& s=part[min(i,2)];
   if(i<2)glBindTexture(GL_TEXTURE_2D,s.tex);
   glBindVertexArray(s.vao);glUniform1i(loc("part"),i);
   glDrawElements(GL_TRIANGLES,s.count,GL_UNSIGNED_SHORT,nullptr);
  }
  glBindVertexArray(vao);glUseProgram(prog);
 }
} lab;
