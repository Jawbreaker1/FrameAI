#pragma once
// Stylized layered materials. All mixing is linear, with final sRGB conversion by GL.
static const char* surface=R"GLSL(#version 330 core
in vec3 norm,look,localPos;
flat in vec4 paint;
out vec4 frag;
uniform vec4 expression;
uniform float stroked;
float mask(float v,float edge){ float aa=max(.001,fwidth(v));return smoothstep(edge-aa,edge+aa,v); }
float strip(float x,float at,float w){return 1.-mask(abs(x-at),w);}
float circle(vec2 q,float r){return 1.-mask(length(q),r);}
vec3 eyes(vec2 p,vec3 glass){
 float side=sign(p.x);
 // The entire LED sits on the same curved shell as the glass. No intersecting disks.
 vec2 q=(p-vec2(side*.367,.19)-expression.xy*.31)/vec2(.197,.266);
 float mood=expression.w;
 float smile=max(mood,stroked);
 float blink=expression.z;
 float x=q.x*side;
 float tilt=min(mood,0.)*(-.50)*x;
 float mid=.075+tilt;
 float top=mid+blink*mix(1.05,.22,max(0.,-mood));
 float bottom=mid-blink*mix(1.13,.205+.42*x*x,max(0.,smile));
 float wr=max(.018,fwidth(q.y));
 float lids=(1.-smoothstep(top-wr,top+wr,q.y))*smoothstep(bottom-wr,bottom+wr,q.y);
 float arc=strip(q.y,.28-.48*x*x,.115)*(1.-mask(abs(x),.87));
 float r=length(q);
 float visible=circle(q,1.)*lids;
 vec3 iris=mix(vec3(.018,.39,.52),vec3(.18,1.,.83),clamp(.5-.6*q.y,0.,1.));
 iris*=.84+.16*strip(r,.82,.16);
 iris=mix(iris,vec3(.30,1.,.968),strip(r,.899,.058));
 vec2 pupil=q-vec2(.0,.048)-expression.xy*vec2(4.44,3.54);
 iris=mix(iris,vec3(.001,.006,.013),circle(pupil/vec2(.985,1.085),.49+.083*max(0.,mood)));
 iris+=vec3(.62,.95,1.)*circle(pupil-vec2(-.194,.235),.16);
 iris+=vec3(.39,.89,.98)*circle(pupil-vec2(.199,-.177),.064);
 vec3 c=mix(glass,iris,visible);
 c+=vec3(.003,.051,.056)*exp(-r*r*1.3)*blink;
 c=mix(c,mix(glass,vec3(.14,1.,.89),arc),smoothstep(.32,.68,stroked));
 // Small amber cheek pixels, with a quiet pulse of colour when smiling.
 vec2 cheek=(vec2(abs(p.x),p.y)-vec2(.534,-.158))/vec2(.027,.047);
 float blush=0.;
 for(int i=-1;i<=1;i++)blush+=circle(cheek-vec2(float(i)*2.12,float(i)*.26)+vec2(cheek.y*.33,0.),.72);
 return mix(c,vec3(1.,.244,.044)*(.54+.28*smile),min(blush,1.));
}
void main(){
 vec3 n=normalize(norm),v=normalize(look);
 vec3 p=localPos;
 float m=paint.a;
 if(m< -1.5){frag=m< -2.5?vec4(0.):vec4(paint.rgb,1.);return;}
 if(m<0.){
   float alpha=-m*pow(max(0.,1.-dot(p.xz,p.xz)),1.6);
   frag=vec4(0.,0.,0.,alpha);return;
 }
 vec3 l=normalize(vec3(-.44,.93,.49)+v*.45);
 vec3 h=normalize(l+v);
 float nh=max(0.,dot(n,h)),nv=clamp(dot(n,v),0.,1.);
 float fres=pow(1.-nv,4.);
 vec3 r=reflect(-v,n);
 float key=max(0.,dot(n,l));
 float sky=smoothstep(-.92,1.,n.y);
 vec3 illumination=mix(vec3(.184,.158,.149),vec3(.55,.592,.645),sky)+vec3(.51,.449,.372)*key;
 illumination+=vec3(.088,.063,.029)*pow(max(0.,dot(n,normalize(vec3(1.,-.12,-.48)))),2.);
 float soft=pow(nh,38.);
 float sharp=pow(nh,144.);
 float streak=smoothstep(.6,.95,r.y)*(.24+.76*smoothstep(-.65,.3,r.z));
 float rim=.55*pow(max(0.,dot(n,normalize(vec3(.35,.8,-.81)))),4.)+.45*fres;
 vec3 a=pow(paint.rgb,vec3(2.2));
 vec3 satin=a*illumination+.047*soft+.023*sharp+.046*streak+vec3(.125,.152,.19)*rim;
 vec3 rubber=a*illumination+.008*soft+.012*rim;
 vec3 metal=a*(.22+.78*sky+key*.39)+(.105+.17*sky)*streak+.09*sharp+.058*rim;
 vec3 black=vec3(.007,.012,.02)*illumination+.008*soft+.02*rim;
 vec3 orange=vec3(.98,.255,.035)*illumination+.12*soft+.07*streak;
 vec3 c=satin;
 if(m==1.)c=a;
 if(m==2.){
  float t=p.x;
  vec3 glass=vec3(.002,.006,.014)+vec3(.007,.019,.027)*smoothstep(-.44,.75,p.y)
    +vec3(.092,.115,.14)*pow(fres,.63)+.059*streak+.027*soft+.041*sharp;
  glass+=vec3(.025,.038,.045)*smoothstep(.28,.92,p.y-.16*p.z);
  vec3 lip=vec3(.084,.117,.148)*illumination+.205*streak+.11*soft+.072*rim;
  c=mix(c,black,strip(t,-.344,.011));
  c=mix(c,black,mask(t,.601));
  c=mix(c,lip,mask(t,.64));
  c=mix(c,black,mask(t,.688));
  c=mix(c,eyes(p.zy,glass),mask(t,.716));
  if(t>.18&&p.y>.76){
    vec2 badge=vec2(p.z*1.4,p.x-.49);
    c=mix(c,black,circle(badge,.082));
    c=mix(c,vec3(.03,.864,.82),circle(badge,.049));
  }
  if(t<-.5){
    vec2 vent=vec2(p.z,p.y+.065);
    float ventilation=strip(vent.y,.0,.024)+strip(vent.y,.093,.024)+strip(vent.y,-.093,.024);
    c=mix(c,black,min(1.,ventilation)*circle(vent,.318));
  }
 }
 if(m==3.)c=rubber;
 if(m==4.)c=metal;
 if(m==5.){ // bronze ear pad inlaid into the tapered outer ear
   c=rubber+.011*streak;
   float pad=p.y+.15*p.x;
   float inner=mask(pad,.605);
   c=mix(c,vec3(.066,.094,.12)*illumination+.03*streak,mask(pad,.486));
   c=mix(c,black,mask(pad,.556));
   vec3 cloth=mix(vec3(.57,.125,.02),vec3(1.,.411,.09),smoothstep(-.6,.64,p.x))*illumination;
   cloth*=.93+.07*cos(52.*p.x)*smoothstep(-.52,.05,p.x);
   c=mix(c,cloth,inner);
 }
 if(m==6.){
   float cap=p.x;
   float rad=length(p.yz);
   c=mix(black,metal,mask(cap,.57));
   c=mix(c,black,mask(cap,.78));
   c=mix(c,metal,mask(cap,.94));
   c=mix(c,vec3(.785,.761,.707)*illumination+.065*streak,strip(rad,.64,.19)*mask(cap,.87));
   c=mix(c,black,strip(rad,.75,.03)*mask(cap,.92));
   c=mix(c,orange,circle(p.yz,.38)*mask(cap,.92));
   c=mix(c,black,circle(p.yz,.245)*mask(cap,.92));
   c=mix(c,vec3(.07,.111,.14),strip(rad,.443,.026)*mask(cap,.9));
 }
 if(m==7.){
   float u=p.x-.15*p.y;
   c*=.81+.19*smoothstep(-.4,.62,p.y);
   float joint=mask(u,-.428)*(1.-mask(u,-.186));
   c=mix(c,black,joint);
   c=mix(c,vec3(.063,.075,.09)*illumination,strip(u,-.302,.069));
   c=mix(c,black,strip(u,.692,.012));
   c=mix(c,orange,strip(u,.605,.037));
   c=mix(c,black,strip(u,-.757,.009));
   if(p.y>.6){
     float d=length(vec2((p.x-.175)*1.5,p.z));
     c=mix(c,black,strip(d,.254,.024));
     c=mix(c,vec3(.09,.158,.17)*illumination,mask(.22-d,0.));
     c=mix(c,vec3(.06,.9,.81),strip(d,.145,.024));
   }
 }
 if(m==8.){
   c=mix(satin,black,strip(p.x,.64,.035));
   c=mix(c,orange,strip(p.x,.46,.082));
 }
 if(m==9.){
   c=mix(satin,black,1.-mask(p.y,-.42));
   c=mix(c,rubber*.8,1.-mask(p.y,-.62));
   c=mix(c,black,strip(p.y,-.265,.028));
   if(p.x>.14&&p.y>-.36){
    float toe=abs(p.z)-.306;
    c=mix(c,black,strip(toe,.0,.025)*mask(p.x,.49));
   }
 }
 if(m==10.){
   c=rubber+.021*soft;
   float nostril=length(vec2((abs(p.z)-.47)*.98,p.y+.015+.41*(abs(p.z)-.47)));
   c=mix(c,vec3(.001,.002,.003),circle(vec2(nostril,0.),.175)*mask(p.x,.38));
 }
 if(m==11.)c=mix(satin,black,strip(p.x,.76,.045)+strip(p.x,-.77,.045));
 if(m==12.)c=mix(rubber,metal,strip(p.x,-.42,.022)+strip(p.x,.55,.022));
 if(m==13.){ // Matte brushed plush with a soft rim and subtle fabric nap.
   float weave=sin(92.*p.x+8.*sin(18.*p.y))*sin(84.*p.y+11.*p.z);
   float weight=1.-smoothstep(.028,.12,length(fwidth(p)));
   c=a*(illumination+.17*rim+.048*weight*weave)+.011*soft;
 }
 frag=vec4(c,1.);
}
)GLSL";
