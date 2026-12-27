import {identify} from './adapters/identify.mjs';
for(const [x,expected] of [[7.5,'C'],[10.5,'F'],[8,'?'],[null,'?']]){
  const jpeg=keyboard(x),start=Date.now();
  try{
    const reply=await identify(jpeg,'',AbortSignal.timeout(18000),undefined,'point');
    const actual=reply.startsWith('Tentative')?JSON.parse(reply.slice(reply.indexOf('{'))).target.match(/\b([A-G])(?:\d+)?\b/)?.[1]:'?';
    console.log('synthetic',x===null?'none':x,'expected',expected,'result',actual,'ms',Date.now()-start);
    if(actual!==expected)process.exitCode=1;
  }catch(e){console.log('test failed',e?.info?.code||e.name);process.exitCode=1}
}
