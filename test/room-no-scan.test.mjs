// Synthetic geometry only. All positions share one level, +Y up, in metres.
// No device input, object detector, persistent room map or rendering.
import test from 'node:test';
import assert from 'node:assert/strict';

function floorHit([x,y,z],[dx,dy,dz]){
  if(y<=0 || dy>=-1e-6) return null;
  const t=-y/dy;
  return [x+t*dx,0,z+t*dz];
}

// Does a single sight line cross the rectangle above the marked floor segment?
function occluded(eye,target,[ax,,az],[bx,,bz],height){
  const [x,y,z]=eye;
  const dx=target[0]-x, dz=target[2]-z;
  const wx=bx-ax, wz=bz-az;
  const det=dx*wz-dz*wx;
  if(Math.abs(det)<1e-8) return false;
  const t=((ax-x)*wz-(az-z)*wx)/det;
  const u=((ax-x)*dz-(az-z)*dx)/det;
  const h=y+t*(target[1]-y);
  return t>0 && t<1 && u>=0 && u<=1 && h>=0 && h<=height;
}

test('Pekning mot golvet ger en punkt. Horisontella och uppåtriktade strålar avvisas.',()=>{
  const controller=[0,1,0];
  assert.deepEqual(floorHit(controller,[1,-1,-2]),[1,0,-2]);
  assert.equal(floorHit(controller,[0,0,-1]),null);
  assert.equal(floorHit(controller,[0,1,-1]),null);
});

test('Samma bildriktning kan träffa en tröja på soffan eller golvet en meter längre bort.',()=>{
  const eye=[0,1.5,0], shirt=[0,0.5,-2];
  const direction=shirt.map((n,i)=>n-eye[i]);
  const floor=floorHit(eye,direction);
  assert.deepEqual(floor,[0,0,-3]);
  assert.equal(Math.abs(floor[2]-shirt[2]),1);
});

test('Två markerade golvpunkter och en antagen vägghöjd räcker för ett lokalt siktprov.',()=>{
  const eye=[0,1.6,0], controller=[0,1,0];
  const a=floorHit(controller,[-1,-1,-2]);
  const b=floorHit(controller,[1,-1,-2]);
  const hidden=(x,z)=>occluded(eye,[x,0.3,z],a,b,2.4);
  assert.equal(hidden(0,-1.5),false); // framför väggen
  assert.equal(hidden(0,-3),true);    // bakom väggen
  assert.equal(hidden(2,-3),false);   // vid sidan av väggen
  assert.equal(occluded(eye,[0,0.3,-3],a,b,0.4),false); // låg möbel
  assert.equal(occluded([4,1.6,0],[0,0.3,-3],a,b,2.4),false); // nytt perspektiv
});
