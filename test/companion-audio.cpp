#include <algorithm>
#include <cassert>
#include <cmath>
#include <cstdio>
using namespace std;
#include "space.hpp"

int main(){
 const V head{11,1.66f,-3},mouth=head+V{0,-1.34f,-1};
 const float quarter=acosf(-1.f)*.5f;
 auto verify=[&](M pose,V expected){
  V offset=listenerOffset(mouth,head,pose*ry(.10f),pose*ry(-.10f));
  assert((offset-expected).len()<.0001f);
  assert(abs(offset.len()-(mouth-head).len())<.0001f);
 };
 verify({},V{0,-1.34f,-1});
 // Explicit OpenXR axes. The model helper ry uses positive yaw to the right.
 verify(M{Z*(-1),Y,X},V{1,-1.34f,0}); // looking left (-X)
 verify(M{Z,Y,X*(-1)},V{-1,-1.34f,0}); // looking right (+X)
 verify(ry(2*quarter),V{0,-1.34f,1});
 verify(rx(-quarter),V{0,1,-1.34f});
 verify(rz(quarter),V{-1.34f,0,-1});
 assert((listenerOffset(mouth+X,head+X,{},{})-(mouth-head)).len()<.0001f);
 assert(abs(listenerOffset(mouth,head+X,{},{}).x+1.f)<.0001f);
 puts("Audio offsets OK: forward, left, right, behind, pitch, roll, translation, eye cant");
}
