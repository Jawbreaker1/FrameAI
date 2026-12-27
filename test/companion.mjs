// Explicit, synthetic integration test against the headset's ChatGPT login.
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {ssh,sshArgs} from '../frame/peer.mjs';
const source=readFileSync(new URL('./companion-probe.mjs',import.meta.url));
const cmd='set -eu; umask 077; ulimit -c 0; cd "$HOME/.frameai"; test -f .frameai-owner; '+
  'exec 9>.lock; flock -n 9 || exit 2; export HOME=$PWD PATH=$PWD:$PATH CODEX_HOME=$PWD/codex-home '+
  'XDG_CACHE_HOME=$PWD/cache XDG_STATE_HOME=$PWD/state XDG_DATA_HOME=$PWD/data XDG_CONFIG_HOME=$PWD/config TMPDIR=$PWD/tmp '+
  'QT_QPA_PLATFORM=offscreen QT_QUICK_BACKEND=software LANG=C.UTF-8; exec ./node --input-type=module -'+
  (process.argv.includes('--local')?' --local':'');
const result=spawnSync(ssh,[...sshArgs(),'-o','ClearAllForwardings=yes','frame',cmd],{
  input:source,stdio:['pipe','inherit','inherit'],windowsHide:true,timeout:65000
});
if(result.error)throw result.error;
process.exitCode=result.status??1;
