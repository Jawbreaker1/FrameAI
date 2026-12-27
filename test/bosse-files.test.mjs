import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,readdirSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {digest} from '../frame/bosse-files.mjs';
import {download,setup,url,file} from '../frame/bosse-github.mjs';
import {buildFiles} from '../companion/build-files.mjs';
import {bundle} from '../frame/manage.mjs';

test('Windows checkout preserves a runnable Linux entry point',()=>{
  assert.ok(bundle()['start.py'].startsWith('#!/usr/bin/env python3\n'));
});
const sample=Buffer.from('test');
const spec=[sample.length,digest(sample)];
function temp(t){
  const dir=mkdtempSync(join(tmpdir(),'frameai-test-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  return dir;
}
test('portable package only, pinned URL and anonymous requests at both hops',async()=>{
  let calls=0;
  const redirect='https://release-assets.githubusercontent.com/example';
  const get=async(u,opts)=>{
    assert.equal(String(u),calls===0?url:redirect);
    assert.equal(opts.credentials,'omit');
    assert.equal(opts.redirect,'manual');
    assert.equal(opts.headers,undefined);
    return ++calls===1?Response.redirect(redirect,302):new Response(sample);
  };
  assert.deepEqual(await download(get,spec),sample);
  assert.equal(calls,2);
});
test('refuse redirects outside GitHub release storage',async()=>{
  for(const u of ['https://release-assets.githubusercontent.com.example.org','http://release-assets.githubusercontent.com','https://github.com']){
    await assert.rejects(download(async()=>Response.redirect(u,302),spec),/Unexpected/);
  }
});
test('corrupt, incomplete or oversized files stay off disk',async t=>{
  const dir=temp(t);
  for(const data of ['bad','bad!','bad!!'])await assert.rejects(setup(dir,async()=>new Response(data),spec));
  assert.deepEqual(readdirSync(dir),[]);
});
test('setup reuses a verified file and never overwrites a local change',async t=>{
  const dir=temp(t);
  const result=await setup(dir,async()=>new Response(sample),spec);
  assert.equal(result,join(dir,file));
  assert.equal(await setup(dir,assert.fail,spec),result);
  writeFileSync(result,'mine');
  await assert.rejects(setup(dir,assert.fail,spec),/SHA-256/);
  assert.equal(readFileSync(result,'utf8'),'mine');
});
test('Companion build, room, status and geometry payloads stay distinct',()=>{
  const build=buildFiles('build');
  assert.ok(build['dog.cpp']&&build['profile.cpp']&&build['haptics.hpp']);
  assert.ok(buildFiles('room-build')['haptics.hpp']);
  assert.match(buildFiles('geometry','--haptics')['geometry.cpp'],/PetHaptics/);
  assert.equal(build.labrador,undefined);
  assert.ok(buildFiles('room-build')['room.cpp']);
  assert.deepEqual(buildFiles('status'),{});
  assert.match(buildFiles('geometry','--hands')['geometry.cpp'],/labrador.k10/);
});
