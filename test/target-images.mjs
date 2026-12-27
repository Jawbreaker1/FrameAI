// Pass the two synthetic JPEGs exported by the 3D preview. No camera access.
// Uses only a temporary vision turn via the installed ChatGPT login.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {identify} from '../adapters/identify.mjs';
import {location} from '../core/focus.mjs';
const [dark,lit]=process.argv.slice(2);
if(!dark||!lit)throw Error('Provide the two synthetic turn-preview JPEGs (off, on).');
for(const [file,mode,hint,range,x,y] of [
  [dark,'focus','kartongen på golvet','floor',.20,.69],
  [dark,'notice','',undefined],
  [lit,'notice','','screen',.78,.37],
  [lit,'watch','the television screen','screen',.78,.37]
]){
  const started=Date.now();
  let target;
  await identify(readFileSync(file),hint,AbortSignal.timeout(22000),undefined,mode,s=>{target=location(s)});
  const close=!range||!!target&&Math.hypot(target.x-x,target.y-y)<.075;
  console.log(mode,range||'off',target?.range||'none','within tolerance',close,'ms',Date.now()-started);
  assert.equal(target?.range,range);assert.ok(close);
  if(range==='floor')assert.ok(Math.abs(target.bottom-.83)<.05);
}
