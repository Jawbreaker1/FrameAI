// Only the packaged scene and the explicit silent room trial may be launched.
import {focusLine} from '../core/focus.mjs';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {fileURLToPath} from 'node:url';
import {dirname,join} from 'node:path';
import {readFileSync,lstatSync} from 'node:fs';

// The audio mixer consumes only a transient head-relative vector in metres.
export function parseDogAudio(line){
  if(line==='DOG_AUDIO paused')return {type:'dogAudio',offset:null};
  if(!/^DOG_AUDIO(?: -?\d{1,2}\.\d{3}){3}$/.test(line))return;
  const offset=line.split(' ').slice(1).map(Number);
  if(Math.hypot(...offset)<100)return {type:'dogAudio',offset};
}

export function parseWalkRejection(line){
  const match=/^DOG_WALK ([1-9]\d{0,9}) (unstable|floor|range)$/.exec(line);
  if(match&&Number(match[1])<=2147483647)return {type:'walkRejected',goal:Number(match[1]),reason:match[2]};
}

export function parseDogBinding(line){
  const match=/^DOG_BIND ([01]) (-?\d+)(?: inputs=(2|6|7|8) haptics=([01]))?$/.exec(line);
  if(!match)return;
  const event={type:'binding',frame:match[1]==='1',code:Number(match[2])};
  if(match[3])Object.assign(event,{inputs:Number(match[3]),haptics:match[4]==='1'});
  return event;
}

export function startDog({gaze,talk,roomPilot=false},emit){
  if(roomPilot&&(gaze||talk))throw Error('Silent room trial only');
  const program=roomPilot?'room-dog':'dog';
  const dir=fileURLToPath(new URL('../dog/',import.meta.url));
  const home=dirname(dirname(dir.slice(0,-1)));
  if(lstatSync(dir.slice(0,-1)).isSymbolicLink()||!lstatSync(join(dir,program)).isFile()||
     readFileSync(join(dir,'.owner'),'utf8')!=='FrameAI-Dog-v1')throw Error('Missing floor test');
  // SteamVR finds its active runtime under the user's real OpenXR config directory.
  const env={...process.env,HOME:home,DISPLAY:process.env.DISPLAY||':0'};
  for(const name of ['CODEX_HOME','XDG_CONFIG_HOME','XDG_CACHE_HOME','XDG_STATE_HOME','XDG_DATA_HOME'])delete env[name];
  const p=spawn('./'+program,[roomPilot?'--silent':gaze?'eyes':'sofa'],{cwd:dir,env,stdio:['pipe','pipe','ignore']});
  // The next session must not race the native process's .run lock.
  const exited=new Promise(resolve=>p.once('close',resolve));
  let closed=false,worn=false;
  const fail=code=>{if(!closed)emit({type:'error',stage:'Companion',code});};
  const timer=setTimeout(()=>fail('DOG_TIMEOUT'),18000);
  p.on('error',()=>fail('DOG_START'));
  p.stdin.on('error',()=>fail('DOG_EXIT'));
  p.once('close',code=>{
    clearTimeout(timer);
    if(!closed&&roomPilot&&code===0){emit({type:'roomDone'});return}
    fail(code===0?'DOG_EXIT':'DOG_START');
  });
  const reader=createInterface({input:p.stdout});
  reader.on('line',line=>{
    if(closed)return;
    if(line==='DOG_READY'){
      clearTimeout(timer);emit({type:'dogReady'});
    }
    if(roomPilot){
      if(/^ROOM_STATUS [1-6] [01] (-1|0|1) [0-9]{1,5}$/.test(line)){
        const [,phase,visible,view,frames]=line.split(' ').map(Number);
        emit({type:'roomStatus',phase,visible:!!visible,view,frames});
      }
      return;
    }
    if(talk&&line.startsWith('DOG_AUDIO ')){
      const message=parseDogAudio(line);
      if(message)emit(message);
      return;
    }
    if(line==='DOG_FETCH'){emit({type:'toyButton'});return}
    if(line.startsWith('DOG_BIND ')){
      const value=parseDogBinding(line);
      if(value)emit(value);
      return;
    }
    if(line.startsWith('DOG_VIEW ')){
      const [epoch,x,z,yaw]=line.split(' ').slice(1).map(Number);
      emit({type:'bearing',epoch,x,z,yaw,paused:line==='DOG_VIEW paused'});return;
    }
    if(line.startsWith('DOG_WALK ')){
      const failed=parseWalkRejection(line);
      if(failed)emit(failed);
      return;
    }
    if(line.startsWith('DOG_BODY ')){
      const [serial,pose,inputs,touch,sight,toy=0,eyes=0,buttons=0,stage=0,looking=0,order=0,scratch=0,goal=0,progress=0]=line.split(' ').slice(1).map(Number);
      if([serial,pose,inputs,touch,sight,toy,eyes,buttons,stage].every(Number.isInteger)&&pose>=0&&pose<=11&&touch>=0&&touch<=5)
        emit({type:'body',serial,pose,buttons,stage,
          ...(sight&&Number.isSafeInteger(goal)&&goal>0&&[1,2,3,4].includes(progress)?{goal,progress}:{}),
          looking:[1,2,3,4].includes(looking)?looking:0,floorOrder:sight&&[1,3,4].includes(looking)&&[1,2].includes(order)?order:0,eyes:eyes>=0&&eyes<=4?eyes:0,toy:toy>=0&&toy<=6?toy:0,inputs:inputs&3,handSource:(inputs>>3)&3,focused:!(inputs&4),touch:!!touch,scratch:!!touch&&scratch===1,zone:touch,sight:!!sight});
      return;
    }
    if(!line.startsWith('DOG_STATUS '))return;
    const values=line.split(' ').slice(1).map(Number);
    if(values.length!==10||!values.every(Number.isFinite))return;
    const [present,enabled,tracked,hz,fps,p95,late,width,height,msaa]=values;
    if(worn&&!present)return fail('HEADSET_OFF');
    worn=!!present;
    emit({type:'dogStatus',enabled:!!enabled,tracked:!!tracked,hz,fps,p95,late,width,height,msaa});
  });
  return {
    focus(op,id,spot){
      const line=focusLine(op,id,spot);
      if(!talk||!line||closed||!p.stdin.writable||p.stdin.writableNeedDrain)return false;
      p.stdin.write(line+'\n');
      return true;
    },
    pose(data,center,sight=false,stroke=false,toy=false,room=false,eyes=false,dropToy=false,strokeZone=1,haptics=2){
      if(roomPilot||closed||!p.stdin.writable)return false;
      if(p.stdin.writableNeedDrain)return true;
      const move=data.length===9?' '+data[7]+' '+data[8]:'';
      const face=data.length>=7?' '+data[5]+' '+data[6].toFixed(3):'';
      p.stdin.write(data.slice(0,5).map(v=>v.toFixed(3)).join(' ')+' '+((talk?(sight?3:1):0)|(stroke?4|(strokeZone<<7):0)|(toy?8:0)|(room&&sight?16:0)|(eyes?32:0)|(dropToy?64:0)|((haptics&3)<<10))+' '+Number(center)+face+move+'\n');
      return true;
    },
    stop(){
      if(closed)return exited;
      closed=true;clearTimeout(timer);reader.close();p.stdin.end();
      if(p.exitCode!==null||p.signalCode)return exited;
      const terminate=setTimeout(()=>{if(p.exitCode===null)p.kill('SIGTERM');},1200);
      const force=setTimeout(()=>{if(p.exitCode===null)p.kill('SIGKILL');},3800);
      terminate.unref();force.unref();
      exited.then(()=>{clearTimeout(terminate);clearTimeout(force);});
      return exited;
    }
  };
}
