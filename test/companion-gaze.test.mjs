import test from 'node:test';
import assert from 'node:assert/strict';
import {gazeTarget,attention} from './companion-gaze.mjs';

const base={enabled:true,tracked:true,origin:[0,1.5,0],direction:[0,-1,-1],face:[0,.5,-1],radius:.12};
const face=gazeTarget(base);
const right=gazeTarget({...base,direction:[1,0,-1]});

test('Titta på hunden, bakom ett hinder och utan tillstånd',()=>{
  assert.equal(face.kind,'face');
  assert.equal(gazeTarget({...base,depth:.8}).kind,'point');
  for(const changed of [{enabled:false},{tracked:false},{direction:[0,0,0]},{origin:[0,NaN,0]}]){
    assert.equal(gazeTarget({...base,...changed}),null);
  }
});
test('Samma blick åt höger ger en riktning eller en gemensam 3D-punkt',()=>{
  const point=gazeTarget({...base,direction:[1,0,-1],depth:Math.sqrt(8)});
  assert.equal(right.kind,'direction');
  assert.equal(point.kind,'point');
  assert.ok(right.look[0]>0 && right.look[1]===0);
  assert.ok(Math.abs(point.look[1]-1/Math.sqrt(6))<1e-8);
});
function run(next,target,from,to,settings={}){
  const events=[];
  for(let ms=from;ms<=to;ms+=20){
    const cue=next({ms,target,silent:true,allowQuip:true,...settings});
    if(cue) events.push(cue);
  }
  return events;
}
test('Snabb blick och spårningsbortfall ignoreras. En stadig blick flyttar ögon före huvud',()=>{
  const next=attention();
  assert.deepEqual(run(next,right,0,160),[]);
  assert.deepEqual(run(next,null,180,200),[]);
  assert.deepEqual(run(next,right,220,400),[]);
  assert.deepEqual(run(next,right,700,1400),['eyes','head']);
});
test('Tyst blick ger högst ett What, med spärr mellan två möten',()=>{
  const next=attention();
  assert.deepEqual(run(next,face,0,7000),['meetEyes','tilt','what']);
  run(next,null,7020,7100);
  assert.deepEqual(run(next,face,7120,12000),['meetEyes','tilt']);
  assert.deepEqual(run(next,face,70000,75000),['meetEyes','tilt','what']);
});
test('Blicken avbryts vid tal eller lyft. Tyst läge och avstängda skämt behåller minen',()=>{
  for(const config of [{silent:false},{busy:true}])assert.deepEqual(run(attention(),face,0,3500,config),[]);
  for(const config of [{allowQuip:false},{quiet:true}])assert.deepEqual(run(attention(),face,0,3500,config),['meetEyes','tilt']);
  const next=attention();
  assert.deepEqual(run(next,face,0,2500),['meetEyes','tilt']);
  assert.deepEqual(run(next,face,2520,3100,{silent:false}),[]);
  assert.deepEqual(run(next,face,3120,3400),[]);
});