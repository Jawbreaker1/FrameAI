// Opt-in subscription check on Frame. Fabricated pixels and dialogue only.
// Both views have the same background and box centre to within a few pixels.
import {identify,consider} from './adapters/identify.mjs';
import {parseIdea} from './core/curiosity.mjs';

const a=boxScene(200),b=boxScene(100);
const context={samtal:['Jag har gömt en överraskning någonstans.'],minnen:[],tidigare:[],explore:true};
const start=performance.now();
const result=await identify(b,'randig låda',AbortSignal.timeout(22000),undefined,'compare',undefined,{jpeg:a,age:4100});
const moved=!!result?.includes('"range":"looks farther away"');
console.log('fixed background, receding subject',moved?'farther':'not confirmed',Math.round(performance.now()-start),'ms');
const then=performance.now();
const proposal=parseIdea(await consider(a,context,AbortSignal.timeout(17000)),context);
console.log('spontaneous choice',proposal?.act||'pass',proposal?.spot?.range||'no aim',Math.round(performance.now()-then),'ms');
// Abstaining from a spontaneous reaction is valid. No research or body action is executed.
if(!moved)process.exitCode=1;