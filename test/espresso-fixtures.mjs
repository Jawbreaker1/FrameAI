// Synthetic control panel, no user view. All object knowledge belongs to this test.
import {execFileSync} from 'node:child_process';
function panel(){
  const w=1280,h=720,rgb=Buffer.alloc(w*h*3);
  function paint(x,y,c){const i=3*(Math.round(y)*w+Math.round(x));rgb[i]=c[0];rgb[i+1]=c[1];rgb[i+2]=c[2]}
  function box(x,y,a,b,c){for(let i=x;i<x+a;i++)for(let j=y;j<y+b;j++)paint(i,j,c)}
  function oval(cx,cy,a,b,c){
    for(let i=-a;i<=a;i++)for(let j=-b;j<=b;j++)if(i*i/(a*a)+j*j/(b*b)<=1)paint(i+cx,j+cy,c)
  }
  const steel=[168,170,174],dark=[23,23,26],white=[246,246,247],skin=[219,162,129];
  function cup(x,y){
    oval(x+22,y-4,12,10,white);oval(x+22,y-4,7,5,dark);
    box(x-20,y-16,40,18,white);oval(x,y,20,11,white);
    box(x-26,y+16,52,4,white);
  }
  box(120,60,1040,599,steel);box(144,100,990,300,dark);box(200,460,890,199,dark);
  for(const x of [370,640,910]){
    oval(x,245,110,110,steel);oval(x,245,101,101,dark);
  }
  cup(368,238);cup(603,238);cup(671,238);
  for(let y=-34;y<=34;y++)for(const x of [885,910,935])oval(x+5*Math.sin(y*.11),236+y,3,3,white);
  box(502,467,220,43,steel);box(540,505,18,47,steel);box(673,505,18,47,steel);
  box(620,291,42,390,skin);oval(641,291,21,24,skin);oval(641,295,14,16,[247,191,168]);oval(700,666,117,127,skin);
  return execFileSync('/usr/bin/ffmpeg',['-v','error','-f','rawvideo','-pix_fmt','rgb24','-s','1280x720','-i','pipe:0','-frames:v','1','-c:v','mjpeg','-q:v','2','-f','image2pipe','pipe:1'],{input:rgb});
}

import {identify} from './adapters/identify.mjs';
const picture=panel();
for(const [mode,question] of [['point',''],['detail','What does the symbol on the middle button show?'],['detail','¿Qué símbolo tiene el botón del centro?']]){
  const start=Date.now();
  const reply=await identify(picture,question,AbortSignal.timeout(20000),undefined,mode);
  const target=reply.startsWith('Tentative')&&JSON.parse(reply.slice(reply.indexOf('{'))).target;
  const ok=!!target&&/(two|double|2|dos|två)/i.test(target)&&/(cup|taza|kopp|espresso)/i.test(target);
  console.log(mode,Date.now()-start,'two cups',ok);
  if(!ok)process.exitCode=1;
}
