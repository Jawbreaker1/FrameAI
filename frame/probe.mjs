import {Rpc} from '../adapters/codex.mjs';

const rpc=new Rpc();
try {
  const init=await rpc.request('initialize',{
    clientInfo:{name:'frameai',title:'FrameAI',version:'0.1.0'},
    capabilities:{experimentalApi:true,requestAttestation:false}
  });
  rpc.send({method:'initialized',params:{}});
  const account=await rpc.request('account/read',{refreshToken:false});
  const {voices}=await rpc.request('thread/realtime/listVoices');
  console.log(JSON.stringify({os:init.platformOs,arch:process.arch,
    chatgpt:account.account?.type==='chatgpt',v2:voices.v2.length,voice:voices.defaultV2}));
} catch(e) { console.error(e.info||'ARM_PROBE_FAILED'); process.exitCode=1; }
finally { await rpc.close(); }
