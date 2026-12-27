import test from 'node:test';
import assert from 'node:assert/strict';
import {menuBounds,setChoice} from '../web/menus.mjs';
import {bundle} from '../frame/manage.mjs';
import {readFileSync} from 'node:fs';

test('Short menus fit the actual rows, including near the bottom and on the right',()=>{
  const {left,top,maxHeight}=menuBounds({left:850,top:780,bottom:820},175,186,1000,900);
  assert.equal(left+175,992);
  assert.equal(top+Math.min(186,maxHeight),774);
  assert.equal(menuBounds({left:12,top:60,bottom:100},180,186,1000,900).top,106);
});

test('Dropdown uses the roomier side and stays inside the viewport at fractional zoom',()=>{
  for(const h of [340,485,720,900])for(let y=0;y<=h-41;y+=7.5){
    const a={left:300.25,top:y,bottom:y+40.5};
    for(const rows of [3,4,5,11,45]){
      const height=rows*44+10;
      const {top,left,maxHeight}=menuBounds(a,216,height,360,h);
      const bottom=top+Math.min(maxHeight,height);
      assert.ok(left>=8&&left+216<=352);
      assert.ok(top>=8&&bottom<=h-8);
      assert.ok(bottom<=a.top-6||top>=a.bottom+6);
      if(height>maxHeight)assert.equal(maxHeight,Math.floor(Math.max(y-14,h-a.bottom-14)));
    }
  }
});

test('Programmatic updates never trigger an action and the menu module is packaged on both sides',()=>{
  const select={value:'1',onchange:()=>assert.fail('silent update expected')};
  setChoice(select,'0');
  assert.equal(select.value,'0');
  assert.ok(bundle()['web/menus.mjs']);
  assert.ok(readFileSync(new URL('../frame/manage.py',import.meta.url),'utf8').includes("'web/menus.mjs'"));
});
