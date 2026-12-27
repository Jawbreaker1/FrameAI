#pragma once
#include <deque>

// A short, local trail of floor points. Only the overlay pilot uses this.
// Never retain a link across a tracking reset, a discontinuity or a pause.
struct FloorTrail {
 std::deque<V> path;
 V last{};
 bool following=false;
 void reset(){path.clear();last={};following=false;}
 bool update(V head,V dog,V& goal){
  head.y=dog.y=0;
  if(!path.empty()&&(head-last).len()>.38f){reset();return false;}
  last=head;
  float separation=(head-dog).len();
  if(separation<.85f){
   // The wearer can also walk past the dog. Do not retrace that approach.
   path.clear();following=false;
  }
  if(path.empty()||(head-path.back()).len()>=.12f)path.push_back(head);
  if(path.size()>48){reset();return false;}
  if(separation>1.24f)following=true;
  while(path.size()>1&&(path.front()-dog).len()<.105f)path.pop_front();
  if(!following)return true;
  V delta=path.front()-dog;
  // The existing recall clip stops 54 cm before its goal. Aim just beyond
  // the next waypoint so the dog rounds a bend before tracking the next leg.
  goal=path.front()+delta.unit()*.54f;
  return true;
 }
};
