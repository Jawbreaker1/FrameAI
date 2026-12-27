// Public, synthetic title card. No room, microphone, personal profile or history.
import {readScene} from './adapters/identify.mjs';
import {SceneNotes} from './core/scene.mjs';
import {Lookups} from './adapters/research.mjs';
import {execFileSync} from 'node:child_process';
const make=text=>execFileSync('/usr/bin/ffmpeg',['-nostdin','-v','error','-f','lavfi','-i','color=c=0x143246:s=1920x1080', '-vf',
  "drawtext=text='INTERSTELLAR':fontsize=115:fontcolor=white:x=485:y=245,drawtext=text='Science fiction   2014   Feature film':fontsize=46:fontcolor=yellow:x=525:y=470,drawtext=text='"+text+"':fontsize=58:fontcolor=white:x=395:y=620",
  '-frames:v','1','-c:v','mjpeg','-q:v','2','-f','image2pipe','pipe:1']);
const a=make('A journey beyond our solar system'),b=make('A mission through a wormhole');
const done=Promise.withResolvers(),start=performance.now();
const s={sharing:true,sightAllowed:true,get lastPose(){return Date.now()},get canSee(){return Date.now()},
  view:{jpeg:b,id:'frameai_view_1',at:performance.now()},recent:{previous:()=>[{jpeg:a}]},
  curiosity:{searches:0,topics:[]},emit:e=>{
    if(e.type==='scene'){
      console.log('Read',Math.round(performance.now()-start),'ms',e.note.kind,e.note.subject,e.note.seen.slice(0,90));
      if(e.note.subject?.toLowerCase()!=='interstellar')done.resolve(false);
    }
    if(e.type==='background'){
      console.log('Silent background after',Math.round(performance.now()-start),'ms. Source count',e.sources.length,'length',e.summary.length);
      done.resolve(e.sources.length>0&&e.summary.length>20);
    }
  }};
const notes=new SceneNotes(s,readScene);
s.lookups=new Lookups(e=>{
  console.log('Search',e.status,e.stage||'',e.code||'');
  notes.result(e);if(e.status==='failed')done.resolve(false);
});
const timer=setTimeout(()=>done.resolve(false),104000);
try{
  notes.allow(true);
  if(notes.start(s.view.id,['Let us watch Interstellar together'])!==202)throw Error('START');
  if(!await done.promise)throw Error('BACKGROUND_MISSING');
  console.log('PASS');
}finally{clearTimeout(timer);notes.clear();await s.lookups.close()}
