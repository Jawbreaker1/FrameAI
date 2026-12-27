// Run from Windows. Transfers source files plus the optional private Labrador bundle and runs the fixed local Companion commands.
import {spawnSync} from 'node:child_process';
import {readFileSync as read} from 'node:fs';
import {deployCommand} from '../frame/transport.mjs';
import {buildFiles} from './build-files.mjs';
import {verifyLocal,paths} from '../frame/bosse-files.mjs';
import {ssh,sshArgs} from '../frame/peer.mjs';
const op=process.argv[2]??'status';
if(!['build','room-build','start','stop','status','center','test','bench','geometry','openxr','remove'].includes(op)) throw Error('build, room-build, test, bench, geometry, start, openxr, center, status, stop, remove');
const file=f=>read(new URL(f,import.meta.url),'utf8');
const bosse=op==='build'&&process.argv[3]==='--bosse';
if(bosse)verifyLocal();
const files=buildFiles(op,bosse?paths.model:process.argv[3]);
const child=spawnSync(ssh,[...sshArgs(),'-o','ClearAllForwardings=yes','frame',
  deployCommand],{
  input:JSON.stringify([file('deploy.py'),op,files]),windowsHide:true,stdio:['pipe','inherit','inherit'],timeout:180000});
if(child.error)throw child.error;
process.exitCode=child.status??1;
