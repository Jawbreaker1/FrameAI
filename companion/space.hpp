#pragma once
struct V {
 float x=0,y=0,z=0;
 V operator+(V v)const{return {x+v.x,y+v.y,z+v.z};}
 V operator-(V v)const{return {x-v.x,y-v.y,z-v.z};}
 V operator*(float f)const{return {x*f,y*f,z*f};}
 float dot(V v)const{return x*v.x+y*v.y+z*v.z;}
 float len()const{return sqrtf(dot(*this));}
 V unit()const{return *this*(1.f/max(.000001f,len()));}
 V cross(V v)const{return {y*v.z-z*v.y,z*v.x-x*v.z,x*v.y-y*v.x};}
};
constexpr V X{1,0,0},Y{0,1,0},Z{0,0,1};
struct M {
 V x=X,y=Y,z=Z;
 V operator*(V v)const{return x*v.x+y*v.y+z*v.z;}
 M operator*(M m)const{return {*this*m.x,*this*m.y,*this*m.z};}
 V inv(V v)const{return {x.dot(v),y.dot(v),z.dot(v)};}
};
M rx(float a){return {X,{0,cosf(a),sinf(a)},{0,-sinf(a),cosf(a)}};}
M ry(float a){return {{cosf(a),0,sinf(a)},Y,{-sinf(a),0,cosf(a)}};}
M rz(float a){return {{cosf(a),sinf(a),0},{-sinf(a),cosf(a),0},Z};}
// OpenXR and Web Audio use right +X, up +Y, forward -Z. A midpoint
// basis keeps a canted left-eye view from shifting a centred sound.
V listenerOffset(V source,V centre,M left,M right){
 V back=(left.z+right.z).unit();
 V side=(left.y+right.y).cross(back).unit();
 return M{side,back.cross(side),back}.inv(source-centre);
}
float sat(float v){return clamp(v,0.f,1.f);}
float ease(float x){x=sat(x);return x*x*(3-2*x);}
float pulse(float t,float a,float b,float c,float d){return ease((t-a)/(b-a))*ease((d-t)/(d-c));}
