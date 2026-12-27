export async function frameDevice(context) {
  if (context.sampleRate!==24000) throw Error('FRAME_RATE');
  await context.audioWorklet.addModule('/pcm.mjs');
  const audio=new AudioWorkletNode(context,'frame-pcm',{outputChannelCount:[1],channelCount:1,channelCountMode:'explicit'});
  const dst=context.createMediaStreamDestination();
  audio.connect(dst);
  const silence=context.createGain();
  silence.gain.value=0;
  audio.connect(silence).connect(context.destination);
  let ws, closed=false, timer, tail;
  return {stream:dst.stream, speaker:audio,
    connect(id,ready,fail,onQueue=()=>{}) {
      if (closed || ws) return;
      ws=new WebSocket('ws://'+location.host+'/audio/'+id);
      ws.binaryType='arraybuffer';
      timer=setTimeout(()=>fail('FRAME_OFFLINE'),10500);
      let linked=false;
      ws.onmessage=({data})=>{
        if (closed) return;
        if (data==='ready') { linked=true; clearTimeout(timer); ready(); return; }
        if (typeof data==='string') {
          if (/^queue \d+$/.test(data)) onQueue(Number(data.slice(6)));
          return;
        }
        let bytes=new Uint8Array(data);
        if(tail!==undefined) {
          const joined=new Uint8Array(bytes.length+1);
          joined[0]=tail;
          joined.set(bytes,1);
          bytes=joined;
        }
        tail=bytes.length%2?bytes.at(-1):undefined;
        const buffer=bytes.length%2?bytes.slice(0,-1).buffer:bytes.buffer;
        audio.port.postMessage(buffer,[buffer]);
      };
      audio.port.onmessage=({data})=>{
        if (linked && ws.readyState===WebSocket.OPEN && ws.bufferedAmount<4800) ws.send(data);
      };
      ws.onclose=e=>{
        clearTimeout(timer);
        if (!closed) fail(e.reason||'FRAME_LINK');
      };
    },
    close() {
      closed=true;
      clearTimeout(timer);
      ws?.close();
      audio.port.close();
      audio.disconnect();
      silence.disconnect();
      dst.stream.getTracks().forEach(t=>t.stop());
    }};
}
