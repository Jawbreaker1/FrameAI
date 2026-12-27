import test from 'node:test';
import assert from 'node:assert/strict';
import {serve} from '../server.mjs';
import {startDog} from '../frame/dog.mjs';

test('Room overlay cannot open speech, gaze, camera or a concurrent scene',async t=>{
  const starts=[];
  let stopped=0;
  const app=await serve({device:'standalone',startDog:(options,emit)=>{
    starts.push(options);emit({type:'dogReady'});
    return {stop(){stopped++},pose(){assert.fail('unexpected controls')}};
  },capture:()=>assert.fail('unexpected capture'),Voice:class{open(){assert.fail('unexpected voice')}}});
  t.after(()=>app.close());
  const id=crypto.randomUUID();
  const post=(path,b={})=>fetch(app.origin+'/'+path,{method:'POST',
    headers:{origin:app.origin,'Content-Type':'application/json'},body:JSON.stringify({id,...b})});
  const dog={roomPilot:true,gaze:false,voice:'cedar',style:'C'};
  const open=(change={},mode='silent')=>post('open',{mode,dog:{...dog,...change},
    sdp:'v=0\nm=audio foo\nm=application b'});
  for(const field of ['gaze','sight','recent','activity','room']){
    assert.equal((await open({[field]:true})).status,400);
  }
  assert.equal((await open({roomPilot:1})).status,400);
  assert.equal((await open({},'codex')).status,400);
  assert.deepEqual(starts,[]);
  const r=await open();
  assert.equal(r.status,200);
  assert.deepEqual(starts,[{talk:false,gaze:false,roomPilot:true}]);
  assert.equal((await open({roomPilot:false})).status,409);
  assert.equal((await post('pose',{pose:[0,0,0,0,0],center:false,sight:true})).status,409);
  assert.equal((await post('sight')).status,409);
  assert.equal((await post('stop')).status,204);
  assert.equal(stopped,1);
  assert.match(await r.text(),/dogReady/);
  assert.throws(()=>startDog({roomPilot:true,talk:true},()=>{}),/Silent room trial/);
  assert.throws(()=>startDog({roomPilot:true,gaze:true},()=>{}),/Silent room trial/);
});
