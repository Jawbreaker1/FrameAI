import * as T from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {clone} from 'three/examples/jsm/utils/SkeletonUtils.js';
import {createLabrador,expression,approach,restingJaw,moods} from './labrador.mjs';
const $=s=>document.querySelector(s), canvas=$('canvas'),status=$('#status');
const V=(...a)=>new T.Vector3(...a);
const sat=x=>Math.max(0,Math.min(1,x));
async function start(){
 const data=Uint8Array.from(atob($('#model').textContent),c=>c.charCodeAt(0));
 $('#model').remove();
 const gltf=await new GLTFLoader().parseAsync(data.buffer,'');
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(26,1,.04,20);
 const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:true});
 renderer.setPixelRatio(Math.min(window.devicePixelRatio,2));
 const key=new T.DirectionalLight(0xffefd7,2.02),rim=new T.DirectionalLight(0xffd5a5,2.3);
 key.position.set(-2,3,3);rim.position.set(1,1,-2);
 scene.add(new T.HemisphereLight(0xf0faff,0xffdbcb,1.66),key,rim);
 const original=gltf.scene,custom=clone(original),rig=createLabrador(T,custom);
 scene.add(original,custom);
 const clips=gltf.animations;
 const state={gaze:0,mood:'happy',play:0,view:'near',base:false};
 const strength=Object.fromEntries(moods.map(m=>[m,85]));
 const emotion=expression(state.mood,strength[state.mood]/100);
 const movement={
   calm:'Mjuka öron och låg svans som pendlar långsamt.',
   happy:'Öronen studsar och svansen viftar i en bred båge.',
   doubt:'Ena örat lyfts. Svansen tvekar och spetsen rycker till.',
   angry:'Öronen dras bakåt. Svansen höjs och stelnar.'
 };
 const level=$('#strength');
 const valueOfButton=(b,k)=>k==='mood'?b.dataset.val:Number(b.dataset.val);
 function updateLevel(){
   const value=strength[state.mood];
   level.value=value;
   level.disabled=state.base;
   $('#amount').value=value+' %';
   $('#motion').textContent=state.base?'Originalets egna rörelseklipp.':value===0?'Neutralt grundläge.':movement[state.mood];
   for(const b of document.querySelectorAll('#presets button')){
     b.disabled=state.base;
     b.setAttribute('aria-pressed',!state.base&&Number(b.dataset.level)===value);
   }
 }
 level.oninput=()=>{strength[state.mood]=level.valueAsNumber;updateLevel()};
 for(const b of document.querySelectorAll('#presets button'))b.onclick=()=>{
   strength[state.mood]=Number(b.dataset.level);updateLevel();
 };
 const mixers=[original,custom].map(obj=>new T.AnimationMixer(obj));
 let barkStart=0,talkStart=0;
 const clip=name=>clips.find(c=>c.name===name);
 function select(name){
   for(const mixer of mixers){
    mixer.stopAllAction();
    mixer.clipAction(clip(name)).play();
   }
 }
 select('Sit_Idle');
 function updateMode(){
   original.visible=state.base;custom.visible=!state.base;
   for(const k of ['mood','gaze','play']){
    for(const b of document.querySelectorAll('#'+k+' button')){
      b.setAttribute('aria-pressed',valueOfButton(b,k)===state[k]&&(!state.base||k==='play'));
      b.disabled=state.base&&(k!=='play'||b.dataset.val==='1');
    }
   }
   updateLevel();
   for(const [key,value] of Object.entries({near:state.view==='near',far:state.view==='far',tail:state.view==='tail',base:state.base,variant:!state.base}))
     $('#'+key).setAttribute('aria-pressed',value);
   status.textContent=state.base?'Feral Motion · Original':state.play===1?'Talprov utan ljud':state.play===2?'Skall utan ljud':'';
 }
 for(const k of ['gaze','mood','play'])for(const b of document.querySelectorAll('#'+k+' button'))b.onclick=()=>{
   state[k]=valueOfButton(b,k);
   if(k==='play'){
    talkStart=barkStart=performance.now()/1000;
    select(state.play===2?'Bark':'Sit_Idle');
   }
   updateMode();
 };
 let azimuth=0,x=0,y=0,drag=null;
 for(const k of ['near','far','tail'])$('#'+k).onclick=()=>{state.view=k;azimuth=k==='tail'?1.135:0;updateMode()};
 for(const k of ['base','variant'])$('#'+k).onclick=()=>{
   state.base=k==='base';
   if(state.base&&state.play===1)state.play=0;
   updateMode();
 };
 canvas.onpointerdown=e=>{drag=[e.clientX,azimuth];canvas.setPointerCapture(e.pointerId)};
 canvas.onlostpointercapture=()=>drag=null;
 canvas.onpointermove=e=>{
   const r=canvas.getBoundingClientRect();
   if(drag&&state.gaze!==1)azimuth=drag[1]-(e.clientX-drag[0])*4/r.width;
   x=2*(e.clientX-r.left)/r.width-1;y=1-2*(e.clientY-r.top)/r.height;
 };
 canvas.onpointerleave=()=>{x=y=0};
 new ResizeObserver(()=>{
   const w=canvas.clientWidth,h=canvas.clientHeight;
   camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setSize(w,h,false);
 }).observe(canvas);
 // Jaw, rounding and tongue cues are a silent fixture, deliberately independent of the mood layer.
 const sequence=[[0,0,0,0],[.11,.37,.66,0],[.21,.68,.92,0],[.32,.08,.23,.21],[.46,0,0,0],
   [.58,.56,.14,.67],[.71,.35,.03,.87],[.82,.17,.1,.84],[.94,.56,.29,0],[1.13,.09,.07,0],
   [1.32,.51,.18,.65],[1.55,.29,.02,.15],[1.7,.62,.7,.08],[1.92,.1,0,0],[2.12,0,0,0],[2.75,0,0,0]];
 function speech(t){
   const i=sequence.findIndex(p=>p[0]>t);
   const a=sequence[i-1],b=sequence[i],f=sat((t-a[0])/(b[0]-a[0]));
   return [1,2,3].map(k=>a[k]+(b[k]-a[k])*f*f*(3-2*f));
 }
 let phase=0,gx=0,gy=0,last=0;
 const draw=ms=>{
   const t=ms*.001,dt=Math.min(.06,t-last);last=t;
   if(state.play===2&&t-barkStart>=clip('Bark').duration){
    state.play=0;select('Sit_Idle');updateMode();
   }
   const bark=state.play===2;
   approach(emotion,state.mood,strength[state.mood]/100,dt);
   phase=(phase+dt*2*Math.PI*(.73+.99*emotion.happy-.36*emotion.calm-.25*emotion.doubt+.1*emotion.angry))%(Math.PI*2);
   rig.restore();
   for(const mixer of mixers)mixer.setTime(bark?Math.max(0,t-barkStart):clip('Sit_Idle').duration*(.45+.006*Math.sin(t*1.65)));
   scene.updateMatrixWorld(true);
   const far=state.view!=='near',side=state.view==='tail';
   const listen=state.play===0?.34:0;
   rig.body({emotion,time:t,phase,listen,clipMouth:bark});
   const focal=far?V(0,.63,bark?-.15:side?-.50:-.095):rig.character.localToWorld(V(0,-.038,.113));
   const distance=(side?4.12:far?3.55:1.415)/Math.min(1,camera.aspect*(side?.87:1.12));
   camera.position.copy(focal).add(V(Math.sin(azimuth)*distance,side?1.98:far?.36:.09,Math.cos(azimuth)*distance));
   camera.lookAt(focal);
   gx+=((state.gaze===1?x:state.gaze===2?.76:state.gaze===-1?-.76:0)-gx)*(1-Math.exp(-dt*16));
   gy+=((state.gaze===1?y:0)-gy)*(1-Math.exp(-dt*16));
   const target=camera.position.clone().add(V(gx*.44*distance,gy*.33*distance,0));
   let [jaw,round,tip]=state.play===1?speech(Math.max(0,t-talkStart)%2.75):[restingJaw(emotion),0,.12];
   const blink=sat(1-Math.abs(t%4.36-3.72)/.098);
   rig.face({target,emotion,blink,jaw,round,tip,listen,clipMouth:bark});
   renderer.render(scene,camera);
   requestAnimationFrame(draw);
 };
 updateMode();requestAnimationFrame(draw);
}
start().catch(e=>{status.textContent='Provet kunde inte starta. '+e.message});
