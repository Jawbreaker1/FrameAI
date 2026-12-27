// Shared generated scene for the opt-in geometry and voice probes on Frame.
import {execFileSync} from 'node:child_process';
function boxScene(w,encode,stand=false){
  const pixels=Buffer.alloc(640*360*3);
  const x0=320-w*.605,y0=178-w*.346;
  let seed=7;
  for(let y=0;y<360;y++)for(let x=0;x<640;x++){
    let color=[219,208,190],brightness=.75+.25*x/640-.07*y/360;
    if(y>=195)color=[249,244,238];
    if(y>=205){
     color=[182,141,100];brightness+=(x%85<1||y%57<1?-.22:.03*Math.sin(x*.45));
     if(x>x0-40&&x<x0+w*1.17&&y>y0+w*.52&&y<y0+w*.81)brightness*=.65;
    }
    if(x>=60&&x<145&&y>=22&&y<224){
     color=x<66||x>=139||y<28?[93,60,37]:[142,98,63];
     if((x-127)**2+(y-127)**2<18)color=[249,219,129];
    }
    if(x>=485&&x<609&&y>=24&&y<=164) color=x>492&&x<601&&y>30&&y<158?[205,232,241]:[165,102,49];
    let u=(x-x0)/w,v=(y-y0)/w;
    if(u>=0&&u<=1&&v>=0&&v<=.8)color=Math.abs(v-.24)<.06||Math.abs(v-.5)<.06?[248,248,255]:[44,89,217];
    if(u>1&&u<=1.21&&v>=-(u-1)*.52&&v<=.8-(u-1)*.52)color=Math.abs(v+(u-1)*.52-.24)<.06||Math.abs(v+(u-1)*.52-.5)<.06?[160,160,169]:[32,45,124];
    if(v<0&&v>=-.109&&u>=-v/.52&&u<=1-v/.52)color=[96,141,255];
    if(stand){
      // A guitar on a low floor stand, well to the right of a distractor.
      const dx=x-429+.054*(y-182),u=Math.abs(dx);
      const wood=[111,58,25],trim=[47,32,28],metal=[39,44,52];
      if(((x-429)/56)**2+((y-272)/8)**2<1)brightness*=.65;
      if(y>181&&y<=270&&Math.abs(u-(y-181)*.41)<3)color=metal;
      if(y>=267&&y<=274&&Math.abs(u-36)<8)color=metal;
      const waist=Math.min((dx/37)**2+((y-215)/36)**2,(dx/28)**2+((y-173)/28)**2);
      if(waist<1.04||y>=175&&y<=210&&u<24)color=waist>.86&&!(y>=175&&y<=210&&u<24)?wood:[239,157+Math.sin(x)*5,57];
      const hole=Math.hypot(dx,y-186);
      if(hole<15)color=hole>10?wood:[28,23,20];
      if(y>=34&&y<=62&&u<11)color=wood;
      if(y>=37&&y<=60&&y%8<=4&&u>9&&u<16)color=[163,159,151];
      if(y>=59&&y<=171&&u<8)color=y%7===0?[176,153,119]:trim;
      if(y>=216&&y<=224&&u<21)color=trim;
      if(y>50&&y<=221&&u<6&&Math.round(u)%2===0)color=[205,199,177];
      if(y>=238&&y<254&&Math.abs(u-19)<3)color=metal;
    }
    seed=seed*16807%2147483647;
    for(let i=0;i<3;i++)pixels[(y*640+x)*3+i]=Math.min(255,Math.max(0,brightness*color[i]+seed%12-6));
  }
  if(encode)return encode(pixels);
  return execFileSync('ffmpeg',['-loglevel','error','-f','rawvideo','-s','640x360','-pix_fmt','rgb24','-i','pipe:0','-frames:v','1','-c:v','mjpeg','-q:v','2','-threads','1','-f','image2pipe','pipe:1'],{input:pixels});
}
