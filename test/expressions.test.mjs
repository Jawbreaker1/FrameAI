import test from 'node:test';
import assert from 'node:assert/strict';
import {moods,expression,approach,restingJaw} from '../companion/labrador.mjs';

test('Each expression is independent with a common neutral pose',()=>{
  const neutral={calm:0,happy:0,doubt:0,angry:0};
  assert.deepEqual(moods,Object.keys(neutral));
  for(const name of moods){
    for(const level of [0,.3,.65,1])assert.deepEqual(expression(name,level),{...neutral,[name]:level});
    for(const bad of [NaN,-.1])assert.deepEqual(expression(name,bad),neutral);
    assert.deepEqual(expression(name,1.1),expression(name,1));
  }
  assert.equal(restingJaw(expression('angry',0)),0);
  assert.ok(restingJaw(expression('happy'))>restingJaw(expression('angry')));
});

test('Switching moods avoids unrelated expressions and converges independently of frame rate',()=>{
  const frames=[30,60,120].map(hz=>{
    const current=expression('doubt');
    for(let i=0;i<hz/2;i++){
      const before={...current};
      approach(current,'angry',.65,1/hz);
      assert.ok(current.doubt<before.doubt&&current.angry>before.angry);
      assert.equal(current.calm,0);
      assert.equal(current.happy,0);
    }
    assert.ok(current.angry>.64&&current.angry<=.65);
    return current.angry;
  });
  assert.ok(Math.max(...frames)-Math.min(...frames)<1e-10);
});
