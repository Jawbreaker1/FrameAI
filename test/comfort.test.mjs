import test from 'node:test';
import assert from 'node:assert/strict';
import {affection,moves,touchText,poseNames} from '../web/dog.mjs';
import {Session} from '../web/session.mjs';

test('Scratching only accompanies a current physical touch',()=>{
  assert.equal(touchText({touch:true,zone:2,scratch:true}),'kli på ryggen');
  assert.equal(touchText({touch:true,zone:2,scratch:false}),'klapp på ryggen');
  assert.equal(touchText({touch:false,zone:2,scratch:true}),'');
});
function exercise(){
  const requested=[];
  const body={pose:0,zone:2,touch:true};
  const s={body,move:(...args)=>requested.push(args)};
  const a={ready:true,session:s,initiative:()=>2};
  return {a,s,body,requested,tick(now){s.bodyAt=now;affection(a,now,()=>0)}};
}
test('An invitation needs sustained affection and observes a cooldown',()=>{
  const {tick,body,requested}=exercise();
  tick(0);tick(1900);body.zone=3;tick(2399);
  assert.deepEqual(requested,[]);
  tick(2401);tick(5000);tick(8900);
  assert.deepEqual(requested,[[7,'idle']]);
  body.zone=4;tick(91000);tick(95000);
  assert.equal(requested.length,1);
});
test('Autonomous scratches respect quiet, explicit commands, toys, focus and speech',()=>{
  for(const block of ['toy','looking','stage','speech','pause','low','command','stale']){
    const {a,s,body,tick,requested}=exercise();
    body.touch=false;
    tick(0);
    if(block==='speech')s.speaking=true;
    else if(block==='pause')s.director={quietUntil:30000};
    else if(block==='low')a.initiative=()=>1;
    else if(block==='command')s.motion={};
    else if(block!=='stale')body[block]=1;
    if(block==='stale')affection(a,19000);else tick(19000);
    assert.deepEqual(requested,[],block);
  }
  const {body,tick,requested}=exercise();
  body.touch=false;tick(0);tick(19000);tick(20000);tick(41000);
  assert.deepEqual(requested,[[8,'idle']]);
});
test('The dog receives only the confirmed touch zone and the achieved pose',async()=>{
  for(const [command,id,description] of [['belly',10,'ligger på rygg'],['scratch',11,'bakom örat']]){
    const s=new Session(()=>{},undefined,'quick',{style:'C'});
    const sent=[];s.send=m=>sent.push(JSON.stringify(m));s.ready=true;
    const completion=s.move(moves.indexOf(command),'manual');
    s.onBody({type:'body',serial:s.serial,pose:6,touch:false,toy:0});
    assert.ok(s.motion);
    s.onBody({type:'body',serial:s.serial,pose:id,touch:true,zone:5,toy:0});
    assert.equal(await completion,true);
    assert.ok(poseNames[id].includes(description));
    assert.match(sent.at(-1),/klapp på magen/);
    assert.doesNotMatch(sent.at(-1),/klapp på huvudet/);
    for(const [index,name] of ['huvudet','ryggen','rumpan','svansen','magen'].entries())
      assert.equal(touchText({touch:true,zone:index+1}),'klapp på '+name);
    assert.equal(touchText({touch:false,zone:4}),'');
  }
});
