import {spawn} from 'node:child_process';
import {readFile} from 'node:fs/promises';

// Image2pipe may split a JPEG anywhere. This parser is only fed the MJPEG encoder below.
export function jpegStream(push){
  let pending=Buffer.alloc(0);
  const marker=Buffer.from([255,217]);
  return chunk=>{
    let offset=Math.max(0,pending.length-1);
    pending=Buffer.concat([pending,chunk]);
    for(;;){
      const end=pending.indexOf(marker,offset);
      if(end<0)break;
      if(pending.length>=4&&pending.readUInt16BE()===0xffd8)push(Buffer.from(pending.subarray(0,end+2)));
      pending=pending.subarray(end+2);offset=0;
    }
    if(pending.length>3*1024*1024)throw Error('OVERSIZE');
  };
}

export const sampleFilter=[
  "select='gte(n,6)*not(mod(n-6,7))'",
  'format=yuv420p','blackframe=amount=0:threshold=25',
  'metadata=mode=select:key=lavfi.blackframe.pblack:value=99:function=less',
  'scale=iw:ih:in_range=tv:out_range=pc,format=yuvj420p'
].join(',');

export async function streamMirror(signal,push){
  if((await readFile('/sys/class/video4linux/video99/name','utf8')).trim()!=='SteamVR')throw Error('NO_MIRROR');
  signal.throwIfAborted();
  const child=spawn('/usr/bin/ffmpeg',[
    '-nostdin','-loglevel','error','-filter_threads','2','-f','v4l2','-i','/dev/video99',
    '-an','-vf',sampleFilter,'-fps_mode','passthrough','-threads','2','-c:v','mjpeg','-q:v','3',
    '-flush_packets','1','-f','image2pipe','pipe:1'
  ],{stdio:['ignore','pipe','ignore']});
  const stop=()=>child.kill('SIGKILL');
  const read=jpegStream(push);
  signal.addEventListener('abort',stop,{once:true});
  try{
    await new Promise((resolve,reject)=>{
      child.once('error',reject);child.once('close',resolve);
      child.stdout.on('error',stop);
      child.stdout.on('data',data=>{
        if(!signal.aborted)try{read(data)}catch{stop()}
      });
    });
  }finally{signal.removeEventListener('abort',stop)}
}
