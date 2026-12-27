// Synthetic public topics only. No account data, saved memories, camera or microphone.
import {consider} from './adapters/identify.mjs';
import {Lookups} from './adapters/research.mjs';
import {Curiosity} from './core/curiosity.mjs';
import {Session} from './web/session.mjs';
import {Director} from './web/director.mjs';
const dog={style:'C',curiosity:true};
const s=new Session(()=>{},undefined,'quick',dog);
s.ready=true;s.body={pose:1};s.state=()=>'står';s.turn=3;
const sent=[];
s.send=m=>sent.push(m);
const done=Promise.withResolvers();
const start=Date.now();
const session={memory:{recall:()=>[['intresse','Testpersonen gillar filmmusik och att spela piano.']]},
  emit(e){
    if(e.type==='idea'){
      console.log('decision',e.act);
      s.receiveIdea(e);
      if(e.act!=='search')done.resolve(e.act);
    }else{
      s.receiveLookup(e);
      if(e.status==='started')console.log('public keywords',e.query);
      if(['ready','failed'].includes(e.status)){console.log('result',e.status,'sources',e.sources?.length);done.resolve(e.status)}
    }
  }};
session.lookups=new Lookups(e=>session.emit(e),undefined,87000);
const work=new Curiosity(session,consider);
const job='idea_'+crypto.randomUUID();
s.thinking={job,turn:s.turn,at:performance.now()};s.jobs.add(job);
if(work.start(job,['Jag fastnade för melodin i Interstellar när jag övade.', 'Jag är nyfiken på varför musiken i den filmen låter så speciell.'],true)!==202)throw Error('plan');
const result=await done.promise;
let now=0;
const d=new Director({session:s,dog,ready:true},()=>({value:'2'}),()=>now);
d.nextBody=d.nextToy=d.nextIdea=Infinity;
s.speaking=true;now=12000;await d.tick();
if(sent.length)throw Error('interrupted');
s.speaking=false;now=35000;await d.tick();
console.log('duration ms',Date.now()-start,'speech request at pause',sent.some(m=>m.event_id?.startsWith('companion_idea_')));
if(result==='failed'||(result!=='pass'&&sent.length!==1))process.exitCode=1;
await session.lookups.close();
