// Dashboard only. The runner supplies an isolated store, no live companion.
const $=id=>document.getElementById(id);
const report=body=>fetch('/result',{method:'POST',body});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const check=(ok,message)=>{if(!ok)throw Error(message)};
async function until(test,label){
  for(let i=0;i<150;i++){if(test())return;await wait(30)}
  throw Error(label);
}
const press=(node,key)=>node.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}));
const popup=()=>document.querySelector('.choice-list');
const anchor=s=>s.parentElement.querySelector('button');
const box=e=>e.getBoundingClientRect();
const visible=r=>r.left>=0&&r.top>=0&&r.bottom<=document.documentElement.clientHeight+.1&&r.right<=document.documentElement.clientWidth+.1;
let opened=0,above=0,clipped=0;
function inspect(select){
  const button=anchor(select),list=popup(),id=select.id||'memory';
  check(select.inert&&getComputedStyle(select).visibility==='hidden','system picker '+id);
  check(button.textContent===select.selectedOptions[0].label,'caption '+id);
  check(list&&document.querySelectorAll('.choice-list').length===1,'popup '+id);
  check(list.children.length===select.options.length,'items '+id);
  check(list.querySelector('[aria-selected=true]')?.textContent===button.textContent,'selected '+id);
  check(getComputedStyle(list).backgroundColor==='rgb(20, 35, 50)','background '+id);
  const a=box(button),b=box(list);
  check(visible(b)&&b.height>=44,'outside '+id+' '+JSON.stringify(b));
  check(b.top>=a.bottom||b.bottom<=a.top,'covering trigger '+id);
  if(b.bottom<=a.top)above++;
  const rows=[...list.children],height=rows.reduce((n,r)=>n+box(r).height,0);
  check(Math.abs(list.scrollHeight-height-8)<2&&b.height<=height+11,'blank area '+id);
  if(list.scrollHeight>list.clientHeight)clipped++;
  const active=$(button.getAttribute('aria-activedescendant')),r=box(active);
  check(r.top>=b.top&&r.bottom<=b.bottom,'active row not visible '+id);
  check(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)===active,'hit test '+id);
  opened++;
}
// A slow resize loop may be invisible immediately after opening the list.
async function hold(name,seconds){
  const list=popup();
  const geometry=()=>list?[box(list).x,box(list).y,box(list).width,box(list).height,list.scrollHeight].join(','):'closed';
  const initial=geometry();
  await report('hold '+name);
  const started=performance.now();
  let samples=0;
  while(performance.now()-started<seconds*1000){
    await wait(250);
    check(popup()===list&&geometry()===initial,'unstable '+name+' '+initial+' -> '+geometry());
    samples++;
  }
  await report('held '+name+' '+samples+' samples '+initial);
}
async function position(button,at=.48){
  window.scrollBy(0,box(button).top-innerHeight*at);
  await wait(45);
}
try{
  navigator.mediaDevices.getUserMedia=()=>{throw Error('mic requested')};
  await import('/app.mjs');
  const {setChoice}=await import('/menus.mjs');
  const {bodyStatus}=await import('/social.mjs');
  await until(()=>$('memoryOn').checked,'memory');
  check(!$('extraFilter').checked,'extra filter default');
  check(!$('traceControls').hidden&&$('traceOn').checked,'local log default');
  $('traceOn').click();check(!$('traceOn').checked,'disable log');$('traceOn').click();
  $('clearTrace').click();
  await until(()=>$('traceInfo').textContent==='Logg raderad','delete test log');
  const icon=document.querySelector('.brand img');
  await icon.decode();
  check(icon.naturalWidth===256&&icon.naturalHeight===256,'Bosse icon');
  const style=$('style'),button=anchor(style);
  check(style.value==='D'&&button.textContent==='Extrem','default');
  $('memoryPanel').open=true;
  const old=$('memoryPolicy').querySelector('select');
  await until(()=>!old.isConnected,'rebuild');
  const all=[...document.querySelectorAll('select')];
  check(all.length===15,'number of controls');
  for(const s of all){
    const b=anchor(s);
    await position(b);
    for(let i=0;i<5;i++){
      b.click();inspect(s);
      press(b,'Escape');check(!popup(),'escape');
    }
  }
  await position(button);
  await hold('closed',5);
  button.click();inspect(style);
  await hold('style',15);
  press(button,'Escape');
  let changes=0;
  style.addEventListener('change',()=>changes++);
  button.click();popup().children[1].click();
  check(changes===1&&style.value==='B'&&button.textContent==='Vuxen kompis'&&!popup(),'pointer selection');
  press(button,'Enter');press(button,'End');press(button,'Enter');
  check(changes===2&&style.value==='D'&&!popup(),'keyboard selection');
  button.click();press(button,'ArrowUp');press(button,'Escape');
  check(changes===2&&style.value==='D','cancel');
  button.click();style.disabled=true;await wait(0);
  check(!popup()&&button.disabled,'lock');
  style.disabled=false;await wait(0);
  button.click();document.body.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));
  check(!popup(),'outside');
  button.click();window.dispatchEvent(new Event('resize'));check(!popup(),'resize');
  button.labels[0].click();inspect(style);
  window.scrollBy(0,20);await wait(80);check(!popup(),'page scroll');
  button.click();anchor($('voice')).click();inspect($('voice'));
  press(anchor($('voice')),'Tab');check(!popup(),'tab');
  const body=$('bodyAction');
  setChoice(body,'7');bodyStatus({pose:5,inputs:0,touch:false,toy:0});
  check(body.value==='5'&&anchor(body).textContent==='Ligg','automatic body state');
  const language=$('language'),lang=anchor(language);
  // A confirmed switch can extend the set of available languages.
  for(const tag of ['nl','pl','ru','zh-Hant','uk','hi','th','fi','is','da','cs','el','ta','ar-EG','tr','vi'])
    language.add(new Option(new Intl.DisplayNames([tag],{type:'language'}).of(tag),tag));
  await position(lang,.15);lang.click();inspect(language);
  check(popup().scrollHeight>popup().clientHeight,'long list must scroll');
  press(lang,'End');
  await wait(55);
  check(popup()?.scrollTop>0,'scroll kept menu open');
  await hold('language',15);
  check(box(popup().lastElementChild).bottom<=box(popup()).bottom,'long list end');
  press(lang,'Home');press(lang,'ArrowDown');press(lang,'Enter');
  await until(()=>button.textContent==='Extreme','translation');
  check(language.value==='en'&&style.value==='D','language retained style');
  check($('clearTrace').textContent==='Delete log','translated delete button');
  const memory=$('memoryPolicy').querySelector('select');
  await position(anchor(memory),.89);
  anchor(memory).click();inspect(memory);
  popup().children[1].click();
  await until(()=>!memory.isConnected,'policy update');
  const next=$('memoryPolicy').querySelector('select');
  check(next.value==='7'&&anchor(next).textContent==='7 days','policy value');
  anchor(next).click();$('memoryControls').disabled=true;await wait(0);
  check(!popup()&&anchor(next).matches(':disabled'),'fieldset lock');
  await report(JSON.stringify({width:innerWidth,height:innerHeight,menus:all.length,opened,above,clipped,defaultStyle:style.value,changes}));
  await report('PASS');
}catch(e){
  await report(String(e).slice(0,255));await report('FAIL');
}
