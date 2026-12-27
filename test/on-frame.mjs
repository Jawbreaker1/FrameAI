import {spawnSync} from 'node:child_process';
import {ssh,sshArgs} from '../frame/peer.mjs';
import {readFileSync} from 'node:fs';

// Explicit opt-in; visits only the existing installation. No files on Frame.
if(!['--espresso','--keys','--ideas','--scene','--background','--depth'].includes(process.argv[2]))throw Error('Use --depth, --background, --espresso, --keys, --scene or --ideas');
const read=name=>readFileSync(new URL(name,import.meta.url),'utf8');
const source=process.argv[2]==='--depth'?read('./box-image.mjs')+'\n'+read('./depth-fixture.mjs'):process.argv[2]==='--background'?read('./background-fixture.mjs'):process.argv[2]==='--espresso'?read('./espresso-fixtures.mjs'):process.argv[2]==='--ideas'?read('./idea-fixture.mjs'):
  read('./keyboard-image.mjs')+'\n'+read(process.argv[2]==='--scene'?'./scene-fixture.mjs':'./keyboard-fixtures.mjs');
const r=spawnSync(ssh,[...sshArgs(),'-o','ClearAllForwardings=yes','frame',
  'set -eu; cd "$HOME/.frameai"; test "$(cat .frameai-owner)" = frameai-arm64-v1; umask 077; ulimit -c 0; '+
  'export HOME=$PWD CODEX_HOME=$PWD/codex-home PATH=$PWD:$PATH TMPDIR=$PWD/tmp; exec ./node --input-type=module'],
  {input:source,stdio:['pipe','inherit','inherit'],windowsHide:true,timeout:130000});
if(r.error)throw r.error;
process.exitCode=r.status??1;
