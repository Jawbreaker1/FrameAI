import {readFile,writeFile,unlink,mkdtemp,rmdir} from 'node:fs/promises';
import {spawn,execFileSync as runTestCommand} from 'node:child_process';
import {readFileSync,readdirSync} from 'node:fs';
import {once} from 'node:events';
import {serve} from './server.mjs';

let data='';
for await(const chunk of process.stdin.setEncoding('utf8')) data+=chunk;
const {reflectView,stand,speechLog,menus,english,approach,sightVoice,spatial,still,scene,autoTV,objects,friend,piano,moments,together,identity,runner,clips,dog,silent,parallel,social,instinct,toyTest,xr}=JSON.parse(data);
const done=Promise.withResolvers();

// Sample only our disposable Qt instance and its WebEngine children. Compare
// identical process sets to avoid reporting an exit as a drop in CPU or RAM.
function menuSample(pid){
  const seen=new Set();
  let ticks=0,ram=0;
  function collect(pid){
    if(seen.has(pid))return;
    seen.add(pid);
    const base='/proc/'+pid;
    const stat=readFileSync(base+'/stat','utf8').split(') ').at(-1).split(' ');
    ticks+=Number(stat[11])+Number(stat[12]);
    ram+=Number(readFileSync(base+'/status','utf8').match(/^VmRSS:\s+(\d+)/m)[1]);
    for(const thread of readdirSync(base+'/task')){
      try{
        const children=readFileSync(base+'/task/'+thread+'/children','utf8');
        for(const child of children.match(/\d+/g)||[])collect(Number(child));
      }catch(e){if(e.code!=='ENOENT')throw e}
    }
  }
  collect(pid);
  return {ids:[...seen].sort().join(','),ticks,ram,ms:performance.now()};
}
let baseline;
function checkMenuWindow(){
  // Only called on our private Xvfb display. Never inspect a live desktop.
  const x=(cmd,...args)=>runTestCommand(cmd,args,{encoding:'utf8',timeout:2000});
  const tree=x('xwininfo','-root','-children');
  const mapped=[...tree.matchAll(/^\s+(0x[0-9a-f]+) /gm)].filter(([,id])=>
    x('xwininfo','-id',id).includes('Map State: IsViewable'));
  const icon=x('xprop','-name','FrameAI','-len','32','-f','_NET_WM_ICON','32c','_NET_WM_ICON','WM_CLASS');
  if(mapped.length!==1||!icon.includes('= 256, 256,')||!icon.includes('"frameai"')){
    console.error('Unexpected visible window count or icon:',mapped.length);
    done.resolve(false);
  }
}
function measureMenu(message){
  if(!/^(?:hold|held) /.test(message))return;
  try{checkMenuWindow()}catch{console.error('Window inspection failed');done.resolve(false);return}
  try{
    const end=menuSample(qt.pid);
    if(message.startsWith('hold ')){baseline=end;return}
    if(!baseline||end.ids!==baseline.ids){console.log('Qt process set changed');return}
    const hz=Number(runTestCommand('getconf',['CLK_TCK']));
    const cpu=100000*(end.ticks-baseline.ticks)/hz/(end.ms-baseline.ms);
    console.log('Qt tree',cpu.toFixed(2)+'% of one core, summed RSS delta',((end.ram-baseline.ram)/1024).toFixed(2),'MiB');
  }catch{console.log('Qt process counters unavailable')}
}
let walkToken=0,walkStart=0;
let moving=0,poses=0,screenOn=false,looking=0;
const seenTargets=[],stamps=new Set();
function mark(op,token,target){
  if(op==='end')stamps.add(token);
  if(op==='clear'){looking=0;seenTargets.push('user')}
  if(approach&&(op==='aim'||op==='approach')){
    const valid=stamps.delete(token)&&(stand?
      Math.abs(target.x-.67)<.05&&Math.abs(target.y-.42)<.18&&
        (op==='aim'||(target.range==='floor'&&Math.abs(target.bottom-.76)<.045)):
      target.range==='floor'&&Math.hypot(target.x-.5,target.y-.51)<.12&&Math.abs(target.bottom-.75)<.08);
    seenTargets.push(valid?op:'mismatch');
    console.log('verified attachment',seenTargets.at(-1));
    if(!valid)return false;
    looking=1;
    if(op==='approach'){walkToken=token;walkStart=performance.now()}
    return true;
  }
  if(op==='aim'){
    const box=target.range==='floor'&&Math.hypot(target.x-.20,target.y-.69)<.085&&Math.abs(target.bottom-.83)<.06;
    const screen=target.range==='screen'&&Math.hypot(target.x-.78,target.y-.37)<.085;
    const ok=stamps.delete(token)&&(screenOn?screen:box);
    seenTargets.push(ok?screenOn?'screen':'box':'mismatch');
    console.log('verified attachment',seenTargets.at(-1));looking=ok?screenOn?2:1:0;
  }
  return true;
}
let pilots=0;
const startDog=parallel&&!xr?((options,emit)=>{
  if(english){walkToken=0;walkStart=0;looking=0;stamps.clear()}
  emit({type:'dogReady'});
  if(options.roomPilot){
    if(!toyTest||!silent)throw Error('wrong pilot');
    emit({type:'roomStatus',phase:6,view:1,visible:true,frames:40});
    const timeout=++pilots===2?setTimeout(()=>emit({type:'roomDone'}),260):null;
    return {stop(){clearTimeout(timeout)},pose(){throw Error('pose in room trial')}};
  }
  let last=0,attempt=0,buttonSent=false;
  let requestedAt=0,carrying=true;
  return {stop(){},pose:(v,c,sight,stroke,toy,room,eyes,dropToy,zone)=>{
    if(v.length!==9)return false;
    if(friend){
      if((sight&&!reflectView)||eyes||room)return false;
      if(toy&&v[7]===3&&!carrying)carrying=true;
      if(dropToy)carrying=false;
      if(v[8]!==last){last=v[8];requestedAt=performance.now()}
      const pose=!last?1:performance.now()-requestedAt<3700?6:v[7];
      emit({type:'body',serial:last,pose,inputs:0,touch:false,sight:!!reflectView&&sight,toy:carrying?5:6});
      return true;
    }
    if(toyTest){
      if(v[7]===7||v[7]===8){
        emit({type:'body',serial:v[8],pose:v[7]===7?10:11,inputs:0,focused:false,touch:stroke,zone:stroke?zone:0,sight:false,toy:0});
        return true;
      }
      if(toy)attempt++;else if(attempt<=26)attempt=0;
      if(stroke&&!buttonSent){
        // Synthetic dashboard gesture reserved for the mock controller test.
        buttonSent=true;emit({type:'toyButton'});
      }
      // Suppress acknowledgement for more than the old 650 ms window.
      emit({type:'body',serial:v[8],pose:attempt>26?3:7,inputs:0,focused:false,touch:false,sight:false,
        toy:attempt>26?2:0,eyes:eyes?2:0});
      return true;
    }
    if(approach&&walkToken){
      const arrived=performance.now()-walkStart>700;
      emit({type:'body',serial:v[8],pose:arrived?1:2,looking:arrived?1:3,goal:walkToken,progress:arrived?3:2,inputs:0,touch:false,sight,toy:0});
      return true;
    }
    if(v[8]!==last||!last||social)emit({type:'body',serial:v[8],pose:v[7]===6?9:v[7],looking,inputs:0,touch:false,sight,toy:toy?2:0});
    last=v[8];return true;
  }};
}):dog?(await import('./frame/dog.mjs')).startDog:undefined;
const windows=process.platform==='win32';
const desktop=windows?await import('./test/english-pc.mjs'):null;
const temp=social||menus?await mkdtemp(windows?desktop.prefix:'./tmp/memory-test-'):null;
const memory=temp?(await import('./core/memory.mjs')).companionMemory(temp):undefined;
if(menus)memory.act({op:'language',text:'sv'});
else if(english)memory.act({op:'language',text:'en'});
else if(memory)memory.act({op:'add',kind:'intresse',text:'Testpersonen samlar på blå tekannor.'});
const picture=approach?boxScene(stand?95:200,desktop?.jpeg,stand):still?Buffer.from(still,'base64'):piano?keyboard(7.5):Buffer.from('synthetic');
const imageCheck=approach||scene||piano?(await import('./adapters/identify.mjs')).identify:undefined;
function square(filter){
  return runTestCommand('/usr/bin/ffmpeg',['-v','error','-f','lavfi','-i','color=c=gray:size=1920x1080','-vf',filter,'-frames:v','1','-c:v','mjpeg','-q:v','2','-f','image2pipe','pipe:1']);
}
// Two fixed landmarks and just one changing subject. No live camera input.
const green=x=>square('drawbox=x=80:y=50:w=90:h=130:color=white:t=fill,drawbox=x=1740:y=850:w=100:h=100:color=black:t=fill,drawbox=x='+x+':y=280:w=520:h=520:color=0x16CD40:t=fill');
const syntheticSquare=sightVoice?green(240):moments?square('drawbox=x=505:y=85:w=910:h=910:color=0x16CD40:t=fill'):null;
const shifted=sightVoice?green(1150):null;
let demoAt,busy=false;
const titleCard=together?runTestCommand('/usr/bin/ffmpeg',['-nostdin','-v','error','-f','lavfi','-i','color=c=0x143246:s=1920x1080','-vf',
  "drawtext=text='INTERSTELLAR':fontsize=115:fontcolor=white:x=485:y=245,drawtext=text='Science fiction   2014   Feature film':fontsize=46:fontcolor=yellow:x=525:y=470,drawtext=text='A mission through a wormhole':fontsize=58:fontcolor=white:x=395:y=620",
  '-frames:v','1','-c:v','mjpeg','-q:v','2','-f','image2pipe','pipe:1']):null;
const parseOffset=spatial?(await import('./frame/dog.mjs')).parseDogAudio:null;
function audioFixture({talk,gaze,roomPilot},emit){
  if(roomPilot&&!talk&&!gaze){
    emit({type:'dogReady'});
    emit({type:'roomStatus',phase:1,view:1,visible:false,frames:0});
    return {stop:()=>new Promise(resolve=>setTimeout(resolve,130))};
  }
  if(!talk||gaze||roomPilot)throw Error('audio test needs only mock speech');
  let left=false;
  emit({type:'dogReady'});
  return {stop(){},pose(_v,centre,sight){
    if(sight)throw Error('unexpected vision');
    left||=centre;
    emit(parseOffset(left?'DOG_AUDIO -1.000 0.000 0.000':'DOG_AUDIO 1.000 0.000 0.000'));
    return true;
  }};
}
// A test can only touch the disposable profile. No access to the live log.
const journal=(speechLog||menus||stand)&&temp?(await import('./core/last-call.mjs')).lastCall(temp):undefined;
if(menus){
  const example=journal.start();
  example.append([{event:'ready',at:Date.now()}]);example.end();
}
const app=await serve({memory,journal,
  Voice:spatial?class{
    constructor(emit){this.emit=emit}
    open(){this.emit({type:'answer',sdp:'test only'})}
    close(){}
  }:undefined,
  streamMirror:moments?async(signal,push)=>{
    const timer=setInterval(()=>{
      const age=performance.now()-demoAt;
      push(sightVoice?(screenOn?shifted:syntheticSquare):still?picture:titleCard||(age>0&&age<1400?picture:syntheticSquare));
    },230);
    await new Promise(resolve=>signal.addEventListener('abort',resolve,{once:true}));
    clearInterval(timer);
  }:undefined,
  consider:together?async()=>'{"act":"pass"}':undefined,
  search:together?async(q,signal,progress,create,place,background)=>{
    if(!background||!/^Interstellar premise characters spoiler free$/i.test(q))throw Error('wrong public query');
    console.log('background started');busy=true;
    try{return await (await import('./adapters/research.mjs')).research(q,signal,progress,create,place,background)}
    finally{busy=false;console.log('background finished')}
  }:undefined,
  readScene:moments?(await import('./adapters/identify.mjs')).readScene:undefined,wifi:identity?async()=>'fictitious-wifi':undefined,
  identify:autoTV?async(jpeg,hint,signal,_,mode,aim)=>{
    console.log('screen test fixture lit',screenOn);
    try{
      await imageCheck(jpeg,hint,signal,_,mode,spot=>{
        console.log('candidate',spot.range==='screen');aim(spot);
      });
    }finally{console.log('screen test finished, cancelled',signal.aborted)}
  }:approach?async(jpeg,hint,signal,create,mode,aim)=>{
    const start=performance.now();
    console.log(stand?'synthetic stand':'synthetic box',mode,hint);
    return imageCheck(jpeg,hint,signal,create,mode,(spot,noun)=>{
      console.log('synthetic floor check',spot.range,Math.round(performance.now()-start),'ms');
      aim(spot,noun);
    });
  }:sightVoice?async(jpeg,hint,signal,create,mode,aim,earlier)=>{
    if(mode==='compare')console.log('test observations',earlier?.age,'ms apart',
      earlier?.jpeg===syntheticSquare?'left':earlier?.jpeg===shifted?'right':'missing',
      jpeg===syntheticSquare?'left':jpeg===shifted?'right':'missing');
    return imageCheck(jpeg,hint,signal,create,mode,aim,earlier);
  }:imageCheck,
  capture:scene?async()=>Buffer.from(scene[Number(screenOn)],'base64'):social?async()=>sightVoice&&screenOn?shifted:moments&&!still?syntheticSquare:picture:undefined,startDog:spatial?audioFixture:dog?(options,emit)=>{
  if(options.gaze||options.talk===!!silent)throw Error('wrong mode');
  let previous='';
  const pet=startDog(options,e=>{
    if(toyTest&&e.type==='body'){
      const state=[e.pose,e.toy,Number(e.focused),e.inputs,e.eyes,e.buttons,e.stage].join('/');
      if(state!==previous)console.log('pose/toy/focus/inputs/eyes/buttons/stage',state);
      previous=state;
    }
    if(toyTest&&e.type==='binding')console.log('bindings',e.frame?'Frame':'Touch',e.code);
    if(toyTest&&e.type==='toyButton')console.log('controller press');
    if(e.type==='dogStatus')console.log('OpenXR',e.width,e.height,e.msaa,e.hz,e.fps,e.p95,e.late);
    if(e.type==='error')console.log('dog',e.code);
    emit(e);
  });
  return {stop:()=>pet.stop(),focus:approach||scene?mark:pet.focus,pose:(v,c,sight,stroke,toy,room,eyes,dropToy,zone)=>{
    if(toyTest&&(sight||room||(xr&&eyes)))return false;
    poses++;if(v[0]>.04)moving++;
    return pet.pose(v,c,sight,stroke,toy,room,eyes,dropToy,zone);
  }};
}:undefined,device:'standalone',testRoute:async(req,res)=>{
  if(together&&req.url==='/busy'){res.end(String(busy));return true}
  if((scene||moments)&&req.url==='/lit'&&req.method==='POST'&&req.headers.origin===app.origin){
    screenOn=true;demoAt=performance.now();res.end();return true;
  }
  if(req.url==='/test'){
    res.setHeader('content-type','text/html');
    if(dog||spatial||menus){
      const page=await readFile('web/index.html','utf8');
      res.end(page.replace('<body>','<body data-device="standalone" data-journal="'+!!journal+'" data-xr="'+!!xr+'" data-only-quiet="'+!!silent+'">').replace('/app.mjs','/test.mjs'));
    }else res.end('<body data-mode="pace" data-device="standalone"><script type="module" src="/test.mjs"></script></body>');
  } else if(req.url==='/test.mjs'){
    res.setHeader('content-type','text/javascript');
    res.end(runner);
  } else if(/^\/clip\/[02789]$/.test(req.url)) {
    res.end(Buffer.from(clips[req.url.at(-1)],'base64'));
  } else if(req.url==='/result' && req.headers.origin===app.origin){
    let text='';
    for await(const chunk of req) if(text.length<600) text+=chunk;
    res.end();
    console.log(text.slice(0,600).replace(/[\r\n\x1b]/g,''));
    if(menus&&!windows)measureMenu(text);
    if(['PASS','FAIL'].includes(text)) done.resolve(text==='PASS');
  } else return false;
  return true;
}});
const qmlFile='./tmp/FrameAI-'+process.pid+'.qml';
let qt,exited;
const timeout=setTimeout(()=>done.resolve(false),parallel?180000:105000);
try {
  if(windows)qt=await desktop.launch(app.origin);
  else{
    const page=(await readFile('frame/FrameAI.qml','utf8')).replace('http://127.0.0.1:8765',app.origin).replace('testOnly: false','testOnly: true');
    await writeFile(qmlFile,page,{mode:0o600,flag:'wx'});
    const args=menus?['-name','frameai','-qwindowicon',process.cwd()+'/frameai.png']:[];
    qt=spawn('qml6',[...args,qmlFile],{stdio:'ignore'});
  }
  exited=once(qt,'exit');
  exited.then(()=>done.resolve(false));
  const success=await done.promise;
  if(menus&&success&&readdirSync(temp).includes('bosse-last.jsonl'))throw Error('Delete log left the file in place');
  if(speechLog&&journal&&success){
    const rows=(await readFile(temp+'/bosse-last.jsonl','utf8')).trim().split('\n').map(line=>JSON.parse(line));
    const count=k=>rows.filter(r=>r.event===k).length;
    const replies=rows.filter(r=>r.event==='dog').map(r=>r.text);
    console.log(JSON.stringify({heard:count('heard'),replies,interrupted:count('cancelled'),
      images:count('image_ack'),imageResponses:rows.filter(r=>r.imageTokens>0).length,
      audio:count('audio_detected'),voices:count('voice_switched')}));
    if(rows[0]?.locale!=='sv'||!count('heard')||!count('image_ack')||count('language')||!count('audio_detected')||
       rows.at(-1)?.event!=='closed'||replies.length!==4||!/^röd\b/iu.test(replies[2])||!/^gul\b/iu.test(replies[3])||
       rows.some(r=>!Number.isFinite(Date.parse(r.time))||JSON.stringify(r).includes('data:image/')))process.exitCode=1;
  }
  if(menus&&!windows&&success)console.log('Single visible Qt window, FrameAI icon 256x256');
  if(dog)console.log('poses',poses,'jaw active',moving);
  if(approach&&!(stand?['approach','aim approach']:['aim approach']).includes(seenTargets.join(' ')))process.exitCode=1;
  if(stand&&journal&&success){
    const stages=(await readFile(temp+'/bosse-last.jsonl','utf8')).trim().split('\n').map(s=>JSON.parse(s)).filter(r=>r.event==='walk').map(r=>r.action);
    console.log('Walk log',stages.join(' '));
    if(stages.join(' ')!=='sent walking arrived')process.exitCode=1;
  }
  if(scene&&!objects){
    const sequence=seenTargets.filter((x,i)=>x!==seenTargets[i-1]).join(' ');
    console.log('target sequence',sequence);
    if(sequence!==(autoTV?'screen':'box screen user'))process.exitCode=1;
  }
  if(!success||(dog&&(poses<30||(autoTV?false:silent?moving!==0:!moving)))) process.exitCode=1;
} finally {
  clearTimeout(timeout);
  await app.close();
  if (qt && qt.exitCode===null && !qt.signalCode) {
    qt.kill();
    setTimeout(()=>{if(qt.exitCode===null && !qt.signalCode) qt.kill('SIGKILL');},3000).unref();
    await exited;
  }
  if(temp){
    journal?.remove();
    await unlink(temp+'/companion-01/memory.json');
    await rmdir(temp+'/companion-01');
    await rmdir(temp);
  }
  if(windows)await desktop.cleanup();
  else await unlink(qmlFile).catch(()=>{});
}
