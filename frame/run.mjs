import {execute} from './manage.mjs';
const command=process.argv[2]?.toLowerCase();
if (command==='direkt') await import('./direct.mjs');
else {
  const actions=new Map([['status','status'],['installera','install'],['uppdatera','update'],['kontroll','check'],['meny','menu'],['sokstod','search'],
    ['logga-in','login'],['logga-ut','logout'],['starta','start'],['avinstallera','remove']]);
  if(actions.has(command)) await execute(actions.get(command));
  else console.log('FrameAI.cmd direkt | status | installera | uppdatera | meny | sokstod | kontroll | logga-in | starta | logga-ut | avinstallera');
}
