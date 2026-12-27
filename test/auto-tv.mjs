// Offscreen WebRTC call. Two synthetic scene fixtures, synthetic voice, no sensors.
const $=id=>document.getElementById(id);
const report=body=>fetch('/result',{method:'POST',body});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function until(test,ms,label){
 const limit=performance.now()+ms;
 while(!test()){
  if(performance.now()>limit||$('problem').textContent)throw Error(label);
  await wait(70);
 }
}
const ctx=new AudioContext();
let dest=ctx.createMediaStreamDestination(),failed=false;
navigator.mediaDevices.getUserMedia=async()=>dest.stream;
try{
 let checked=0;
 const send=window.fetch;
 window.fetch=async(path,op)=>{
   const response=await send(path,op);
   if(path==='/notice'){
     if(response.ok)checked++;
     void report('notice '+response.status+' accepted '+checked);
   }
   return response;
 };
 await import('/app.mjs');
 await until(()=>$('memoryOn').checked,5000,'memory');
 $('sight').checked=$('autoLook').checked=true;
 $('curiosity').checked=$('gaze').checked=$('room').checked=$('weather').checked=false;
 $('attention').value='0';$('initiative').value='1';
 $('talk').click();
 await until(()=>$('mic').textContent==='Mikrofon på',35000,'startup');
 const watches=()=>$('bodyStatus').textContent.includes('skärmen');
 await until(()=>checked===1,15000,'first check');
 await wait(15500);
 if(watches()||checked!==1)throw Error('off state');
 await report('Dark screen ignored. Switching synthetic fixture on.');
 await fetch('/lit',{method:'POST'});
 await until(watches,32000,'turn to screen');
 await report('TV selected without speech. Shared still checks '+checked);
 if(checked!==2)throw Error('unexpected checks');
}catch(e){
 failed=true;await report(String(e).slice(0,120));
}finally{
 if(!$('stop').disabled)$('stop').click();
 await wait(900);await ctx.close();
 await report(failed?'FAIL':'PASS');
}
