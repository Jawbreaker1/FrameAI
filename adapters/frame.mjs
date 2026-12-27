import {spawn} from 'node:child_process';
import {sshConfig} from '../frame/peer.mjs';
import {existsSync} from 'node:fs';
import {resolve} from 'node:path';
import {WebSocketServer, WebSocket} from 'ws';

// Only these fixed audio commands run on Frame. No user text or SDP enters SSH.
const remote = `exec python3 -u -c '
import os, select, subprocess, sys, time, fcntl, termios, array
probe=len(sys.argv)>1 and sys.argv[1]=="silence"
opts=["--raw","--format=s16le","--rate=24000","--channels=1","--latency-msec=35","--process-time-msec=10","--client-name=FrameAI"]
speaker=subprocess.Popen(["pacat","--playback"]+opts,stdin=subprocess.PIPE,stdout=subprocess.DEVNULL,bufsize=0)
mic=None
pending=array.array("i",[0])
report=time.monotonic()+1
high=0
try:
    if probe:
        os.write(1,bytes(2))
    else:
        mic=subprocess.Popen(["parec"]+opts,stdin=subprocess.DEVNULL)
    while speaker.poll() is None and (probe or mic.poll() is None) and select.select([0],[],[],8)[0]:
        chunk=os.read(0,4096)
        if not chunk: break
        fcntl.ioctl(speaker.stdin.fileno(),termios.FIONREAD,pending)
        high=max(high,pending[0])
        if time.monotonic()>=report:
            print("FQ",high//48,file=sys.stderr,flush=True)
            report=time.monotonic()+1
            high=0
        # Drop only silent padding when the player drifts behind.
        if pending[0]>2880 and not any(chunk): continue
        speaker.stdin.write(bytes(len(chunk)) if probe else chunk)
finally:
    for child in (speaker,mic):
        if child and child.poll() is None:
            child.terminate()
            child.wait()
'`;

export function openAudio(config=sshConfig(),check=false) {
  const cmd='C:/Program Files/Git/usr/bin/ssh.exe';
  if (!config || !existsSync(config) || !existsSync(cmd)) throw Error('FRAME_CONFIG');
  return spawn(cmd,['-T','-F',resolve(config).replaceAll('\\','/'),'-o','BatchMode=yes',
    '-o','StrictHostKeyChecking=yes','-o','ConnectTimeout=5','-o','ServerAliveInterval=3',
    '-o','ServerAliveCountMax=2','-o','ClearAllForwardings=yes','-o','ForwardAgent=no',
    'frame',check==='silence'?remote+' silence':check?'printf "\\000\\000"; exec cat':remote],{windowsHide:true,stdio:['pipe','pipe','pipe']});
}

export function attachAudio(server,active,open) {
  const wss=new WebSocketServer({noServer:true,perMessageDeflate:false,maxPayload:4096});
  server.on('upgrade',(req,socket,head)=>{
    const session=active();
    const host='127.0.0.1:'+server.address().port;
    if (!session || session.done || session.audio || req.headers.host!==host ||
        req.headers.origin!=='http://'+host || req.url!=='/audio/'+session.id) return socket.destroy();
    wss.handleUpgrade(req,socket,head,ws=>{
      let child, closed=false, ready=false;
      function stop(code='') {
        if (closed) return;
        closed=true;
        if (child) {
          child.stdin.end();
          setTimeout(()=>{if(child.exitCode===null && !child.signalCode) child.kill();},400).unref();
        }
        if (ws.readyState===WebSocket.OPEN) ws.close(code?1011:1000,code);
      }
      session.audio={stop};
      ws.on('error',()=>stop());
      ws.on('close',()=>stop());
      try { child=open(); } catch {stop('FRAME_CONFIG'); return;}
      let error='FRAME_LINK';
      child.stderr.on('data',data=>{
        const q=String(data).match(/^FQ (\d{1,5})\r?$/m);
        if (q && ws.readyState===WebSocket.OPEN) ws.send('queue '+q[1]);
        if (/not resolve|timed out|unreachable/i.test(data)) error='FRAME_OFFLINE';
        if (/denied|verification failed/i.test(data)) error='FRAME_AUTH';
      });
      child.on('error',()=>stop('FRAME_LINK'));
      child.stdin.on('error',()=>stop('FRAME_LINK'));
      child.on('exit',()=>stop(error));
      ws.on('message',(pcm,binary)=>{
        if (!binary || pcm.length%2 || pcm.length>4096) return stop('PCM');
        // No silence queued while ssh authenticates and the remote processes start.
        if (ready && !closed && child.stdin.writableLength<4800) child.stdin.write(pcm);
      });
      child.stdout.on('data',pcm=>{
        if (closed || ws.readyState!==WebSocket.OPEN) return;
        if (!ready) {ready=true;ws.send('ready');}
        if (ws.bufferedAmount<12000) ws.send(pcm);
      });
    });
  });
}
