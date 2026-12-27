import {existsSync} from 'node:fs';
import {resolve} from 'node:path';

export function strictArgs(config) {
  if (!config || !existsSync(config)) throw Error('FRAMEAI_SSH_CONFIG saknas');
  return ['-T','-F',resolve(config).replaceAll('\\','/'),'-o','BatchMode=yes',
    '-o','StrictHostKeyChecking=yes','-o','ConnectTimeout=6','-o','ServerAliveInterval=4',
    '-o','ServerAliveCountMax=2','-o','ForwardAgent=no','-o','ExitOnForwardFailure=yes'];
}
export const ssh='C:/Program Files/Git/usr/bin/ssh.exe';

// The browser runs on Windows. The official login server and its credentials
// stay on Frame. Forward only the local callback for the life of this process.
export const login=String.raw`set -eu
umask 077
ulimit -c 0
cd "$HOME/.frameai"
test "$(cat .frameai-owner)" = frameai-arm64-v1
exec 9>.lock
flock -n 9 || { echo "FrameAI is busy. Close the other session first." >&2; exit 1; }
if ss -H -ltn 'sport = :1455' | grep -q .; then echo "Port 1455 on Frame is busy" >&2; exit 1; fi
unset CODEX_API_KEY OPENAI_API_KEY OPENAI_BASE_URL
export HOME=$PWD CODEX_HOME=$PWD/codex-home XDG_CACHE_HOME=$PWD/cache
export XDG_CONFIG_HOME=$PWD/config XDG_STATE_HOME=$PWD/state XDG_DATA_HOME=$PWD/data
export TMPDIR=$PWD/tmp PATH=$PWD:$PATH BROWSER=/bin/true LANG=C.UTF-8
exec ./codex login -c 'forced_login_method="chatgpt"' -c 'cli_auth_credentials_store="file"'`;
export const manageCommand="exec python3 -c 'import json,sys;exec(json.loads(sys.stdin.readline()))'";
export const deployCommand="exec python3 -c 'import json,sys;code,op,files=json.load(sys.stdin);exec(code)'";
