import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {ssh,sshArgs} from './peer.mjs';

import {login} from './transport.mjs';
const child=spawn(ssh,[...sshArgs(),'-L','localhost:1455:localhost:1455','frame',login],
  {windowsHide:true,stdio:['ignore','inherit','inherit']});
const [code]=await once(child,'exit');
process.exitCode=code??1;
