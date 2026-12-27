import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {character,approachReply} from '../web/dog.mjs';
import {localize,ui} from '../web/i18n.mjs';
import {Session} from '../web/session.mjs';
import {serve} from '../server.mjs';

test('Extreme is the opening default and the three milder styles are still available',()=>{
  const html=readFileSync(new URL('../web/index.html',import.meta.url),'utf8');
  const menu=html.match(/<select id="style">([^]*?)<\/select>/)[1];
  assert.deepEqual([...menu.matchAll(/value="(.)"( selected)?/g)].map(([,value,on])=>[value,!!on]),
    [['A',false],['B',false],['C',false],['D',true]]);
  assert.ok(menu.includes('>Extrem<'));
  localize('en');assert.equal(ui('Extrem'),'Extreme');
  localize('sv');assert.equal(ui('Extrem'),'Extrem');
  for(const style of ['A','B','C']){
    assert.doesNotMatch(character(style,{},'sv'),/Helt rå jargong/);
    assert.doesNotMatch(character(style,{},'en'),/Raw adult banter/);
  }
  assert.doesNotMatch(character('A',{},'sv'),/helvete|jävla|vafan/);
  assert.doesNotMatch(character('A',{},'en'),/fuck|bullshit/i);
});

test('Extreme carries candid advice and care across language changes without extra tools',()=>{
  const opts={locale:'sv',style:'D',sight:true,reactions:true,voice:'cedar'};
  const s=new Session(()=>{},null,'quick',opts);
  assert.match(s.instructions(),/Säg emot direkt/);
  assert.match(s.voiceRole(),/släpp retandet direkt/);
  assert.match(s.voiceRole(),/för i helvete/);
  assert.match(s.instructions(),/swearing must also be native to Swedish/);
  assert.match(approachReply(1,'sv','D'),/svordom/);
  assert.match(approachReply(1,'sv','D'),/inte rört dig/);
  s.dog.locale='en';
  assert.match(s.instructions(),/LOCK = English/);
  assert.doesNotMatch(s.instructions(),/skippa promenaden/);
  assert.match(s.voiceRole(),/what the actual fuck/);
  assert.match(s.voiceRole(),/drop the teasing immediately/);
  assert.doesNotMatch(s.voiceRole(),/för i helvete/);
  s.dog.locale='fr';
  assert.match(s.voiceRole(),/LOCK = French/);
  assert.match(s.instructions(),/swearing must also be native to French/);
  assert.doesNotMatch(s.voiceRole(),/what the actual fuck|för i helvete/);
  const mild=new Session(()=>{},null,'quick',{...opts,style:'A'});
  assert.deepEqual(s.tools,mild.tools);
});

test('Server validates the style and passes only the chosen style to voice and background reflection',async t=>{
  let realtime,background;
  const app=await serve({device:'standalone',startDog:()=>({stop(){}}),
    Voice:class{open(sdp,dog){realtime=dog.style}close(){}},
    reflect:async data=>{background=data.style;return '{}'}});
  t.after(()=>app.close());
  const id=crypto.randomUUID();
  const post=async(path,data={})=>(await fetch(app.origin+'/'+path,{method:'POST',
    headers:{origin:app.origin,'Content-Type':'application/json'},body:JSON.stringify({id,...data})})).status;
  const open=style=>post('open',{mode:'codex',sdp:'v=0\nm=audio x\nm=application y',
    dog:{style,gaze:false,voice:'cedar',reactions:true,reflect:true}});
  for(const value of ['E','DD',true,null])assert.equal(await open(value),400);
  for(const style of ['D','A']){
    assert.equal(await open(style),200);
    assert.equal(realtime,style);
    assert.equal(await post('reflect',{turn:1,recent:[{human:'What do you think?'}],locale:'en',style:'C'}),202);
    assert.equal(background,style);
    await post('stop');
  }
});
