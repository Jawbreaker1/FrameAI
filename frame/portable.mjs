// This module is included verbatim in the portable installer. Node built-ins only.
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';

const hash=b=>createHash('sha256').update(b).digest('hex');
const help='node FrameAI-Companion.mjs --check | --credits | status | install | update | login | remove --confirm';

export function decode(bytes,expected) {
  if(hash(bytes)!==expected)throw Error('Damaged FrameAI package');
  const data=JSON.parse(gunzipSync(bytes,{maxOutputLength:32*1024*1024}));
  const {app,dog,manager,deploy,modelHash,voiceHash}=data;
  const audio=/const packed='([A-Za-z0-9+/=]+)';/.exec(app?.['web/canine.mjs']);
  if(!manager||!deploy||!app?.['start.py']||!app['server.mjs']||!dog?.['dog.cpp']||!dog.labrador||
     !audio||hash(Buffer.from(audio[1],'base64'))!==voiceHash)throw Error('Incomplete Companion app');
  const model=Buffer.from(dog.labrador,'base64');
  if(hash(model)!==modelHash||dog.sha!==modelHash)throw Error('Incorrect Labrador file');
  const raw=gunzipSync(model,{maxOutputLength:44115070});
  if(raw.length!==44115070||raw.toString('ascii',0,8)!=='FRAMEK10')throw Error('Incorrect Labrador version');
  return data;
}

export function dispatch(data,args,send) {
  const [action,flag]=args;
  if(action==='remove'?(args.length!==2||flag!=='--confirm'):
      (args.length!==1||!['status','install','update','login'].includes(action)))throw Error(help);
  if(action==='login')return send('login');
  const manage=(op,files='')=>send('manage',JSON.stringify(data.manager+'manage("'+op+'")\n')+'\n'+files);
  if(action==='install'||action==='update'){
    manage(action,JSON.stringify(data.app));
    manage('search');
    send('deploy',JSON.stringify([data.deploy,'build',data.dog]));
    if(action==='install')console.log('Next, run node FrameAI-Companion.mjs login');
  }else manage(action);
}

export function run({bytes,expected,credits,ssh,strictArgs,manageCommand,deployCommand,login},args=process.argv.slice(2)){
  if(!args.length||args.length===1&&args[0]==='--help')return console.log(help);
  if(args.length===1&&args[0]==='--credits')return console.log(credits.join('\n'));
  const data=decode(bytes,expected);
  if(args.length===1&&args[0]==='--check')
    return console.log('Verified FrameAI Companion, Labrador K10 and dog sounds. No headset connection.');
  dispatch(data,args,(task,input)=>{
    const commands={manage:manageCommand,deploy:deployCommand,login};
    const options=task==='login'?['-L','localhost:1455:localhost:1455']:['-o','ClearAllForwardings=yes'];
    // Require an explicit profile on this PC. Never consult a nearby Git checkout.
    const child=spawnSync(ssh,[...strictArgs(process.env.FRAMEAI_SSH_CONFIG),...options,'frame',commands[task]],
      {input,windowsHide:true,stdio:['pipe','inherit','inherit'],timeout:task==='login'?600000:300000});
    if(child.error)throw child.error;
    if(child.status!==0)throw Error('FrameAI '+task+' failed. Check status before retrying.');
  });
}
