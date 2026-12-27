// 24 kHz mono. Cap capture buffering so network stalls never replay old speech.
class FramePCM extends AudioWorkletProcessor {
  constructor() {
    super();
    this.ring=new Float32Array(2400);
    this.write=0;
    this.read=0;
    this.buffering=true;
    this.chunk=new Int16Array(240);
    this.offset=0;
    this.port.onmessage=({data})=>{
      const pcm=new Int16Array(data);
      for(const value of pcm) this.ring[this.write++%this.ring.length]=value/32768;
      if (this.write-this.read>this.ring.length) this.read=this.write-720;
      if (this.write-this.read>=480) this.buffering=false;
    };
  }
  process(inputs,outputs) {
    const speaker=inputs[0]?.[0], mic=outputs[0][0];
    for (let i=0;i<mic.length;i++) {
      if (this.read===this.write) this.buffering=true;
      mic[i]=this.buffering?0:this.ring[this.read++%this.ring.length];
      this.chunk[this.offset++]=Math.max(-32768,Math.min(32767,Math.round((speaker?.[i]||0)*32767)));
      if(this.offset===240) {
        this.port.postMessage(this.chunk.buffer,[this.chunk.buffer]);
        this.chunk=new Int16Array(240);
        this.offset=0;
      }
    }
    return true;
  }
}
registerProcessor('frame-pcm',FramePCM);
