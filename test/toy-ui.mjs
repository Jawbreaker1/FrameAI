// Normal --toy uses a fake renderer. --toy --xr uses OpenXR, always silent,
// with gaze and image sharing denied in the wrapper as well as the UI.
const $=id=>document.getElementById(id);
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const report=body=>fetch('/result',{method:'POST',body});
const xr=document.body.dataset.xr==='true';
const until=async fn=>{for(let i=0;i<(xr?420:110);i++){
  if(fn())return;
  if($('problem').textContent)throw Error('session');
  await wait(50);
}throw Error('deadline')};
let requests=0,stage='load';
try{
  navigator.mediaDevices.getUserMedia=async()=>{requests++;throw Error('No media')};
  await import('/app.mjs');
  stage='default';
  if($('room').checked||$('gaze').checked||$('teddy').disabled)throw Error();
  if(!xr){
    stage='room trial';
    $('roomTrial').click();
    await until(()=>$('roomStatus').textContent.includes('Följer spåret'));
    if(!$('gaze').disabled||!$('teddy').disabled||$('talk').disabled||$('quiet').disabled||
       $('roomHelp').hidden||!$('talk').textContent.includes('vanligt samtal')||
       !$('sight').disabled||$('mic').textContent!=='Mikrofon av'||requests)throw Error();
    $('roomTrial').click();await until(()=>!$('quiet').disabled);
    if(!$('roomStatus').textContent.includes('40 stereopar'))throw Error();
    stage='room expiry';
    $('roomTrial').click();await until(()=>$('roomHelp').hidden&&!$('quiet').disabled);
    if($('roomTrial').disabled||$('gaze').disabled||requests)throw Error();
    await report('Qt room trial manual and automatic stop confirmed');
    stage='room switch to ordinary quiet';
    $('roomTrial').click();
    await until(()=>!$('roomHelp').hidden&&!$('quiet').disabled);
    $('quiet').click();
    if(!$('talk').disabled||!$('quiet').disabled)throw Error('switch still enabled');
    $('talk').click();
    await until(()=>$('roomHelp').hidden&&!$('teddy').disabled);
    if(requests||$('talk').textContent!=='Prata med hunden')throw Error('unexpected mic');
    await report('Room trial to normal silent dog confirmed');
    stage='active dashboard';
    await until(()=>!$('teddy').disabled&&$('bodyStatus').dataset.pose==='7');
    stage='simulated gaze';if($('gaze').disabled)throw Error();
    // Only the simulated renderer receives this signal.
    $('gaze').click();
    await until(()=>$('gazeState').dataset.status==='2');
    $('gaze').click();
    await until(()=>$('gazeState').dataset.status==='0');
    stage='delayed toy';$('teddy').click();
    await until(()=>$('toyState').dataset.toy==='2');
    $('stop').click();await until(()=>!$('quiet').disabled);
  }
  if(!xr){
    stage='belly and ear';
    $('quiet').click();
    await until(()=>!$('stroke').disabled);
    const command=n=>{$('bodyAction').value=String(n);$('bodyAction').dispatchEvent(new Event('change'))};
    $('petArea').value='5';$('stroke').click();
    if(!$('strokeHint').textContent.includes('Visa magen'))throw Error();
    command(8);await until(()=>$('bodyStatus').dataset.pose==='11');
    command(7);await until(()=>$('bodyStatus').dataset.pose==='10');
    for(const [idx,area] of ['huvudet','ryggen','rumpan','svansen','magen'].entries()){
      $('petArea').value=String(idx+1);$('stroke').click();
      await until(()=>$('bodyStatus').textContent.includes('klapp på '+area));
    }
    $('petArea').value='1';
    $('stop').click();await until(()=>!$('quiet').disabled);
    await report('Qt scratch, belly and five contact zones confirmed');
    stage='controller event';
    $('quiet').click();
    await until(()=>!$('stroke').disabled);
    $('stroke').click(); // mock maps stroke to the controller event
    await until(()=>$('toyState').dataset.toy==='2');
    await report('controller event to toy confirmed');
    $('stop').click();await until(()=>!$('quiet').disabled);
  }
  stage='one click';
  $('teddy').click();
  await until(()=>$('toyState').dataset.toy==='2'||$('toyState').dataset.toy==='5');
  await report(xr?'XR toy confirmed':'Qt toy confirmed after delayed acknowledgement');
  if($('gaze').checked||$('gazeState').dataset.status!=='0'||requests)throw Error();
  await wait(xr?15000:1350);
  stage='stop';
  $('stop').click();await until(()=>!$('quiet').disabled);
  if($('teddy').disabled||requests)throw Error();
  await report('PASS');
}catch{await report('toy UI '+stage+' pose '+$('bodyStatus').dataset.pose+' toy '+$('toyState').dataset.toy+' gaze '+$('gazeState').dataset.status);await report('FAIL')}
