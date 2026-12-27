import {execFile} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {promisify} from 'node:util';

const run=promisify(execFile);

// The first SteamVR mirror frame can be a cleared buffer. Wait for content,
// accept at most one frame, and stop after 45 source frames or the timeout.
export const viewFilter=[
  "trim=end_frame=45,select='gte(n,6)'",
  'scale=1280:-2,format=yuv420p',
  'blackframe=amount=0:threshold=25',
  'metadata=mode=select:key=lavfi.blackframe.pblack:value=99:function=less',
  'scale=iw:ih:in_range=tv:out_range=pc,format=yuvj420p'
].join(',');

// The existing SteamVR mirror only. Never open tracking sensors or try another device.
// Keep the full mirror for explicit questions. The realtime channel still gets
// a separately sized copy; the independent inspection sees the original.
export const detailFilter=viewFilter.replace('scale=1280:-2,','');
export async function captureView(signal,detail=false) {
  const name=await readFile('/sys/class/video4linux/video99/name','utf8');
  if(name.trim()!=='SteamVR') throw Error('NO_MIRROR');
  const {stdout}=await run('/usr/bin/ffmpeg',[
    '-nostdin','-hide_banner','-loglevel','error','-f','v4l2','-i','/dev/video99',
    '-frames:v','1','-an','-vf',detail?detailFilter:viewFilter,'-threads','2',
    '-c:v','mjpeg','-q:v',detail?'2':'3','-f','image2pipe','pipe:1'
  ],{encoding:'buffer',timeout:4500,killSignal:'SIGKILL',maxBuffer:3*1024*1024,signal});
  if(!stdout.length)throw Error('BLACK_VIEW');
  if(stdout.length<4||stdout.readUInt16BE()!==0xffd8||stdout.readUInt16BE(stdout.length-2)!==0xffd9)
    throw Error('NO_FRAME');
  return stdout;
}

// Registered only by the on-device launcher. A new page revokes the previous grant.
export function companionRoutes(capture=captureView) {
  let key, pending;
  return async (req,res)=>{
    const send=(status,body='',type='text/plain')=>{
      res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store'});
      res.end(body);
      return true;
    };
    const h=req.headers;
    if(req.url==='/companion'&&req.method==='GET'){
      if(h['sec-fetch-site']!=='same-origin'||h['sec-fetch-mode']!=='navigate')return send(403);
      const html=await readFile(new URL('../web/vision.html',import.meta.url),'utf8');
      key=randomUUID();
      return send(200,html.replace('FRAMEAI_GRANT',key),'text/html; charset=utf-8');
    }
    if(req.method==='GET'&&['/vision.mjs','/vision-item.mjs','/vision.css'].includes(req.url)){
      const file=await readFile(new URL('../web'+req.url,import.meta.url));
      return send(200,file,req.url.endsWith('.css')?'text/css':'text/javascript');
    }
    if(req.url!=='/companion/view')return false;
    if(req.method!=='POST'||!key||h['x-frameai-grant']!==key||
       h.origin!=='http://'+h.host||h['sec-fetch-site']!=='same-origin')return send(403);
    if(pending)return send(409);
    const controller=pending=new AbortController();
    const abort=()=>controller.abort();
    res.once('close',abort);
    try{
      const data=await capture(controller.signal);
      if(!res.destroyed)send(200,data,'image/jpeg');
    }catch(error){
      if(!res.destroyed)send(error.message==='BLACK_VIEW'?422:503);
    }finally{
      res.off('close',abort);
      pending=null;
    }
    return true;
  };
}
