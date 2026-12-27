// Build an integrated Windows installer locally. No GitHub, SSH profile or user data.
import {gzipSync} from 'node:zlib';
import {readFileSync,mkdirSync,writeFileSync,lstatSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {manifest,paths,digest,verifyLocal} from './bosse-files.mjs';
import {bundle} from './manage.mjs';
import {buildFiles} from '../companion/build-files.mjs';
import {bosseIcon} from '../web/icon.mjs';
import {decode} from './portable.mjs';

const read=file=>readFileSync(new URL(file,import.meta.url),'utf8').replaceAll('\r\n','\n');
verifyLocal();
const bytes=gzipSync(JSON.stringify({
  manager:read('bootstrap.py')+'\n'+read('manage.py')+'\nICON_SVG='+JSON.stringify(bosseIcon())+'\n',
  app:bundle(),deploy:read('../companion/deploy.py'),dog:buildFiles('build',paths.model),
  modelHash:manifest.model[1],voiceHash:manifest.voice[1]
}));
const expected=digest(bytes);
decode(bytes,expected);
// Include only the three local, dependency-free modules used by this CLI.
const source=['// FrameAI Companion for Windows. Run with --help or --credits.',
  ...['transport.mjs','credits.mjs','portable.mjs'].map(read),
  "try { run({credits,ssh,strictArgs,manageCommand,deployCommand,login,expected:'"+expected+"',",
  "bytes:Buffer.from('"+bytes.toString('base64')+"','base64')}); }",
  'catch(error){console.error(error.message);process.exitCode=1;}\n'
].join('\n');
const sha=digest(source);
const dist=join(dirname(fileURLToPath(import.meta.url)),'..','dist');
const folder=join(dist,sha.slice(0,12));
for(const dir of [dist,folder]){
  if(!lstatSync(dir,{throwIfNoEntry:false}))mkdirSync(dir,{mode:0o700});
  if(!lstatSync(dir).isDirectory()||lstatSync(dir).isSymbolicLink())throw Error('Unexpected distribution folder');
}
const out=join(folder,'FrameAI-Companion.mjs');
const existing=lstatSync(out,{throwIfNoEntry:false});
if(!existing)writeFileSync(out,source,{mode:0o600,flag:'wx'});
else if(!existing.isFile()||digest(readFileSync(out))!==sha)throw Error('Refusing to overwrite '+out);
console.log(out,'\nSHA-256',sha);
