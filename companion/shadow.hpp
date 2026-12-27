#pragma once
// Floor coordinates in metres, shared by both eyes. A future room estimate
// can replace the soft overhead key without moving the contact points.
struct FloorLight {
 V toward{-.19f,1,.21f};
 // Slightly stronger contrast on passthrough without widening the floor patches.
 float strength=1.20f,spread=.32f;
};

struct FloorShadows {
 float floor;
 FloorLight light;
 V slope;
 FloorShadows(float floor,FloorLight light):floor(floor),light(light){
  V d=light.toward.unit();
  slope=V{-d.x,0,-d.z}*(1.f/max(.5f,d.y));
 }
 void patch(V p,V front,float width,float depth,float alpha)const{
  alpha=sat(alpha*light.strength);
  if(alpha<.003f)return;
  p.y=floor;
  part(Part::Shadow,p,{width,1,depth},{},{Y.cross(front),Y,front},-alpha);
 }
 // Contact stays under the surface. Only the broader cast lobe moves
 // away from the light. The silhouettes soften with increasing height.
 void cast(V p,V front,float width,float depth,float alpha)const{
  float h=max(0.f,p.y-floor),blur=light.spread*h;
  patch(p+slope*h,front,width+blur,depth+blur,alpha/(1+2*h));
 }
 void dog()const{
  auto joint=[](int i){return lab.origin+lab.basis*(lab.world[i].t*lab.scale);};
  V front=lab.basis.z;
  front.y=0;front=front.len()>.001f?front.unit():Z;
  V hips=joint(2),chest=joint(21);
  cast(hips,front,.154f,.20f,.30f);
  cast((hips+chest)*.5f,front,.156f,.24f,.27f);
  cast(chest,front,.15f,.19f,.26f);
  cast(lab.face,front,.112f,.146f,.21f);
  // Lowered haunches, forelegs and tail also occlude ambient light.
  patch(hips,front,.166f,.184f,.32f*ease((.25f+floor-hips.y)/.117f));
  float low=ease((.30f+floor-chest.y)/.11f);
  patch(chest,front,.155f,.22f,.36f*low);
  patch((hips+chest)*.5f,front,.162f,.225f,.24f*low);
  // Follow the folded hocks and the actual direction of each forearm.
  for(int i:{5,9,35,41}){
   V a=joint(i),b=joint(i+1),axis=b-a;
   axis.y=0;
   float length=axis.len(),nearFloor=ease((floor+.13f-max(a.y,b.y))/.09f);
   patch((a+b)*.5f,length>.001f?axis.unit():front,.079f,.084f+length*.55f,.46f*nearFloor);
   patch(a,front,.079f,.088f,.32f*nearFloor);
  }
  for(int i:{12,14,16,18}){
   V tip=joint(i);
   patch(tip,front,.06f,.089f,.16f*ease((floor+.164f-tip.y)/.105f));
  }
  for(int i:{6,10,37,43}){
   V paw=joint(i);
   float lift=max(0.f,paw.y-floor-.024f);
   float contact=1-ease(lift/.047f);
   patch(paw+front*.011f,front,.052f,.068f,.52f*contact);
   cast(paw,front,.079f,.098f,.25f/(1+20*lift));
  }
 }
 void toy()const{
  if(teddy.state==Teddy::Hidden)return;
  float lift=max(0.f,teddy.point.y-floor-Teddy::floorY);
  float fade=1/(1+lift*lift*36);
  cast(teddy.point,teddy.front,.078f,.070f,.30f*fade);
  cast(teddy.point+teddy.frame.y*(.048f*Teddy::size),teddy.front,.058f,.060f,.18f*fade);
  for(float side:{-1.f,1.f}){
   V foot=teddy.point+teddy.frame*(V{side*.027f,-.053f,.013f}*Teddy::size);
   float gap=max(0.f,foot.y-floor-.022f*Teddy::size);
   patch(foot,teddy.front,.036f,.043f,.44f*(1-ease(gap/.035f)));
  }
 }
};
void floorShadows(bool toyDrawn,float floor,FloorLight light={}){
 FloorShadows shadows(floor,light);
 shadows.dog();
 if(toyDrawn)shadows.toy();
}
