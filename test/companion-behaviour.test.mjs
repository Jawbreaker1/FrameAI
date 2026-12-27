import test from 'node:test';
import assert from 'node:assert/strict';
import {interaction,initiative} from './companion-behaviour.mjs';

const hand=(ms,contact='belly',handY=0.1,grip=true)=>({ms,tracked:true,contact,grip,handY});

test('Grepp kräver avsikt, stabil kontakt och höjning',()=>{
  for(const sample of [hand(100,'belly',0.17,false), hand(100,'tail',0.18),hand(100,'belly',0.11),hand(20,'belly',0.21),hand(800,'belly',0.18)]) {
    const next=interaction();
    next(hand(0));
    assert.notEqual(next(sample).phase,'carry');
  }
  const next=interaction();
  next(hand(0,'ear'));
  assert.equal(next(hand(100,'belly',0.21)).phase,'ground');
});
test('Magen och svansen har olika reaktioner. Inget zonbyte eller upprepad reaktion under lyftet',()=>{
  for (const [zone,cue] of [['belly','relax'],['tail','protest']]) {
    const next=interaction();
    next(hand(0,zone));
    assert.deepEqual(next(hand(120,zone,0.16)),{phase:'carry',zone,cue});
    assert.deepEqual(next(hand(160,'ear',0.26)),{phase:'carry',zone,cue:null});
    assert.equal(next({...hand(350,zone,0.1,false),atSurface:true}).cue,'settle');
  }
});
test('Tappad hand ger inga kast eller nya grepp innan användaren släppt',()=>{
  const next=interaction();
  next(hand(0));
  next(hand(130,'belly',0.25));
  assert.equal(next({ms:160,tracked:false}).cue,'pause');
  assert.equal(next(hand(290,'tail',0.32)).cue,'returnToSupport');
  assert.equal(next({...hand(520),atSurface:true}).phase,'ground');
  assert.equal(next(hand(720)).phase,'ground');
  next(hand(820,'tail',0.13,false));
  assert.equal(next(hand(920,'tail')).phase,'pending');
});
test('Släpp ovanför golv kräver återgång till känd yta',()=>{
  const next=interaction();
  next(hand(0));
  next(hand(120,'belly',0.2));
  assert.equal(next(hand(240,'belly',0.19,false)).phase,'recover');
  assert.equal(next({...hand(360,'belly',0.1,false),atSurface:true}).cue,'settle');
});
test('D och hög självständighet kan vara tyst. Initiativ är skilda från uppmärksamhet',()=>{
  const options={level:'D',trigger:'habit',attention:'speak'};
  assert.equal(initiative(options),'invite');
  assert.equal(initiative({...options,level:'C'}),'rest');
  assert.equal(initiative({...options,attention:'none'}),'solo');
  assert.equal(initiative({...options,attention:'glance'}),'glance');
  assert.equal(initiative({...options,busy:true}),'solo');
  assert.equal(initiative({...options,quiet:true}),'solo');
  assert.equal(initiative({...options,repeated:true}),'rest');
  assert.equal(initiative({...options,level:'A',trigger:'observation'}),'invite');
});