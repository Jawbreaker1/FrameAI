// Exercise the real buttons with a generated MediaStream. Never call a microphone.
const log=body=>fetch('/result',{method:'POST',body});
const $=id=>document.getElementById(id);
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function until(test,label) {
  for (let i=0;i<200;i++) {
    if (test()) return;
    await wait(50);
  }
  throw Error(label);
}
let requests=0, track;
const frame=document.body.dataset.device==='frame';
const context=new AudioContext();
const tone=context.createOscillator();
tone.start();
const gain=context.createGain();
gain.gain.value=0.1;
tone.connect(gain);
navigator.mediaDevices.getUserMedia=async()=>{
  requests++;
  const dst=context.createMediaStreamDestination();
  gain.connect(dst);
  track=dst.stream.getAudioTracks()[0];
  return dst.stream;
};
try {
  await import('/app.mjs');
  if (requests!==0 || !$('stop').disabled) throw Error('autostart');
  $('mode').value='loop';
  $('mode').dispatchEvent(new Event('change'));
  for (let i=0;i<2;i++) {
    $('start').click();
    await until(()=>!$('ram').disabled,'start');
    if (frame) {
      if ($('mic').textContent!=='Frame-mikrofon på' || requests!==0) throw Error('Frame mic');
    } else if ($('mic').textContent!=='Mikrofon på' || requests!==i+1) throw Error('mic');
    $('ram').click();
    await until(()=>$('value').textContent==='Mäter…','measure');
    if (i===1) await until(()=>$('value').textContent.endsWith('GiB'),'ram');
    $('stop').click();
    await until(()=>!$('start').disabled,'stop');
    if((!frame && track.readyState!=='ended')||$('mic').textContent!=='Mikrofon av') throw Error('track');
  }
  if (!frame) {
    navigator.mediaDevices.getUserMedia=async()=>{ throw new DOMException('Denied','NotAllowedError'); };
    $('start').click();
    await until(()=>$('problem').textContent.includes('Tillåt mikrofonen'),'mic denial');
  }
  if ($('shutdown').disabled) throw Error('shutdown button');
  await context.close();
  await log(frame?'Frame UI / mock audio / no PC microphone / restart OK':'UI start / RAM / stop / restart / denied mic OK');
  await log('PASS');
} catch (e) {
  await log('UI failure '+e.message.slice(0,60));
  await log('FAIL');
}
