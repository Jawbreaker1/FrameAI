import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';

// Frame evaluates the fixture and the test harness as a single ES module.
// Checking files individually misses duplicate top-level bindings.
test('The three headset test bundles parse without loading devices or Codex',()=>{
  const read=path=>readFileSync(new URL(path,import.meta.url),'utf8');
  for(const image of ['', './keyboard-image.mjs','./box-image.mjs']){
    const input=(image?read(image)+'\n':'')+read('../frame/headset-test.mjs');
    const result=spawnSync(process.execPath,['--input-type=module','--check'],{input,encoding:'utf8',windowsHide:true});
    assert.equal(result.status,0,(image||'plain')+' '+result.stderr);
  }
});
