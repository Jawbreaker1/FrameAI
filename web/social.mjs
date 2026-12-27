import {installMenus,setChoice} from './menus.mjs';
import {ui,en,localize,show} from './i18n.mjs';
import {Moments} from './moments.mjs';
import {post} from './session.mjs';
import {poseNames,toyNames,puppyName,touchText} from './dog.mjs';
import {pictureMessage} from './vision-item.mjs';
const $=id=>document.getElementById(id);

export function bodyStatus(e){
  const source=['Handspårning','Fria händer · OpenXR','Fria händer · Frametop','Frametop väntar på händer'][e.handSource]||'Handspårning';
  const tracking=e.focused===false&&!(e.inputs&1)?'SteamVR saknar kontrollfokus · använd klappknappen':[e.handSource===3?source:'Ingen hand eller kontroll',source,'Kontroll',source+' och kontroll'][e.inputs]||'';
  $('bodyStatus').dataset.looking=String(e.looking||0);
  if(en()){
    const pose=['Sitting','Standing','Walking','Sniffing','Play bow','Lying down','Changing pose','Unknown pose','Walking to you','Near you','Belly up','Scratching ear'][e.pose];
    const target=e.goal?['','Preparing','Walking to object','Reached object','Unable to reach object'][e.progress]:
      ['','Looking at object','Watching screen','Turning','Inspecting object'][e.looking];
    const input=e.focused===false&&!(e.inputs&1)?'No SteamVR input focus':['No hands or controllers','Hands','Controller','Hands and controller'][e.inputs];
    const toy=['','Teddy near nose','Carrying teddy','You have the teddy','Holding teddy away','Cuddling teddy','Teddy on floor or falling'][e.toy];
    show('bodyStatus',[pose,target,input,e.touch?'Petting':'',toy,e.room?.length?'Room · '+e.room.join(', '):''].filter(Boolean).join(' · '));
  }else show('bodyStatus','Han '+poseNames[e.pose]+' · '+tracking+(e.touch?' · '+touchText(e):'')+
    (e.toy?' · '+toyNames[e.toy].replace(/^du /,'han ').replace('din älskade nalle, du är sur','nallen, han är sur').replace('din nalle','nallen'):'')+
    (e.goal?['',' · På väg att resa sig eller vända sig',' · Går mot föremålet',' · Framme vid föremålet',' · Kan inte nå föremålet'][e.progress]:
      ['',' · Tittar på föremålet',' · Tittar på skärmen',' · Vänder sig',' · Undersöker ett föremål'][e.looking]||'')+
    (e.room?.length?' · Rumsminne · '+e.room.join(', '):''));

  $('bodyStatus').dataset.pose=String(e.pose);
  $('bodyStatus').dataset.touch=String(e.touch);
  if(e.pose===5&&$('bodyAction').value==='7')setChoice($('bodyAction'),'5');
  if(e.pose===0&&$('bodyAction').value==='8')setChoice($('bodyAction'),'0');
  if([1,9].includes(e.pose)&&['2','3','4','6'].includes($('bodyAction').value))setChoice($('bodyAction'),'1');
}
// Compare a small luminance grid locally so a still room does not keep
// spending subscription turns. Only the frame id goes to the notice route.
export function changedView(before,after){
  if(!after?.length)return false;
  if(!before||before.length!==after.length)return true;
  let changed=0,total=0;
  for(let i=0;i<after.length;i++){
    const d=Math.abs(after[i]-before[i]);total+=d;
    if(d>33)changed++;
  }
  return changed>=6||total>after.length*13;
}
// A coarse, anonymous colour measurement of one connected area in THIS
// frame. Do not assign an object, infer a selection or store it for later.
export function colourPatch(rgba,w=16,h=9){
  if(!rgba||rgba.length!==w*h*4)return;
  const bins=new Int8Array(w*h).fill(-1);
  const hues=['red','orange','yellow','yellow-green','green','green-cyan',
    'cyan','sky blue','blue','violet','magenta','pink'];
  for(let i=0;i<bins.length;i++){
    const r=rgba[i*4],g=rgba[i*4+1],b=rgba[i*4+2];
    const hi=Math.max(r,g,b),delta=hi-Math.min(r,g,b);
    if(hi<70||delta<48||delta<hi*.42)continue;
    const hue=hi===r?(g-b)/delta:hi===g?2+(b-r)/delta:4+(r-g)/delta;
    bins[i]=Math.round(2*hue+12)%12;
  }
  let best;
  for(let i=0;i<bins.length;i++){
    const hue=bins[i];if(hue<0)continue;
    const pending=[i];bins[i]=-1;
    let x=0,y=0;
    for(const j of pending){
      const col=j%w;x+=col+.5;y+=Math.floor(j/w)+.5;
      for(const k of [j-w,j+w,col?j-1:-1,col<w-1?j+1:-1]){
        if(bins[k]===hue){bins[k]=-1;pending.push(k)}
      }
    }
    const n=pending.length,area=Math.round(100*n/(w*h));
    if(area>=10&&area<=88&&(!best||best.area<area))
      best={hue:hues[hue],area,x:Math.round(100*x/n/w),y:Math.round(100*y/n/h)};
  }
  return best;
}
// The colour sample can disambiguate hue. Do not prime a spoken report of
// the capture area, percentages or coordinates.
export function colourClue({hue,x,y}){
  const side=x<35?'left':x>65?'right':'centre';
  const height=y<30?'high':y>70?'low':'middle';
  return ' Silent hint about colour only. A '+hue+' area ('+side+', '+height+'). It does not identify a target or establish motion. Only mention location if asked.';
}
export async function compactJpeg(blob,max,detail=false,stats){
  const bitmap=await createImageBitmap(blob);
  const c=document.createElement('canvas');
  try{
    const sizes=detail?[[1280,.82],[1120,.76],[960,.70],[800,.65]]:[[864,.70]];
    for(const [w,q] of [...sizes,[640,.61],[480,.50],[320,.43]]){
      c.width=Math.min(w,bitmap.width);
      c.height=Math.round(bitmap.height*c.width/bitmap.width);
      c.getContext('2d').drawImage(bitmap,0,0,c.width,c.height);
      const url=c.toDataURL('image/jpeg',q);
      if(url.length<=Math.min(max-1800,238000)){
        if(stats)Object.assign(stats,{width:c.width,height:c.height,source:bitmap.width,originalHeight:bitmap.height});
        if(stats&&(stats.sample||detail)&&c.getContext('2d').getImageData){
          const grid=document.createElement('canvas');
          grid.width=16;grid.height=9;
          const g=grid.getContext('2d',{willReadFrequently:true});
          g.drawImage(bitmap,0,0,16,9);
          const data=g.getImageData(0,0,16,9).data;
          if(detail)stats.patch=colourPatch(data);
          stats.grid=Uint8Array.from({length:144},(_,i)=>(data[i*4]+data[i*4+1]*2+data[i*4+2])/4);
          grid.width=grid.height=0;
        }
        return url;
      }
    }
    throw Error('SIZE');
  }finally{bitmap.close();c.width=c.height=0}
}

// Keep the last confirmed image until its replacement arrives or its original
// deadline passes. Image updates never trigger a spoken response.
// The clock starts before the mirror read, never at the end of JPEG transmission.
export function startSight(a){
  const s=a.session;
  let closed=false,timer,expiry,abort,previous,pending,inFlight,count=0,sequence=0;
  let lastStart=-Infinity,previousGrid,sceneGrid,lastScan=-Infinity,scans=0,followUntil=0;
  const live=()=>!closed&&a.sight&&a.ready&&!s.closed&&s.ready&&s.dc?.readyState==='open';
  const visible=()=>live()&&s.body?.sight&&s.body.pose!==7&&performance.now()-s.bodyAt<1450;
  if(a.dog?.recent)s.moments=new Moments(s,visible);
  const schedule=delay=>{clearTimeout(timer);if(live())timer=setTimeout(()=>tick('background'),delay)};
  // With recent vision enabled, refresh during speech and briefly between
  // follow-up questions. A lost speech-end event cannot keep this running.
  const following=()=>!!s.moments&&performance.now()<followUntil;
  function plan(){
    if(!following())return schedule(6000);
    schedule(Math.max(100,1100-(performance.now()-lastStart)));
  }
  function retire(){
    clearTimeout(expiry);
    if(previous)s.trace?.add('image_removed',{frame:previous.frame});
    if(previous&&s.dc?.readyState==='open')s.send({type:'conversation.item.delete',item_id:previous.id});
    previous=null;
  }
  function discard(){
    followUntil=0;previousGrid=sceneGrid=null;
    s.moments?.clear();abort?.abort();pending?.finish(false);retire();
  }
  s.imageEvent=m=>{
    if(!pending)return;
    if(m.type==='error'&&m.error?.event_id===pending.id)pending.finish(false);
    if(['conversation.item.created','conversation.item.added','conversation.item.done'].includes(m.type)&&
       m.item?.id===pending.id)pending.finish(true);
  };
  s.viewLost=()=>{
    discard();s.exploring=null;s.cancelInspection?.();
    if(s.thinking?.visual||s.idea?.visual)s.cancelThought?.();
  };
  async function capture(reason){
    const at=lastStart=performance.now(),turn=s.turn||0;
    const frame=++sequence,id='frameai_view_'+frame;
    const ctrl=abort=new AbortController();
    // The local inspection endpoint only holds one full-resolution frame.
    // Once we request another, never inspect using the superseded id.
    if(previous)previous.superseded=true;
    try{
      const response=await fetch('/sight',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({id:s.id,frameId:id,reason}),signal:AbortSignal.any([ctrl.signal,AbortSignal.timeout(1900)]),cache:'no-store'});
      if(!response.ok)throw Error(response.status===422?'BLACK':response.status===409?'BUSY':'VIEW');
      // Both clocks are monotonic but have different origins. Only use the
      // duration the sample was already in RAM when the server got the request.
      const buffered=Number(response.headers.get('X-View-Buffered-Ms')||0);
      if(!Number.isFinite(buffered)||buffered<0||buffered>390)throw Error('STALE');
      const captured=at-buffered;
      const max=s.pc?.sctp?.maxMessageSize||65536;
      const notice=reason==='background'&&a.dog?.autoLook&&s.director?.level()>=1&&
        performance.now()>=s.director.quietUntil&&!s.inspection&&!s.body?.looking;
      const scan=s.moments&&!s.inspection&&scans<(s.activity?96:18)&&
        performance.now()-lastScan>(s.activity&&scans>=4?120000:12000);
      const stats={sample:notice||scan};
      const image=await compactJpeg(await response.blob(),max,reason!=='background',stats);
      if(!visible()||ctrl.signal.aborted||s.dc.bufferedAmount>32000||performance.now()-captured>1600)throw Error('STALE');
      const msg=pictureMessage(image,(s.activity?'För tidigare delar av aktiviteten, använd först frameai_recall med ämnesord. Det som hände för ett par sekunder sedan hör till Synminne, svara då direkt. ':'')+'Det du ser nu. Äldre intryck är minnen. Följ föremålet genom samtalet. Ändrad storlek kan spela roll även i samma riktning. Ska du gå till en sak, välj frameai_move approach. Använd frameai_look compare bara för om saken själv flyttats. Äldre lägen är inaktuella. Svara bara på tal. Vid en rättelse gäller det din vän just sa framför en äldre tolkning. För övriga blickuppdrag, anropa frameai_look focus först, även när han också ställer en fråga. Använd watch för att titta på TV ihop. Vid enkel igenkänning svara direkt med en kort fras om saken. Låt som en kompis som pekar ut den. Hoppa över resten av omgivningen. En hand eller kontroll i sig kräver ingen precisionspekning. Svara personligt på åsiktsfrågor. Håll valt samtalsspråk.',true);
      if(stats.patch)msg.item.content[0].text+=colourClue(stats.patch);
      msg.item.content[0].text+=(s.locale||'sv').split('-')[0]==='sv'?
        ' Tyst bakgrund. Om han frågar om något han berättat, använd det han sa. Koppla bara ett synintryck till samma föremål när du känner igen det. Svara på svenska.':
        ' Silent context. Recall spoken details from the conversation. Only attribute visible features to the same identifiable subject. Answer in '+new Intl.DisplayNames(['en'],{type:'language'}).of(s.locale)+'.';
      msg.item.id=msg.event_id=id;
      if(new TextEncoder().encode(JSON.stringify(msg)).length>max)throw Error('SIZE');
      const received=new Promise(resolve=>{
        const timeout=setTimeout(()=>pending?.finish(false),Math.max(1,1900-(performance.now()-captured)));
        pending={id,finish(ok){clearTimeout(timeout);pending=null;resolve(ok)}};
      });
      s.send(msg);
      s.trace?.add('image_sent',{frame:sequence,reason,width:stats.width,height:stats.height,ageMs:Math.round(performance.now()-captured)});
      const ok=await received;
      if(!ok||ctrl.signal.aborted||!visible()||performance.now()-captured>1950){
        if(!s.closed)s.send({type:'conversation.item.delete',item_id:id});
        throw Error('ACK');
      }
      retire();
      previous={id,frame:sequence,at:captured,detail:reason!=='background'};
      s.trace?.add('image_ack',{frame:sequence,ageMs:Math.round(performance.now()-captured)});
      if(scan&&stats.grid&&(!sceneGrid||changedView(sceneGrid,stats.grid)||at-lastScan>(s.activity&&scans>=4?360000:35000))){
        const recent=s.director?.canLearn()?(s.topics||[]).filter(t=>at-t.at<60000).map(t=>t.text):[];
        const grid=stats.grid;
        void post('scene',{id:s.id,frameId:id,recent,turn}).then(r=>{
          if(r.ok&&visible()&&!ctrl.signal.aborted){
            s.trace?.add('scene_review',{frame});
            sceneGrid=grid;lastScan=at;scans++;
          }
        }).catch(()=>{});
      }
      if(notice&&stats.grid&&changedView(previousGrid,stats.grid)&&!s.speaking&&!s.playing){
        const grid=stats.grid;
        void post('notice',{id:s.id,frameId:id}).then(r=>{
          if(r.ok&&visible())previousGrid=grid;
        }).catch(()=>{});
      }
      const latency=Math.round(performance.now()-at);
      $('viewState').dataset.received=String(++count);
      show('viewState',(en()?'Vision on · '+count+' received · image ':'Syn på · '+count+' mottagna · bild ')+stats.source+'×'+stats.originalHeight+(en()?' · voice ':' · röst ')+stats.width+'×'+stats.height+' · '+latency+' ms');
      expiry=setTimeout(()=>{if(previous?.id===id)retire()},Math.max(0,2000-(performance.now()-captured)));
    }catch(e){
      s.trace?.add('image_failed',{frame:sequence,reason,code:ctrl.signal.aborted?'ABORT':e.message});
      if(ctrl.signal.aborted)return;
      pending?.finish(false);
      if(!visible()||e.message==='BLACK'||e.message==='VIEW')retire();
      if(live())show('viewState',e.message==='BLACK'?'Syn · svart bild, försöker igen':'Syn · saknar färsk bild');
    }
  }
  function tick(reason){
    if(inFlight)return inFlight;
    if(!live())return;
    if(!visible()){
      discard();show('viewState','Syn pausad · väntar på hunden');
      schedule(600);return;
    }
    const age=performance.now()-lastStart;
    if(reason==='background'&&following()){
      if(s.inspection||(!s.speaking&&(s.responding||s.waiting||s.deferred))){schedule(300);return}
      if(age<1100){plan();return}
      reason='speech';
    }
    if(reason==='background'&&(s.speaking||s.responding||s.deferred||s.waiting||age<3500)){
      schedule(550);return;
    }
    if(s.dc.bufferedAmount>32000||age<500){schedule(550);return}
    clearTimeout(timer);
    inFlight=capture(reason).finally(()=>{inFlight=null;plan()});
    return inFlight;
  }
  s.speechView=ending=>{
    // Overlap capture with the user's utterance. Do not block speech or barge-in.
    if(!visible())return;
    if(s.moments)followUntil=performance.now()+(ending?4200:15000);
    if(performance.now()-lastStart>(ending?810:620)||!previous)void tick('speech');
    if(!inFlight&&following())plan();
    if(!ending)void s.moments?.past(inFlight);
  };
  s.look=async(detail=false,fresh=false)=>{
    if(!visible())return;
    if(inFlight)await inFlight;
    if(!visible())return;
    // An earlier look may already have consumed its server-side pose stamp.
    if((fresh||(detail&&previous&&!previous.detail))&&performance.now()-lastStart<510){
      await new Promise(resolve=>setTimeout(resolve,515-(performance.now()-lastStart)));
      if(!visible())return;
    }
    const old=fresh?previous:null;
    if(fresh||!previous||previous.superseded||performance.now()-previous.at>750||(detail&&!previous.detail))await tick('question');
    if(fresh&&old===previous)return;
    if(detail&&!previous?.detail)return;
    const age=previous?Math.ceil(performance.now()-previous.at):Infinity;
    if(visible()&&previous&&!previous.superseded&&age<=1950)return {frameId:previous.id,age};
  };
  function toggle(){
    a.sight=!closed&&$('sight').checked&&a.dog.sight;
    s.trace?.add(a.sight?'sight_on':'sight_off');
    clearTimeout(timer);
    if(!a.sight){s.viewLost();if(!closed)s.activity?.forgetSight()}
    $('viewState').dataset.received='0';
    show('viewState',a.sight?'Syn på · väntar på första bilden':'Syn av');
    if(a.sight)schedule(150);
  }
  s.imagePending=()=>!!inFlight;
  s.resetView=()=>{
    s.moments?.detach();abort?.abort();pending?.finish(false);retire();
    // The local capture service survives the RTC swap. Its 3.5 s background
    // and 450 ms speech limits still refer to the last frame on the old peer.
    clearTimeout(timer);
    if(live())schedule(Math.max(100,(following()?1100:3600)-(performance.now()-lastStart)));
  };
  $('sight').onchange=toggle;
  toggle();
  return ()=>{closed=true;toggle();$('sight').onchange=null};
}

const labels={intresse:'Intressen',upplevelse:'Upplevelser',skämt:'Interna skämt'};
let locked=false;
export function lockMemory(on){
  locked=on;
  $('memoryControls').disabled=on;
}
function button(title,fn){
  const b=document.createElement('button');b.textContent=ui(title);b.type='button';b.onclick=fn;return b;
}
export function showLocale(code='sv'){
  localize(code);
  const list=$('language');
  if(![...list.options].some(option=>option.value===code))
    list.add(new Option(new Intl.DisplayNames([code],{type:'language'}).of(code),code));
  setChoice(list,code);
}
export async function memory(change={op:'list'}){
  try{
    const response=await post('memory',{id:crypto.randomUUID(),change});
    if(!response.ok)throw Error();
    const d=await response.json();
    $('memoryOn').checked=d.enabled;
    if(!locked)showLocale(d.locale);
    const name=d.enabled&&d.name||puppyName;
    if(!locked)show('petName',name);
    $('nameInput').value=name;
    $('saveName').disabled=!d.enabled;
    $('placeRows').replaceChildren();
    for(const p of d.places||[]){
      const row=document.createElement('div');
      row.append('Wifi · '+p.place+' ',button('Glöm ort',()=>memory({op:'removePlace',key:p.key})));
      $('placeRows').append(row);
    }
    const locale=$('language').value;
    show('memoryInfo',d.items.length+(en()?' memories · '+(d.enabled?'on':'off')+(locked?' · edit after the call':''):' minnen · '+(d.enabled?'på':'av')+(locked?' · ändra efter samtalet':'')));
    const visit=$('visitRow');
    visit.replaceChildren();
    if(d.visit){
      const {at,text,arrived,petted,noun}=d.visit;
      const title=ui('Senaste samtalet'),input=document.createElement('input');
      input.value=[text,arrived?ui('Kom fram till ett föremål')+(noun?' ('+noun+')':''):'',petted?ui('Blev klappad'):''].filter(Boolean).join(' · ');
      input.maxLength=280;input.size=44;input.setAttribute('aria-label',title);
      visit.append(title+' · '+new Date(at).toLocaleString(locale,{dateStyle:'medium',timeStyle:'short'})+' ',input,
        button('Rätta',()=>memory({op:'editVisit',text:input.value})),
        button('Glöm',()=>memory({op:'forgetVisit'})));
    }
    $('memoryRows').replaceChildren();$('memoryPolicy').replaceChildren();
    for(const [kind,title] of Object.entries(labels)){
      const label=document.createElement('label'),list=document.createElement('select');
      for(const [v,t] of [[0,'Spara'],[7,'7 dagar'],[30,'30 dagar'],[365,'1 år'],[-1,'Av']])list.add(new Option(ui(t),v));
      list.value=String(d.policy[kind]);
      list.onchange=()=>memory({op:'policy',kind,days:Number(list.value)});
      label.append(ui(title)+' ',list);$('memoryPolicy').append(label);
    }
    installMenus($('memoryPolicy'));
    for(const x of d.items){
      const row=document.createElement('div'),input=document.createElement('input');
      input.value=x.text;input.maxLength=180;input.size=44;input.setAttribute('aria-label',ui(labels[x.kind]));
      row.append(ui(labels[x.kind])+' · '+new Date(x.time).toLocaleDateString(locale)+' ',input,
        button('Rätta',()=>memory({op:'edit',key:x.key,text:input.value})),
        button('Glöm',()=>memory({op:'delete',key:x.key})));
      $('memoryRows').append(row);
    }
    return true;
  }catch{show('memoryInfo','Kunde inte läsa eller spara minnet.');return false}
}
export function initMemory(){
  $('language').onchange=()=>memory({op:'language',text:$('language').value});
  $('saveName').onclick=()=>memory({op:'name',text:$('nameInput').value});
  $('resetName').onclick=()=>memory({op:'resetName'});
  $('memoryOn').onchange=()=>memory({op:'enabled',enabled:$('memoryOn').checked});
  $('wipe').onclick=()=>{$('confirmWipe').hidden=false};
  $('keep').onclick=()=>{$('confirmWipe').hidden=true};
  $('forget').onclick=()=>{$('confirmWipe').hidden=true;void memory({op:'clear'})};
  $('memoryPanel').ontoggle=()=>{if($('memoryPanel').open)void memory()};
  void memory();
}
