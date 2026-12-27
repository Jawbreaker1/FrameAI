#pragma once
// Each shell is a loft of rounded cross-sections along its local X axis.
// Radii, offsets and end rolls are independent. The mesh is built once on startup.
enum class Part { Oval, Head, Ear, Trunk, Haunch, Shin, Shoe, Joint, Ring, Collar, Nose, Muzzle, Wire, Shadow, Hand, Indicator, Count };
struct Section { float x,y,z,offset=0; };
struct Vertex { V point,normal; };
struct Span { unsigned start,count; };
Span shapes[int(Part::Count)]{};
struct MeshLibrary {
 vector<Vertex> verts;
 vector<unsigned> indices;
 static float signPower(float x,float p){return copysignf(powf(abs(x),p),x);}
 void loft(Part part,int sides,float squareness,initializer_list<Section> sections,int steps=3){
  Span& draw=shapes[int(part)];draw.start=indices.size();
  int base=verts.size(),N=int(sections.size())-1,rows=N*steps;
  auto sample=[&](float t,float rad){
   t=clamp(t,0.f,float(N));
   int i=min(int(t),N-1);
   auto profile=[&](float Section::* field){
    auto v=[&](int k){return sections.begin()[clamp(k,0,N)].*field;};
    float a=v(i),b=v(i+1),u=t-i;
    auto slope=[](float d,float e){return d*e>0?2*d*e/(d+e):0.f;};
    float l=i?slope(a-v(i-1),b-a):b-a;
    float r=i+1<N?slope(b-a,v(i+2)-b):b-a;
    return a+(b-a)*u*u*(3-2*u)+u*(1-u)*((1-u)*l-u*r);
   };
   float y=signPower(cosf(rad),squareness),z=signPower(sinf(rad),squareness);
   if(part==Part::Nose)z*=1+.31f*y;
   return V{profile(&Section::x),profile(&Section::offset)+y*profile(&Section::y),z*profile(&Section::z)};
  };
  for(int j=0;j<=rows;++j)for(int k=0;k<sides;++k){
   float t=float(j)/steps,r=2.f*float(M_PI)*k/sides;
   V point=sample(t,r);
   V slope=sample(t+.02f,r)-sample(t-.02f,r);
   V across=sample(t,r+.014f)-sample(t,r-.014f);
   V normal=!j?X*(-1.f):j==rows?X:across.cross(slope).unit();
   verts.push_back({point,normal});
   if(j){
    unsigned a=base+(j-1)*sides+k,b=base+(j-1)*sides+(k+1)%sides;
    unsigned c=a+sides,d=b+sides;
    if(j>1)indices.insert(indices.end(),{a,b,c});
    if(j<rows)indices.insert(indices.end(),{b,d,c});
   }
  }
  draw.count=indices.size()-draw.start;
 }
 MeshLibrary(){
  // Unit floor patch. The material fades to zero inside the edges.
  shapes[int(Part::Shadow)]={unsigned(indices.size()),6};
  unsigned a=verts.size();
  for(V p:{V{-1,0,-1},V{-1,0,1},V{1,0,1},V{1,0,-1}})verts.push_back({p,Y});
  indices.insert(indices.end(),{a,a+1,a+2,a,a+2,a+3});
  loft(Part::Oval,24,1,{{-1,0,0},{-.966,.259,.259},{-.866,.5,.5},{-.707,.707,.707},{-.5,.866,.866},{-.259,.966,.966},{0,1,1},{.259,.966,.966},{.5,.866,.866},{.707,.707,.707},{.866,.5,.5},{.966,.259,.259},{1,0,0}},1);
  shapes[int(Part::Indicator)]=shapes[int(Part::Oval)];
  // Finger capsule. The vertex shader lengthens just the central cylinder.
  loft(Part::Hand,16,1,{{-1,0,0},{-.933,.5,.5},{-.75,.866,.866},{-.5,1,1},{.5,1,1},{.75,.866,.866},{.933,.5,.5},{1,0,0}},1);
  // One helmet surface from the occiput through the visor rim to the front of the lens.
  loft(Part::Head,72,.88,{{-1,0,0},{-.973,.24,.25},{-.88,.53,.52},{-.65,.80,.78},{-.34,.94,.93},{.04,1,1},{.31,.985,.985},{.48,.945,.95},{.63,.88,.90},{.735,.815,.83},{.82,.718,.746},{.91,.54,.572},{.96,.367,.40},{.99,.20,.205},{1,0,0}},3);
  loft(Part::Ear,36,.81,{{-1,0,0},{-.965,.54,.43},{-.79,.88,.77},{-.47,1,.965},{-.19,.97,1},{.15,.84,.945},{.55,.65,.76},{.84,.52,.52},{.96,.32,.28},{1,0,0}});
  loft(Part::Trunk,44,.86,{{-1,0,0},{-.98,.38,.35},{-.88,.79,.78},{-.71,.93,.95},{-.53,.92,.975},{-.31,.82,.862,.06},{-.15,.785,.818,.104},{.06,.87,.93,.066},{.32,1,1},{.60,.965,.977,.03},{.81,.85,.82,.10},{.94,.56,.52,.135},{1,0,0,.14}});
  loft(Part::Haunch,28,.8,{{-1,0,0},{-.93,.65,.59},{-.74,.95,.89},{-.47,1,1},{-.21,.95,.92},{.23,.76,.79},{.68,.64,.65},{.91,.54,.48},{1,0,0}},2);
  loft(Part::Shin,24,.82,{{-1,0,0},{-.98,.63,.66},{-.92,.97,.99},{-.81,1,1},{-.57,.97,.97},{.45,.78,.8},{.84,.78,.8},{.94,.71,.71},{1,0,0}},2);
  loft(Part::Shoe,32,.73,{{-1,0,0},{-.95,.59,.53},{-.78,.97,.813},{-.46,1,.93},{-.18,.93,.98,-.048},{.37,.785,1,-.21},{.72,.69,.895,-.295},{.93,.48,.60,-.32},{1,0,0,-.32}});
  loft(Part::Joint,36,1,{{-1,0,0},{-.978,.86,.86},{-.89,.971,.971},{-.69,1,1},{.68,1,1},{.846,.981,.981},{.967,.903,.903},{1,.74,.74},{1,0,0}},2);
  loft(Part::Ring,40,1,{{-1,0,0},{-1,.88,.88},{-.87,.98,.98},{-.55,1,1},{.57,1,1},{.87,.98,.98},{1,.9,.9},{1,0,0}},2);
  loft(Part::Collar,48,.85,{{-1,0,0},{-.98,.87,.87},{-.89,.97,.97},{-.62,1,1},{.5,1,1},{.92,.963,.963},{1,.89,.89},{1,0,0}},2);
  loft(Part::Nose,44,.86,{{-1,0,0},{-.85,.62,.65},{-.45,.924,.92},{.09,1,1},{.55,.88,.91},{.87,.602,.56},{1,0,0}});
  loft(Part::Muzzle,44,.85,{{-1,0,0},{-.8,.58,.58},{-.34,.947,.93},{.09,1,1},{.58,.85,.89,-.035},{.88,.59,.62,-.09},{1,0,0,-.12}});
  loft(Part::Wire,26,1,{{-1,0,0},{-.996,.85,.85},{-.96,1,1},{-.68,.96,.96},{-.21,.85,.85},{.45,.726,.726},{.77,.7,.7},{.95,.77,.77},{1,0,0}},3);
 }
};
// Normalized controls for gaze, eyelids, and independent mood. No eye tracking data leaves the process.
struct VisorControls {float x=0,y=0,blink=1,mood=0,pet=0;} visor;
