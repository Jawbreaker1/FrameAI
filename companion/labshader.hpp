#pragma once
// The same eight bind-space shapes as the private Windows fitting study.
static const char* labVS=R"GLSL(#version 330 core
layout(location=0) in vec3 p;
layout(location=1) in vec3 n;
layout(location=2) in vec2 st;
layout(location=3) in vec3 tint;
layout(location=4) in vec4 joints;
layout(location=5) in vec4 weights;
layout(location=6) in vec3 cheek;
layout(location=7) in vec3 delta[8];
layout(location=15) in vec4 muzzle;
centroid out vec4 envelope;
uniform mat4 skin[47];
uniform float shape[8];
uniform vec3 origin, eye;
uniform mat3 basis,view;
uniform vec4 fr;
uniform int part;
uniform mat4 head;
uniform vec3 aim;
uniform vec4 feeling;
uniform float blink;
out vec3 normal,paint,patchInfo,sight;
centroid out vec2 uv;
out vec3 iris;
void main(){
 vec3 pos;
 envelope=part==0?muzzle:vec4(0);
 normal=vec3(0,1,0);paint=vec3(1);patchInfo=vec3(0);uv=vec2(0);iris=vec3(0);
 if(part<2){
   ivec4 j=ivec4(joints);
   mat4 bone=skin[j.x]*weights.x+skin[j.y]*weights.y+skin[j.z]*weights.z+skin[j.w]*weights.w;
   vec3 q=p;
   for(int k=0;k<8;k++)q+=delta[k]*shape[k];
   pos=(bone*vec4(q,1)).xyz;
   normal=basis*mat3(bone)*n;paint=tint;uv=st;patchInfo=cheek;
 }else{
   // A curved cornea with two continuously moving lids, anchored to the skull.
   float side=part==2?-1.:1.;
   vec3 center=vec3(side<0.?-.059:.076,-.001,side<0.?.199:.179);
   float nx=.43*side,nz=sqrt(1.-nx*nx);
   vec3 dir=aim-center+vec3(nx,0,nz)*.033;
   float yaw=clamp(atan(dir.x,max(.16,dir.z)),-.45,.45);
   float pitch=clamp(atan(dir.y,max(.16,length(dir.xz))),-.45,.45);
   float u=float(gl_VertexID%65)/32.-1., f=(float(gl_VertexID/65)-4.)/32.;
   float h=.0158*pow(max(0.,1.-u*u),.7), x=u*.0295;
   float c=feeling.x,g=feeling.y,d=feeling.z,a=feeling.w;
   float high=side<0.?d:0.,lowSide=side>0.?d:0.;
   float slant=side*u*(.0017+.011*a+.005*lowSide-.004*g-.004*high);
   float seam=slant+h*(-.16+.42*g-.32*c);
   float top=mix(h*(.99-.41*c-.04*g+.31*high-.71*lowSide-.67*a)+slant,seam,blink);
   float low=mix(-h*(.9-.12*c-.51*g+.11*high-.14*lowSide-.16*a)+slant,seam,blink);
   float t=clamp(f,0.,1.),l=abs(f-t)*8.;
   float y=mix(low,top,t)+(f-t)*8.*(.006+abs(f<0.?-h-low:h-top));
   float z=-(x*x+y*y)*11.5+.0006-l*l*.0045-pow(abs(u),6.)*.003;
   pos=(head*vec4(center+vec3(x*nz+z*nx,y,-x*nx+z*nz),1)).xyz;
   uv=vec2(x-.033*sin(yaw)*cos(pitch),y-.033*sin(pitch));
   iris=vec3(f,y,(.23+.77*smoothstep(0.,.01,top-y))*(1.-smoothstep(.63,.97,abs(u))));
 }
 vec3 world=origin+basis*pos;
 sight=eye-world;
 vec3 v=transpose(view)*(-sight);
 gl_Position=vec4((2.*v.x+(fr.x+fr.y)*v.z)/(fr.y-fr.x),(2.*v.y+(fr.z+fr.w)*v.z)/(fr.w-fr.z),-1.002*v.z-.06006,-v.z);
})GLSL";
static const char* labFS=R"GLSL(#version 330 core
in vec3 normal,paint,patchInfo,sight;
centroid in vec2 uv;
centroid in vec4 envelope;
in vec3 iris;
uniform sampler2D coat;
uniform int part;
uniform float blink;
uniform vec4 feeling;
out vec4 color;
float bell(float x){return exp(-x*x);}
void main(){
 if(part>=2){
   if(iris.x<0.||iris.x>1.||blink>=.999){
     float f=smoothstep(.02,.10,abs(iris.x-clamp(iris.x,0.,1.)));
     color=vec4(vec3(.004,.001,.001)+vec3(.071,.023,.009)*f,1);
   }else{
     float d=length(uv)/.021, ang=atan(uv.y,uv.x);
     float shine=bell(length(uv+vec2(.0061,-.0062))/.00184)+.38*bell(length(uv-vec2(.006,.002))/.0012);
     float radius=.625+.055*feeling.y-.15*feeling.w;
     float ring=(.41-.28*uv.y/.016+.05*sin(47.*ang+12.*d)+.035*cos(81.*ang))*(1.-smoothstep(.83,1.,d))*smoothstep(radius,radius+.085,d);
     float white=.052*smoothstep(.98,1.24,d);
     color=vec4(iris.z*(vec3(.003,.002,.0015)+vec3(.405,.16,.036)*ring+vec3(1,.86,.7)*white)+shine,1);
   }
   return;
 }
 vec3 tex=texture(coat,uv).rgb;
 // Limit only outliers on the muzzle. Retain the artist's pores and whisker marks.
 if(envelope.w>0.){
   vec3 robust=min(tex,envelope.rgb*1.64+.001);
   tex=mix(tex,robust,envelope.w);
 }
 float f=smoothstep(-.032,.105,-patchInfo.x+.32*patchInfo.y);
 vec3 fur=mix(vec3(.64,.305,.123),vec3(.87,.615,.39),f);
 vec3 albedo=mix(tex,fur,patchInfo.z)*paint;
 vec3 N=normalize(normal),V=normalize(sight);
 if(!gl_FrontFacing&&patchInfo.z<.5)N=-N;
 vec3 key=normalize(vec3(-.54,.81,.62)),rim=normalize(vec3(.5,.8,-.72));
 vec3 base=mix(vec3(.45,.36,.29),vec3(.56,.60,.69),N.y*.5+.5);
 vec3 light=base+vec3(.67,.62,.56)*max(0.,dot(N,key))+vec3(.58,.42,.3)*max(0.,dot(N,rim));
 float spec=pow(max(0.,dot(normalize(key+V),N)),part==1?28.:14.);
 color=vec4(albedo*light+vec3(spec*(part==1?.024:.009)),1);
})GLSL";
