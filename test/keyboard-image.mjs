// Standalone probe run on Frame from the installation directory. The image is
// generated from geometry in RAM. Only synthetic pixels reach the vision model.
import {execFileSync} from 'node:child_process';

function keyboard(position){
  const w=1920,h=1080,a=Buffer.alloc(w*h*3);
  const x0=position===null?960:120+position*80;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    let rgb=[62,47,37];
    const dx=x-120,k=Math.floor(dx/80);
    if(y>=145&&y<794&&k>=0&&k<21){
      const value=dx%80<3?48:Math.min(247,205+(y-145)*.14);
      rgb=[value,value,value-7];
      const key=Math.round(dx/80);
      if(y<532&&[1,2,4,5,6].includes(key%7)&&Math.abs(dx-key*80)<23)
        rgb=y>520?[32,32,36]:[14,15,19];
    }
    if(position!==null){
      const d=Math.hypot(x-x0,y-660);
      if((Math.abs(x-x0)<24&&y>=660)||d<24||
         (y>870&&Math.abs(x-x0-53)<Math.min(123,(y-810)*.59))||
         Math.hypot(x-x0+54,y-982)<51)rgb=[206,144,106];
      if(Math.hypot((x-x0)/15,(y-661)/18)<1)rgb=[245,192,166];
    }
    a.set(rgb,(y*w+x)*3);
  }
  return execFileSync('/usr/bin/ffmpeg',['-v','error','-f','rawvideo','-pix_fmt','rgb24','-s','1920x1080','-i','pipe:0','-frames:v','1','-c:v','mjpeg','-q:v','2','-f','image2pipe','pipe:1'],{input:a});
}
