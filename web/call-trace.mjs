// A bounded, best-effort batch queue. Never send raw RTC events, audio,
// images, SDP, identifiers, private instructions or tool arguments.
export class CallTrace {
  queue=[];
  inputs=new Map();
  reply=0;
  constructor(s,post){
    this.s=s;this.post=post;this.start=performance.now();
  }
  add(event,fields={}){
    if(this.done||this.failed)return;
    if(this.queue.length>=80){this.lost=(this.lost||0)+1;return}
    const s=this.s;
    this.queue.push({at:Date.now(),ms:Math.round(performance.now()-this.start),turn:s.turn||0,
      voice:s.handover?.changes||0,event,...fields});
    this.timer??=setTimeout(()=>void this.flush(),150);
  }
  flush(){
    clearTimeout(this.timer);this.timer=null;
    if(this.sending)return this.sending;
    if(!this.queue.length||this.failed)return;
    const send=async()=>{
      while(this.queue.length&&!this.failed){
        let size=0,count=0;
        for(const row of this.queue){
          size+=JSON.stringify(row).length;
          if(++count>=16||size>=11000)break;
        }
        try{
          const r=await this.post('trace',{id:this.s.id,rows:this.queue.splice(0,count)});
          if(!r.ok)throw Error('log unavailable');
        }catch{
          this.failed=true;this.queue=[];
          this.s.report({type:'traceFailed'});
        }
        if(this.lost&&!this.done){const count=this.lost;this.lost=0;this.add('lost_events',{count})}
      }
    };
    this.sending=send().finally(()=>{this.sending=null});
    return this.sending;
  }
  control(m){
    const type=m.type;
    if(type==='input_audio_buffer.speech_started'){
      const turn=(this.s.turn||0)+1;
      this.end=null;
      this.inputs.set(m.item_id,turn);
      if(this.inputs.size>32)this.inputs.delete(this.inputs.keys().next().value);
      this.add('user_start',{turn});
    }
    if(type==='input_audio_buffer.speech_stopped'){
      this.end=performance.now();this.add('user_end');
    }
    if(type==='conversation.item.input_audio_transcription.completed'||
       type==='conversation.item.input_audio_transcription.failed'){
      const turn=this.inputs.get(m.item_id);
      if(turn)this.add(m.transcript?'heard':'asr_failed',{turn,text:m.transcript?.slice(0,2000)});
      this.inputs.delete(m.item_id);
    }
    if(type==='response.created'){
      this.response={id:m.response?.id,reply:++this.reply,turn:this.s.turn||0};
      this.add('response',{reply:this.reply});
    }
    if(type==='response.function_call_arguments.done'){
      let action;
      if(m.name==='frameai_look'||m.name==='frameai_move'){
        try{const a=JSON.parse(m.arguments);action=m.name==='frameai_look'?a.mode:a.action}catch{}
      }
      this.add('tool',{reply:this.reply,tool:m.name,action:typeof action==='string'?action:undefined});
    }
    const r=this.response,id=m.response_id||m.response?.id;
    if(!r||id&&r.id&&id!==r.id)return;
    const keys={reply:r.reply,turn:r.turn};
    if(type==='output_audio_buffer.started'){
      r.started=true;
      this.add('audio_start',{...keys,waitMs:this.end==null?undefined:Math.round(performance.now()-this.end)});
      this.end=null;
    }
    if(type==='output_audio_buffer.cleared'){
      this.add('cleared',keys);this.response=null;return;
    }
    if(type==='output_audio_buffer.stopped'){this.add('audio_stop',keys);r.ended=true}
    if(type==='response.output_audio_transcript.done'||type==='response.audio_transcript.done')r.text=m.transcript;
    if(type==='response.done'){
      const status=m.response?.status;
      this.add(['completed','cancelled','failed'].includes(status)?status:'incomplete',
        {...keys,imageTokens:m.response?.usage?.input_token_details?.image_tokens});
      if(status!=='completed'){this.response=null;return}
      r.completed=true;
      r.text||=m.response.output?.find(x=>x.role==='assistant')?.content?.find(c=>c.transcript)?.transcript;
    }
    if(r.completed&&r.started&&r.ended&&r.text){
      this.add('dog',{...keys,text:r.text.slice(0,2000)});this.response=null;
    }
  }
  report(e){
    switch(e.type){
      case 'ready':this.add('ready',{model:e.model,filter:e.filter,detection:e.detection,locale:this.s.locale,
        speaker:this.s.dog.voice,style:this.s.dog.style});break;
      case 'language':this.add('language',{locale:e.locale});break;
      case 'handover':this.add('voice_'+e.state,{filter:this.s.filter});break;
      case 'error':case 'warning':this.add(e.type,{code:e.code});break;
    }
  }
  async close(){
    if(this.done)return;
    this.add('stop');this.done=true;clearTimeout(this.timer);
    this.inputs.clear();this.response=null;
    await this.flush();
  }
}
