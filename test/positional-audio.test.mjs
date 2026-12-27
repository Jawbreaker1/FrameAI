import test from 'node:test';
import assert from 'node:assert/strict';
import {parseDogAudio} from '../frame/dog.mjs';
import {createDogAudio} from '../web/audio.mjs';

test('Local audio accepts one finite relative point or an explicit pause',()=>{
  assert.deepEqual(parseDogAudio('DOG_AUDIO -1.325 -0.455 2.150'),{type:'dogAudio',offset:[-1.325,-.455,2.15]});
  assert.deepEqual(parseDogAudio('DOG_AUDIO paused'),{type:'dogAudio',offset:null});
  for(const s of ['DOG_AUDIO nan -1.000 0.000','DOG_AUDIO 0.000 0.000','DOG_VIEW 1 0.000 1.000 1.000',
    'DOG_AUDIO 99.000 99.000 99.000','DOG_AUDIO 0.000 0.000 0.010 extra'])assert.equal(parseDogAudio(s),undefined);
});

function mixer(hasPanner=true){
  const node=()=>({connect(n){return n},disconnect(){this.closed=true}});
  const param=()=>({setTargetAtTime(v){this.value=v}});
  const pan={...node(),positionX:param(),positionY:param(),positionZ:param()};
  const ctx={destination:node(),currentTime:0,createGain:()=>({...node(),gain:param()})};
  if(hasPanner)ctx.createPanner=()=>pan;
  const status=[];
  const audio=createDogAudio(ctx,true,s=>status.push(s));
  return {audio,status,pan};
}
test('Stale or invalid tracking recentres audio and closing the session clears it',async t=>{
  const {audio,status,pan}=mixer();
  t.after(()=>audio.close());
  audio.move([1,-.4,-1]);audio.move([.8,-.5,-1]);
  assert.deepEqual(status,['waiting','hrtf']);
  assert.equal(pan.positionX.value,.8);
  audio.enable(false);audio.enable(true);
  assert.deepEqual(status.slice(-2),['off','hrtf']);
  audio.move([0,NaN,0]);assert.equal(status.at(-1),'waiting');
  audio.move([0,0,0]);assert.equal(status.at(-1),'waiting');
  audio.move([-1,0,0]);assert.equal(status.at(-1),'hrtf');
  await new Promise(resolve=>setTimeout(resolve,510));
  assert.equal(status.at(-1),'waiting');
  audio.close();audio.move([1,0,0]);
  assert.ok(pan.closed&&audio.input.closed);
  assert.equal(status.at(-1),'waiting');
});
test('Missing 3D support keeps centred speech available',()=>{
  const {audio,status}=mixer(false);
  audio.move([1,0,0]);audio.close();
  assert.deepEqual(status,['mono']);
});
