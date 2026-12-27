import { Rpc, handshake } from './adapters/codex.mjs';

const rpc = new Rpc();
try {
  console.log(JSON.stringify(await handshake(rpc), null, 2));
  console.log('Lokalt protokoll OK. Ingen röstsession startad.');
} catch (e) {
  console.error(e.info ?? { code:'PROBE_FAILED' });
  process.exitCode = 1;
} finally {
  await rpc.close();
}
