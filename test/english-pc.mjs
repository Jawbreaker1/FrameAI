// Windows equivalent of the offscreen Frame test. No physical input or playback.
import {spawn,execFileSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname,basename,resolve} from 'node:path';

export const prefix=join(tmpdir(),'frameai-english-');
let profile;
export async function launch(origin){
  const exe=[join(process.env.ProgramFiles,'Google/Chrome/Application/chrome.exe'),
    join(process.env['ProgramFiles(x86)'],'Microsoft/Edge/Application/msedge.exe')].find(existsSync);
  if(!exe)throw Error('Missing Chrome or Edge');
  profile=await mkdtemp(prefix);
  return spawn(exe,['--headless=new','--no-first-run','--disable-background-networking',
    '--disable-extensions','--mute-audio','--autoplay-policy=no-user-gesture-required',
    '--user-data-dir='+profile,origin+'/test'],{windowsHide:true,stdio:'ignore'});
}
export async function cleanup(){
  if(profile&&dirname(resolve(profile))===resolve(tmpdir())&&/^frameai-english-[a-zA-Z0-9]{6}$/.test(basename(profile)))
    await rm(profile,{recursive:true,force:true,maxRetries:10,retryDelay:150});
}
export function jpeg(pixels){
  if(pixels.length!==640*360*3)throw Error('Invalid test image size');
  const bgr=Buffer.from(pixels);
  for(let i=0;i<bgr.length;i+=3)[bgr[i],bgr[i+2]]=[bgr[i+2],bgr[i]];
  const script=`
    $ErrorActionPreference='Stop'
    Add-Type -AssemblyName System.Drawing
    $data=[System.IO.MemoryStream]::new()
    [Console]::OpenStandardInput().CopyTo($data)
    $format=[System.Drawing.Imaging.PixelFormat]::Format24bppRgb
    $bitmap=[System.Drawing.Bitmap]::new(640,360,$format)
    $bits=$bitmap.LockBits([System.Drawing.Rectangle]::new(0,0,640,360),'WriteOnly',$format)
    [System.Runtime.InteropServices.Marshal]::Copy($data.ToArray(),0,$bits.Scan0,[int]$data.Length)
    $bitmap.UnlockBits($bits)
    $out=[System.IO.MemoryStream]::new()
    $bitmap.Save($out,[System.Drawing.Imaging.ImageFormat]::Jpeg)
    $out.WriteTo([Console]::OpenStandardOutput())
    $bitmap.Dispose()
  `;
  return execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',script],{input:bgr,windowsHide:true});
}
