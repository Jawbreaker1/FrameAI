// Offline study of Han et al.'s Labrador walk (Figshare 24968946 v1).
// This is specific to this BVH dialect, including local translation on every joint.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';

const zip = resolve(process.argv[2] ?? 'raw_bvh_data.zip');
const md5 = createHash('md5').update(readFileSync(zip)).digest('hex');
if (md5 !== '746d592726eb7411f084518bfa1f3791') throw Error('Fel arkiv. Se AVATAR.md.');
const entry = 'raw_bvh_data/dog_quad_walk_001.bvh';
const lines = execFileSync('tar', ['-xOf', zip, entry], {
  encoding:'utf8', windowsHide:true, maxBuffer:64*1024*1024
}).trim().split(/\r?\n/);
const joints = [], parents = [];
let i=0;
for (; i<lines.length && lines[i].trim()!=='MOTION'; ++i) {
  const line=lines[i].trim();
  if (/^(ROOT|JOINT) /.test(line)) {
    const name=line.split(/\s+/)[1];
    parents.push(joints.length);
    joints.push({name, parent:parents.at(-2)});
  } else if (line==='End Site') parents.push(null);
  else if (line==='}') parents.pop();
  else if (line.startsWith('CHANNELS ') &&
    line!=='CHANNELS 6 Xposition Yposition Zposition Zrotation Xrotation Yrotation')
    throw Error('Okänd kanalordning');
}
const count=Number(lines[++i].split(':')[1]);
const dt=Number(lines[++i].split(':')[1]);
if (parents.length || count!==lines.length-i-1 || !(dt>0)) throw Error('Ogiltig BVH');

const rad=Math.PI/180;
function forward(row) {
  const v=row.trim().split(/\s+/).map(Number);
  if (v.length!==6*joints.length || !v.every(Number.isFinite)) throw Error('Fel i rörelsedata');
  const pose={}, matrices=[];
  for (const [j, joint] of joints.entries()) {
    const k=6*j, z=v[k+3]*rad, x=v[k+4]*rad, y=v[k+5]*rad;
    const c=Math.cos, s=Math.sin;
    // Rz Rx Ry and position, row major. Translation channels already include OFFSET.
    const m=[
      c(z)*c(y)-s(z)*s(x)*s(y), -s(z)*c(x), c(z)*s(y)+s(z)*s(x)*c(y), v[k],
      s(z)*c(y)+c(z)*s(x)*s(y),  c(z)*c(x), s(z)*s(y)-c(z)*s(x)*c(y), v[k+1],
      -c(x)*s(y), s(x), c(x)*c(y), v[k+2]
    ];
    const p=matrices[joint.parent];
    const g=p ? m.map((_,n)=>{
      const a=n-n%4, b=n%4;
      return p[a]*m[b]+p[a+1]*m[b+4]+p[a+2]*m[b+8]+(b===3?p[a+3]:0);
    }) : m;
    matrices.push(g);
    pose[joint.name]=[g[3],g[7],g[11]];
  }
  return pose;
}
const frames=lines.slice(i+1).map(forward);
const paws=['b__LeftFinger','b_RightFinger','b_LeftToe','b_RightToe'];
const quantile=(a,q)=>a.toSorted((x,y)=>x-y)[Math.floor(q*(a.length-1))];
const horizontal=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
const speed=(name,j)=>horizontal(frames[j+3][name],frames[j-3][name])/(6*dt);

// Estimate stance from low horizontal speed and low height. No force plates.
function intervals(name) {
  const floor=quantile(frames.map(f=>f[name][1]),0.1);
  const runs=[];
  for (let j=3;j<count-3;j++) {
    if (speed(name,j)>30 || frames[j][name][1]>floor+4) continue;
    if (!runs.length || j-runs.at(-1).end>4) runs.push({start:j});
    runs.at(-1).end=j;
  }
  return runs.filter(r=>r.end-r.start+1>=18);
}
const contacts=paws.map(intervals);
const cycles=[];
for (let k=1;k<contacts[0].length;k++) {
  const a=contacts[0][k-1].start, b=contacts[0][k].start;
  const n=b-a, secs=n*dt;
  const hips=frames.slice(a,b+1).map(f=>f.b_Hips);
  const length=horizontal(hips[0],hips.at(-1));
  const path=hips.slice(1).reduce((sum,p,j)=>sum+horizontal(p,hips[j]),0);
  if(secs<0.6 || secs>1.3 || length/path<0.97 || length/secs<70 || length/secs>145) continue;
  const runs=contacts.map(c=>c.filter(r=>r.start>=a && r.start<b));
  if(!runs.every(rr=>rr.length===1)) continue;
  const onset=runs.map(([r])=>r.start-a);
  const lift=hips.map(p=>p[1]);
  cycles.push({a,b,n,secs,length,onset,hipRange:Math.max(...lift)-Math.min(...lift)});
}
const median=values=>quantile(values,0.5);
const round=x=>Number(x.toFixed(3));
console.log(JSON.stringify({
  entry, joints:joints.length, frames:count,hz:round(1/dt), seconds:round(dt*count),
  cycles:cycles.length,
  medianSeconds:round(median(cycles.map(c=>c.secs))),
  interquartile:[.25,.75].map(q=>round(quantile(cycles.map(c=>c.secs),q))),
  medianOnsets:paws.map((_,k)=>round(median(cycles.map(c=>c.onset[k]/c.n)))),
  medianHipExcursionRelativeToStride:round(median(cycles.map(c=>c.hipRange/c.length)))
},null,2));
if(process.argv.includes('--cycle')) {
  // One short cycle, zero-based frame numbers. Keep the final point for seam correction.
  const c=cycles.find(c=>c.a===1501);
  if (!c || c.b!==1582) throw Error('Stegcykeln ändrad');
  const chain=['b_Hips','b_Spine3','b_Head','b_LeftArm','b_LeftForeArm','b_LeftHand',paws[0],
    'b_RightArm','b_RightForeArm','b_RightHand',paws[1],
    'b_LeftLegUpper','b_LeftLeg','b_LeftLeg1','b_LeftAnkle',paws[2],
    'b_RightLegUpper','b_RightLeg','b_RightLeg1','b_RightAnkle',paws[3]];
  const h=frames[c.a].b_Hips, end=frames[c.b].b_Hips;
  const ux=(end[0]-h[0])/c.length, uz=(end[2]-h[2])/c.length;
  const samples=[];
  for(let j=c.a;j<=c.b;j+=3) {
    samples.push(chain.map(name=>{
      const [x,y,z]=frames[j][name];
      return [ux*(x-h[0])+uz*(z-h[2])-c.length*(j-c.a)/c.n,
        y,ux*(z-h[2])-uz*(x-h[0])].map(v=>Math.round(v*10)/10);
    }));
  }
  console.log(JSON.stringify({credit:'Lei Han et al. CC BY 4.0, doi:10.6084/m9.figshare.24968946.v1, resampled and aligned',chain,samples}));
}
