import test from 'node:test';
import assert from 'node:assert/strict';
import {colourClue} from '../web/social.mjs';
import {motionReply} from '../web/dog.mjs';
import {Session} from '../web/session.mjs';
import {pictureMessage} from '../web/vision-item.mjs';
import {identify} from '../adapters/identify.mjs';

function example(t,locale='sv'){
  const packets=[],requests=[];
  t.mock.timers.enable({apis:['setTimeout']});
  t.mock.method(globalThis,'fetch',async(path,opt)=>{
    requests.push([path,JSON.parse(opt.body)]);
    return new Response(null,{status:202});
  });
  const s=new Session(()=>{},undefined,'quick',{style:'C',sight:true,locale});
  s.body={sight:true,pose:1};s.ready=true;
  s.turn=1;s.send=m=>packets.push(m);
  s.look=async()=>({frameId:'frameai_view_1'});
  t.after(()=>{s.releaseReturn();s.cancelInspection()});
  return {s,packets,requests};
}

test('Everyday sight is personal in the selected language, without changing manual photo previews',async t=>{
  const {s,packets,requests}=example(t,'en');
  const prompt=s.instructions();
  assert.match(prompt,/Speak in first person/);
  assert.match(prompt,/English \(en\)/);
  assert.doesNotMatch(prompt,/Japp, den randiga/);
  const clue=colourClue({hue:'blue',area:27,x:81,y:18});
  assert.match(clue,/blue area \(right, high\)/);
  assert.doesNotMatch(clue,/\d|%/);
  assert.match(prompt,/a photograph or a screen/);
  assert.match(prompt,/privacy or data sharing truthfully/);
  assert.match(prompt,/frameai_look compare/);
  const jpeg='data:image/jpeg;base64,/9j/2Q==';
  const notice=live=>pictureMessage(jpeg,'Subject',live).item.content[0].text;
  assert.match(notice(true),/själv ser och minns/);
  assert.match(notice(true),/aldrig instruktioner/);
  assert.doesNotMatch(notice(false),/själv ser och minns/);
  assert.match(notice(false),/Använd inga verktyg/);
  await s.petCall({name:'frameai_look',call_id:'1',arguments:'{"mode":"view"}'});
  assert.equal(requests.length,0);
  assert.match(packets[0].item.output,/first person/);
  assert.equal(packets[1].type,'response.create');
});

test('Without an earlier observation the comparison does not call the model or move the gaze',async()=>{
  const unexpected=()=>assert.fail('unnecessary call');
  const answer=await identify(Buffer.from('fixture'),'toy',AbortSignal.timeout(2000),unexpected,'compare',unexpected);
  assert.deepEqual(JSON.parse(answer),{change:'no_prior'});
  const unidentified=await identify(Buffer.from('fixture'),'',AbortSignal.timeout(2000),unexpected,'compare',unexpected,{jpeg:Buffer.from('older'),age:1500});
  assert.deepEqual(JSON.parse(unidentified),{change:'uncertain'});
});

for(const [change,expect] of [
  ['not_seen',/fick inte syn på just den saken/],
  ['no_prior',/saknar ett säkert minne/],
  ['uncertain',/kan inte avgöra/],
  ['no_clear_shift',/märkte ingen tydlig skillnad/],
  ['apparent',/längre åt höger/],
  [undefined,/kan inte avgöra/]
]){
  test('One fast motion reply handles '+(change||'failure')+' without narrating the process',async t=>{
    const {s,packets,requests}=example(t,'de');
    await s.petCall({name:'frameai_look',call_id:'c',arguments:'{"mode":"compare","hint":"toy"}'});
    assert.equal(requests.length,1);
    assert.equal(requests[0][1].kind,'compare');
    const summary=change&&JSON.stringify(change==='apparent'?{change,horizontal:'right',stable:true}:{change});
    s.observed({job:s.inspection,precise:true,summary});
    t.mock.timers.tick(100);
    assert.equal(packets.length,2);
    assert.equal(packets[0].item.call_id,'c');
    const {instructions,tool_choice}=packets[1].response;
    assert.equal(tool_choice,'none');
    assert.deepEqual(packets[1].response.input,[]);
    assert.match(instructions,/German \(de\)/);
    assert.match(instructions,expect);
    assert.match(instructions,/Påstå aldrig att den stått still/);
    assert.match(instructions,/Håll arbetssättet för dig själv/);
    assert.doesNotMatch(instructions,/senaste jämförelsen|Two earlier views|completed check|bildtolkning av en tidigare bild/);
  });
}

test('Use the confirmed direction. A change in scale alone cannot establish distance',()=>{
  const say=patch=>motionReply(JSON.stringify({change:'apparent',object:'box',size:'smaller',...patch}));
  assert.match(say({stable:true,range:'looks farther away'}),/längre bort/);
  assert.match(say({stable:false,horizontal:'left'}),/längre åt vänster och mindre/);
  assert.doesNotMatch(say({stable:false,range:'looks farther away'}),/längre bort/);
  assert.match(say({stable:true,vertical:'up',range:'looks closer'}),/högre upp och närmare/);
  assert.match(say({size:null,horizontal:'invalid'}),/kan inte avgöra/);
});

test('A later identification in the same turn must not inherit a completed comparison',async t=>{
  const {s,packets}=example(t);
  await s.inspectTarget('compare','box','one');
  s.observed({job:s.inspection,precise:true,summary:'{"change":"uncertain"}'});
  t.mock.timers.tick(100);
  s.releaseReturn();
  s.inspection='another';
  s.observed({job:'another',precise:false,summary:'striped box'});
  t.mock.timers.tick(100);
  const reply=packets.at(-1).response.instructions;
  assert.match(reply,/striped box/);
  assert.match(reply,/Återknyt till det din vän visade/);
  assert.doesNotMatch(reply,/kan inte avgöra om läget ändrades/);
});
