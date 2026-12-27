// Real voice and private text summary on Frame. Fake body, audio input, view and elapsed time.
const $=id=>document.getElementById(id);
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const report=body=>fetch('/result',{method:'POST',body});
async function until(test,ms,label){
  const limit=performance.now()+ms;
  while(!test()){
    if(performance.now()>limit||$('problem').textContent)throw Error(label+' '+$('problem').textContent);
    await wait(60);
  }
}
let passed=false,session,trial;
const ctx=new AudioContext();
let destination;
navigator.mediaDevices.getUserMedia=async()=>(destination=ctx.createMediaStreamDestination()).stream;
try{
  const {Session}=await import('/session.mjs');
  const {control}=Session.prototype;
  Session.prototype.control=function(m){
    session=this;
    const t=trial;
    if(t){
      if(m.type==='input_audio_buffer.speech_stopped'&&!t.first)t.end=performance.now();
      if(m.type==='output_audio_buffer.started'&&!t.first&&t.end)t.first=performance.now();
      if(m.type==='output_audio_buffer.stopped'&&t.first)t.done=true;
      if(['response.output_audio_transcript.done','response.audio_transcript.done'].includes(m.type))t.lines.push(m.transcript);
      if(m.type==='response.function_call_arguments.done'&&m.name==='frameai_recall')t.recall++;
    }
    if(m.type==='error')void report('rtc '+m.error?.code);
    return control.call(this,m);
  };
  await import('/app.mjs');
  await until(()=>$('memoryOn').checked,5000,'mock memory');
  for(const id of ['memoryOn','autoLook','curiosity','gaze','room','weather'])$(id).checked=false;
  $('sight').checked=$('recent').checked=$('activity').checked=true;
  $('attention').value='0';$('initiative').value='0';
  async function talk(id){
    $(id).click();
    await until(()=>$('mic').textContent==='Mikrofon på',35000,'startup');
  }
  async function speak(n){
    const t=trial={lines:[],recall:0};
    const node=ctx.createBufferSource();
    node.buffer=await ctx.decodeAudioData(await (await fetch('/clip/'+n)).arrayBuffer());
    node.connect(destination);node.start();await new Promise(r=>node.onended=r);node.disconnect();
    await until(()=>t.done&&t.lines.length&&!session.responding&&!session.playing,24000,'missing reply '+n);
    await wait(300);
    await report(JSON.stringify({n,ms:Math.round(t.first-t.end),lookups:t.recall,reply:t.lines.join(' ').slice(0,200)}));
    trial=null;
    return t;
  }
  await talk('talk');
  await speak(0);
  const old=session,book=old.activity.book;
  await until(()=>book.rows.some(x=>x.source==='speaker')&&book.rows.some(x=>x.source==='view'),31000,'missing view or private speech summary');
  await report('Synthetic opening '+JSON.stringify(book.rows).slice(0,430));
  // Simulate 120 minutes of elapsed time. Only the opening was actually read.
  book.start-=7200000;
  for(const row of book.rows)row.at-=7200000;
  for(let i=1;i<=59;i++)book.add(book.start+i*120000,'view','change',i===9?
    'Vi hittade en lila låda i verkstaden.':'Etapp '+i+' längs stigen.');
  if(book.select('overview','',6).some(e=>e.text.includes('lila')))throw Error('test answer in overview');
  $('pauseActivity').click();
  await until(()=>!$('resumeActivity').disabled&&!$('resumeActivity').hidden,12000,'pause');
  await talk('resumeActivity');
  if(old.id===session.id||!session.activity.book.rows.length)throw Error('resume');
  const early=await speak(2);
  const middle=await speak(7);
  $('sight').checked=false;$('sight').onchange();
  if(book.rows.some(x=>x.source==='view')||!book.rows.some(x=>x.source==='speaker'))throw Error('privacy');
  $('clearActivity').click();
  if(book.rows.length)throw Error('clear');
  if(!/bagar/i.test(early.lines.join(' ')))throw Error('missed opening');
  if(!middle.recall||!/lila|violett/i.test(middle.lines.join(' ')))throw Error('missed targeted recall');
  passed=true;
}catch(e){await report(String(e).slice(0,175))}
finally{
  if(!$('stop').disabled)$('stop').click();
  await wait(850);await ctx.close();
  await report(passed?'PASS':'FAIL');
}
