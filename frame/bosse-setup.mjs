import {fileURLToPath} from 'node:url';
import {setup} from './bosse-github.mjs';

try {
  if(process.argv.length!==2)throw Error('Usage: npm run bosse:setup');
  const path=await setup(fileURLToPath(new URL('../dist/',import.meta.url)));
  console.log('Verified installer at',path);
  console.log('Next, run node dist/FrameAI-Companion.mjs --check and follow the README.');
}catch(error){
  console.error(error.message);
  process.exitCode=1;
}
