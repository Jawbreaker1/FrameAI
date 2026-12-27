import {once} from 'node:events';
import {serve} from '../server.mjs';
import {peer} from './peer.mjs';

const api=await serve({device:'direct'});
try {
  const qt=peer(api.origin);
  const close=()=>qt.stdin.end();
  for (const signal of ['SIGINT','SIGTERM']) process.once(signal,close);
  console.log('FrameAI på headsetet. Välj Starta där. Stäng fönstret eller tryck Ctrl+C här för att avsluta.');
  const [code]=await once(qt,'exit');
  if (code) process.exitCode=1;
} finally { await api.close(); }
