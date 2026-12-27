import test from 'node:test';
import assert from 'node:assert/strict';
import {gzipSync} from 'node:zlib';
import {dispatch,decode} from '../frame/portable.mjs';
import {strictArgs,login} from '../frame/transport.mjs';
import {digest} from '../frame/bosse-files.mjs';

const data={manager:'# manager\n',app:{'start.py':'demo'},deploy:'# build',dog:{labrador:'test'}};
const action=input=>JSON.parse(input.split('\n')[0]).split('\n').at(-2);

test('portable installation sends only the selected app and build inputs in sequence',()=>{
  const calls=[];
  dispatch(data,['update'],(...args)=>calls.push(args));
  assert.deepEqual(calls.map(x=>x[0]),['manage','manage','deploy']);
  assert.equal(action(calls[0][1]),'manage("update")');
  assert.deepEqual(JSON.parse(calls[0][1].split('\n')[1]),data.app);
  assert.equal(action(calls[1][1]),'manage("search")');
  assert.equal(calls[1][1].split('\n')[1],'');
  assert.deepEqual(JSON.parse(calls[2][1]),[data.deploy,'build',data.dog]);
});
test('failed installation stops before search or renderer',()=>{
  const calls=[];
  assert.throws(()=>dispatch(data,['install'],(kind,input)=>{
    calls.push(action(input));throw Error('offline');
  }),/offline/);
  assert.deepEqual(calls,['manage("install")']);
});
test('no implicit installation, arbitrary commands or unconfirmed removal',()=>{
  for(const args of [[],['start'],['remove'],['remove','yes'],['remove','--confirm','x'],['install','--force'],['login','extra']])
    assert.throws(()=>dispatch(data,args,()=>assert.fail()),/node FrameAI-Companion/);
  const calls=[];
  dispatch(data,['remove','--confirm'],(kind,input)=>calls.push(action(input)));
  assert.deepEqual(calls,['manage("remove")']);
});
test('status and login never transfer the app, model or cached credentials',()=>{
  const calls=[];
  for(const op of ['status','login'])dispatch(data,[op],(...args)=>calls.push(args));
  assert.deepEqual(calls,[['manage',JSON.stringify(data.manager+'manage("status")\n')+'\n'],['login']]);
  assert.match(login,/forced_login_method="chatgpt"/);
  assert.throws(()=>strictArgs(''),/FRAMEAI_SSH_CONFIG/);
  const args=strictArgs('package.json');
  for(const option of ['StrictHostKeyChecking=yes','ForwardAgent=no','BatchMode=yes'])assert.ok(args.includes(option));
});
test('corrupt package or missing app is rejected locally',()=>{
  const bytes=gzipSync(JSON.stringify(data));
  assert.throws(()=>decode(bytes,'tampered'),/Damaged/);
  assert.throws(()=>decode(bytes,digest(bytes)),/Incomplete/);
});
