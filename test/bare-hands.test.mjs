import test from 'node:test';
import assert from 'node:assert/strict';
import {bodyStatus} from '../web/social.mjs';

test('The local Companion panel distinguishes a tracked hand from a controller or an idle tracker',()=>{
  const panel={dataset:{}};
  const previous=globalThis.document;
  try {
    globalThis.document={getElementById:id=>id==='bodyAction'?{value:'0'}:id==='bodyStatus'?panel:null};
    const label=(inputs,handSource,focused=true)=>{
      bodyStatus({inputs,handSource,focused,pose:0,touch:false});
      return panel.textContent;
    };
    assert.match(label(1,1),/Fria händer · OpenXR/);
    assert.match(label(1,2,false),/Fria händer · Frametop/);
    assert.match(label(3,2),/Frametop och kontroll/);
    assert.match(label(0,3),/väntar på händer/);
    assert.doesNotMatch(label(2,0),/Fria händer/);
    assert.match(label(0,0,false),/saknar kontrollfokus/);
  } finally {
    if(previous===undefined)delete globalThis.document;
    else globalThis.document=previous;
  }
});
