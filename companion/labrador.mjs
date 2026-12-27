// Local Feral Motion Labrador_AllAnimations.glb study. No asset data or network.
// Apply the face AFTER sampling the base clip. Inputs are absolute, never additive per frame.
const limit=(v,min=0,max=1)=>Math.min(max,Math.max(min,Number.isFinite(v)?v:0));
const smooth=(a,b,x)=>{const u=limit((x-a)/(b-a));return u*u*(3-2*u)};
const bell=x=>Math.exp(-x*x);
const clampAngle=x=>limit(x,-.45,.45);
// Independent channels allow a transition from e.g. doubt to anger without
// travelling through a smile. All channels equal zero in the neutral pose.
export const moods=['calm','happy','doubt','angry'];
export function expression(name,strength=1){
  return Object.fromEntries(moods.map(key=>[key,name===key?limit(strength):0]));
}
export function approach(current,name,strength,dt){
  const next=expression(name,strength), a=1-Math.exp(-limit(dt,0,.1)*10);
  for(const key of moods)current[key]+=(next[key]-current[key])*a;
}
export function restingJaw({happy,angry}){
  return .54*happy+.292*angry;
}
// The mouth mesh contains disconnected teeth. Weld UV seams only for
// classifying the islands, so soft-tissue expressions do not stretch teeth.
function dentalMask(geometry){
  const p=geometry.attributes.position, indices=geometry.index.array;
  const roots=Uint32Array.from({length:p.count},(_,i)=>i),same=new Map();
  function find(i){
    while(roots[i]!==i){roots[i]=roots[roots[i]];i=roots[i]}
    return i;
  }
  for(let i=0;i<p.count;i++){
    const key=[p.getX(i),p.getY(i),p.getZ(i)].map(x=>Math.round(x*1e5)).join(',');
    if(same.has(key))roots[i]=same.get(key);
    else same.set(key,i);
  }
  for(let k=0;k<indices.length;k+=3){
    const i=find(indices[k]);
    roots[find(indices[k+1])]=i;roots[find(indices[k+2])]=i;
  }
  const sizes=new Uint32Array(p.count);
  for(let i=0;i<p.count;i++)sizes[find(i)]++;
  // Only for the hash-pinned model. The two large islands are gums/lips and tongue.
  return Array.from(roots,(_,i)=>sizes[find(i)]<300);
}

// The original GLB fills the recess behind each ear with tiny, stretched UV
// islands. Refit the cheek side of the recess, leaving the pinna independent.
// Coordinates are in the reviewed model's *bind* space. Keep all triangles.
function smoothCheeks(T,g,inv,rest,bones,material){
 const {position:p,normal,skinIndex,skinWeight}=g.attributes;
 const point=new T.Vector3(),n=new T.Vector3();
 const basis=new T.Quaternion().setFromRotationMatrix(rest);
 const ear=bones.map(b=>b.name.startsWith('ear'));
 const coat=new T.BufferAttribute(new Float32Array(p.count*3),3);
 for(let i=0;i<p.count;i++){
   point.fromBufferAttribute(p,i).applyMatrix4(inv);
   const {x,y,z}=point,s=Math.sign(x),rx=s<0?.16:.106,rz=s<0?.018:-.005;
   if(y<-.15||y>.09||Math.abs(x)<.05||z<-.125||z>.142)continue;
   let weight=0;
   for(let k=0;k<4;k++)if(ear[skinIndex.array[4*i+k]])weight+=skinWeight.array[4*i+k];
   const influence=smooth(.85,.25,weight)*smooth(.079,.029,y)*smooth(-.135,-.081,y)
     *smooth(.12,.068,Math.abs(z-rz))*smooth(rx-.058,rx-.028,Math.abs(x));
   coat.setXYZ(i,y,z,influence);
   if(!influence)continue;
   const dz=z-rz,dy=y+.013;
   const plane=rx-3.96*dz*dz-1.10*dy*dy;
   point.x+=(s*plane-x)*influence;
   point.applyMatrix4(rest);p.setXYZ(i,point.x,point.y,point.z);
   n.set(s,2.2*dy,7.92*dz).normalize().applyQuaternion(basis);
   point.fromBufferAttribute(normal,i).lerp(n,influence).normalize();
   normal.setXYZ(i,point.x,point.y,point.z);
 }
 normal.needsUpdate=true;
 g.setAttribute('cheek',coat);
 // Blend across the seams in bind coordinates, so the fur follows the skin.
 material.onBeforeCompile=shader=>{
   shader.vertexShader='attribute vec3 cheek; varying vec3 vCheek;\n'+
     shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvCheek=cheek;');
   shader.fragmentShader='varying vec3 vCheek;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
     #include <map_fragment>
     if(vCheek.z>0.0){
       float f=smoothstep(-.032,.105,-vCheek.x+.32*vCheek.y);
       vec3 fur=mix(vec3(.64,.305,.123),vec3(.87,.615,.39),f);
       diffuseColor.rgb=mix(diffuseColor.rgb,fur,vCheek.z);
     }
   `).replace('#include <normal_fragment_begin>',`
     #include <normal_fragment_begin>
     // The original double-sided recess folds back on itself. Both sides
     // of the refitted patch share the outward cheek normal.
     #ifdef DOUBLE_SIDED
       if(vCheek.z>.5) normal *= faceDirection;
     #endif
   `);
 };
}

export function createLabrador(T,scene){
  scene.updateMatrixWorld(true);
  const pieces=[];
  scene.traverse(m=>{if(m.isSkinnedMesh)pieces.push(m)});
  const dog=pieces.find(m=>m.material.name==='Labrador_Mat');
  if(!dog||pieces.length!==2||dog.geometry.attributes.position.count!==36417)
    throw Error('Det här provet kräver Feral Motions Labrador_AllAnimations.glb.');
  const joint=n=>{
    const j=dog.skeleton.bones.find(t=>t.name===n);
    if(!j)throw Error('Missing joint '+n);
    return j;
  };
  const head=joint('head'), jaw=joint('jaw'), tongue=joint('tongue');
  const character=new T.Group();
  character.name='Companion';
  // Rest-space axes. +Z points into the room, +Y up, +X left for the dog.
  const rest=new T.Matrix4().makeRotationY(-.0799847).setPosition(.02480742,1.14,.58834585);
  character.matrix.copy(head.matrixWorld).invert().multiply(rest);
  character.matrix.decompose(character.position,character.quaternion,character.scale);
  head.add(character);
  const inv=rest.clone().invert();
  // Smooth changes in rest space affect the inner mouth as well as the outer skin.
  // Leave the original skin weights, skeleton, UVs and clip data intact.
  const morphs=[];
  for(const mesh of pieces){
    const g=mesh.geometry=mesh.geometry.clone(), p=g.attributes.position;
    const joints=g.attributes.skinIndex,weights=g.attributes.skinWeight;
    const tongueId=mesh.skeleton.bones.indexOf(tongue),jawId=mesh.skeleton.bones.indexOf(jaw);
    const body=mesh===dog, colors=new Float32Array(p.count*3).fill(1);
    mesh.material=mesh.material.clone();
    if(body)smoothCheeks(T,g,inv,rest,mesh.skeleton.bones,mesh.material);
    const dental=body?null:dentalMask(g);
    const pinna=mesh.skeleton.bones.map(b=>b.name.startsWith('ear'));
    const shapes=['smile','round','brow','seal','cheeks','asymmetry','furrow','snarl'].map(name=>{
      const a=new T.BufferAttribute(new Float32Array(p.count*3),3);a.name=name;return a;
    });
    const v=new T.Vector3(),w=new T.Vector3(),delta=new T.Vector3();
    const rot=new T.Quaternion().setFromRotationMatrix(rest);
    for(let i=0;i<p.count;i++){
      v.fromBufferAttribute(p,i);w.copy(v).applyMatrix4(inv);
      const {x,y,z}=w,ax=Math.abs(x);
      const headMask=smooth(-.11,.07,z)*smooth(-.36,-.16,y);
      let earWeight=0;
      for(let k=0;k<4;k++)if(pinna[joints.array[i*4+k]])earWeight+=weights.array[i*4+k];
      const ear=smooth(.15,.80,earWeight)*smooth(.099,.155,ax)*smooth(-.18,-.045,y)*smooth(.17,.065,z)*headMask;
      const nose=smooth(.162,.314,z)*smooth(.04,-.076,y);
      const cheek=bell((y+.052)/.12)*bell((z-.125)/.11)*headMask;
      const eye=bell((ax-.059)/.034)*bell((y+.005)/.026)*smooth(.115,.161,z);
      w.x+=x*(.085*cheek+.043*headMask)-x*.05*nose+ear*(x<0?-.016:.006);
      w.y+=.019*nose+.013*bell((y-.095)/.08)*headMask+ear*(x<0?.024:-.009);
      w.z-=.047*nose+.0165*eye;
      if(x<0)w.z+=ear*(.02+.18*Math.max(0,-y));
      let lower=0,lingual=0;
      for(let k=0;k<4;k++){
        const joint=joints.array[4*i+k],weight=weights.array[4*i+k];
        if(joint===tongueId)lingual+=weight;
        if(joint===jawId||joint===tongueId)lower+=weight;
      }
      const upperLip=smooth(-.124,-.161,y)*smooth(.195,.28,z)*(1-lower);
      w.y-=upperLip*(.009+.014*bell((x-.004)/.047));
      if(!body){
        const inner=smooth(.137,.224,z)*(1-lower)*smooth(-.137,-.17,y);
        w.y+=.016*inner;
      }
      const corner=bell((ax-.071)/.027)*bell((y+.164)/.039)*bell((z-.210)/.089);
      const purse=smooth(.151,.29,z)*smooth(-.078,-.162,y);
      const brow=body?bell((ax-.05)/.048)*bell((y-.042)/.028)*bell((z-.144)/.062):0;
      const shift=(k,a,b,c)=>{
        if(dental?.[i])return;
        delta.set(a,b,c).applyQuaternion(rot);
        shapes[k].setXYZ(i,delta.x,delta.y,delta.z);
      };
      shift(0,x*.045*corner,.024*corner,-.025*corner);
      shift(1,-x*.18*purse,-.003*purse,.012*purse);
      shift(2,0,.016*brow,.004*brow);
      shift(3,0,-.006*upperLip+.003*lower*smooth(.104,.23,z),0);
      // Raise the cheeks with a smile, pinch only one corner for doubt, and
      // pull up the outer muzzle around the canines for a warning expression.
      const side=Math.tanh(42*x),outside=body?1:0;
      const fold=outside*bell((ax-.083)/.035)*bell((y+.065)/.049)*bell((z-.167)/.084);
      const wrinkle=outside*bell((y+.053)/.043)*bell((z-.212)/.053)*bell(x/.071);
      const curl=(1-lower)*bell((y+.161)/.048)*bell((z-.263)/.085)*bell((ax-.043)/.064);
      shift(4,side*.008*fold,.017*fold,.007*fold);
      shift(5,0,-side*.024*brow-side*.013*corner,-side*.01*(brow-corner));
      shift(6,-x*.15*brow,-.022*brow+.011*wrinkle,.012*brow+.013*wrinkle);
      shift(7,side*.005*curl,.027*curl,-.01*curl);
      w.z+=.031*lower*smooth(.104,.22,z)+.024*lingual*smooth(.136,.205,z);
      w.y+=.001*lower+.006*lingual;
      // Round the small spike on the underside of the skinned jaw.
      if(body && lower>.85 && y>-.234 && y<-.198){
        const chin=smooth(.078,.106,z)*smooth(.175,.145,z)*smooth(.06,.029,ax);
        w.y+=chin*Math.max(0,-.211+1.9*x*x-w.y);
      }
      w.applyMatrix4(rest);p.setXYZ(i,w.x,w.y,w.z);
      if(!body){
        const shade=(dental[i]?.32:.11)+.655*lingual;
        colors.set([shade,shade*.82,shade*.75],3*i);
        continue;
      }
      // Warm rust, dark ears, an asymmetric blaze, bib and front socks.
      const blazeX=.001+.006*Math.sin(y*32+.45);
      const blaze=smooth(.039,.015,Math.abs(x-blazeX)-.017*bell((y-.064)/.046))
        *smooth(.015,.09,z)*smooth(-.135,-.056,y)*smooth(.18,.132,y);
      const chest=smooth(.113,.038,Math.abs(v.x+.009))*smooth(.55,.72,v.y)
        *smooth(.99,.88,v.y)*smooth(.31,.442,v.z);
      const socks=smooth(.181,.05,v.y+.027*Math.sin(v.x*14))*smooth(.12,.32,v.z);
      const pale=Math.max(blaze,chest,socks);
      const feather=(1-.63*ear)*(1-.977*smooth(.12,.58,eye));
      const tint=[.73,.395,.215].map((c,k)=>(c*feather)*(1-pale)+pale*[1,1,.97][k]);
      colors.set(tint,3*i);
    }
    p.needsUpdate=true;
    g.morphAttributes.position=shapes;
    g.morphTargetsRelative=true;
    mesh.updateMorphTargets();
    morphs.push(mesh.morphTargetInfluences);
    g.setAttribute('color',new T.BufferAttribute(colors,3));
    mesh.material.vertexColors=true;mesh.material.needsUpdate=true;
    if(!body){
      // The supplied wet-mouth roughness map produces white flashes in the
      // close camera as the head tilts. Soften the highlight on the study copy.
      mesh.material.roughnessMap=null;
      mesh.material.roughness=.63;
      if('specularIntensity' in mesh.material)mesh.material.specularIntensity=.32;
    }
    // Preserve the artist's split normals across the many UV islands.
    g.computeBoundingSphere();g.computeBoundingBox();
  }
  const eyes=[-1,1].map(s=>eyeSurface(T,s,character));
  const lips=[joint('lipL'),joint('lipR')].map(j=>({j,pos:j.position.clone()}));
  // Overlay after the mixer. Undo all our transforms before sampling it again:
  // the mixer need not rewrite a bone when two consecutive keyframes agree.
  const neck=joint('neck02');
  const ears=['L','R'].map((suffix,i)=>({
    base:joint('ear'+suffix),tip:joint('ear_tip'+suffix),side:i?-1:1
  }));
  const tail=Array.from({length:8},(_,i)=>joint('tail0'+(i+1)));
  const touched=[neck,head,jaw,tongue,...lips.map(l=>l.j),...ears.flatMap(e=>[e.base,e.tip]),...tail];
  const saved=touched.map(j=>({j,p:j.position.clone(),q:j.quaternion.clone()}));
  let applied=false;
  function restore(){
    if(!applied)return;
    for(const {j,p,q} of saved){j.position.copy(p);j.quaternion.copy(q)}
    applied=false;
  }
  const up=new T.Vector3(0,1,0),source=new T.Vector3(),desired=new T.Vector3();
  const orientations=tail.map(()=>new T.Quaternion());
  const parentQ=new T.Quaternion(),deltaQ=new T.Quaternion(),frameQ=new T.Quaternion();
  const restDown=[.89,.79,.74,.46,.15,.035,-.09,-.18];
  function body({emotion,time=0,phase=0,listen=0,clipMouth=false}){
    if(applied)throw Error('Call restore before sampling a new pose');
    for(const {j,p,q} of saved){p.copy(j.position);q.copy(j.quaternion)}
    applied=true;
    const {happy:h,doubt:d,angry:a,calm:c}=emotion;
    const t=time,roll=-.264*d+.082*h+.102*a+.017*c*Math.sin(1.37*t);
    const pitch=.067*c-.073*h+.143*a-.05*d;
    // Tilt around the anatomical front axis. Keep the muzzle above the chest.
    if(!clipMouth){
      neck.rotateY(.23*roll);
      head.rotateY(.77*roll);head.rotateX(-pitch);head.rotateZ(-.093*d);
    }
    const bark=clipMouth?.42:1;
    for(const {base,tip,side:s} of ears){
      // A local ear twitch should not mechanically mirror the opposite pinna.
      const lifted=s<0?d:0,low=s>0?d:0;
      const twitch=bell(((t+(s>0?1.18:0))%3.3-.46)/.12);
      const bounce=Math.sin(phase*2+s*.46);
      const outward=.085*listen+.33*h+.55*lifted+.045*low+.24*a-.045*c;
      const tension=(.095+.28*lifted+.055*h-.078*c)*twitch;
      base.rotateZ(s*bark*(outward+tension+.10*h*bounce+.034*Math.sin(2.4*t+s)));
      base.rotateX(bark*(.28*h+.27*lifted-.32*low-1.10*a-.12*c+.10*h*bounce+.09*twitch));
      base.position.z+=bark*(.011*h+.014*lifted-.009*c-.010*a+.007*tension);
      tip.rotateZ(s*bark*(-.29*h-.28*lifted+.16*a+.185*h*Math.sin(2*phase+s*.46-1.1)+.14*twitch));
      tip.rotateX(bark*(-.32*h-.28*lifted+.20*a+(.028+.088*h+.055*lifted)*Math.sin(phase-.9+s*.7)+.22*twitch));
    }
    // Aim each segment from the sampled clip, preserving its original twist.
    // The local axes reverse partway down the imported chain.
    scene.updateMatrixWorld(true);
    scene.getWorldQuaternion(frameQ);
    tail[0].parent.getWorldQuaternion(parentQ);
    tail.forEach((j,i)=>j.getWorldQuaternion(orientations[i]));
    for(let i=0;i<tail.length;i++){
      const u=i/7, wag=phase-u*.96;
      const flick=Math.sin(3*t-u)*Math.pow(.5+.5*Math.sin(2.1*t-u*.3),5);
      const baseYaw=.34+.17*u+.20*Math.sin(wag);
      const yaw=(1-c-h-d-a)*baseYaw
        +c*(.58+.28*u+.14*Math.sin(wag))
        +h*(.97+.28*u)*Math.sin(wag)
        +d*(-.49-.26*u+.52*flick+.105*Math.sin(wag))
        +a*(.06+.055*Math.sin(wag)+.018*Math.sin(5*t));
      const down=restDown[i]*(1-.96*h-.89*a-.41*d)
        +c*(.018-.08*u)+h*(-.035-.55*u+.125*Math.cos(2*wag))
        +d*(-.13*u-.19*flick)+a*(-.30-.26*u);
      const q=orientations[i];
      source.copy(up).applyQuaternion(q);
      desired.set(Math.sin(yaw)*Math.cos(down),-Math.sin(down),-Math.cos(yaw)*Math.cos(down)).applyQuaternion(frameQ);
      deltaQ.setFromUnitVectors(source,desired);
      if(clipMouth)deltaQ.slerp(identity,.72);
      q.premultiply(deltaQ);
      tail[i].quaternion.copy(parentQ).invert().multiply(q);
      parentQ.copy(q);
    }
    scene.updateMatrixWorld(true);
  }
  const identity=new T.Quaternion();

  const neutral=jaw.quaternion.clone(),tongueRest=tongue.quaternion.clone(),tonguePos=tongue.position.clone();
  const axis=new T.Vector3(1,0,0);
  const gaze=new T.Vector3();
  function face({target,blink=0,emotion=expression(),jaw:open=0,round=0,tip=0,listen=0,clipMouth=false}={}){
    const {calm:c,happy:h,doubt:d,angry:a}=emotion;
    const smile=h-.31*d-.56*a,listenAmount=limit(listen);
    open=limit(open);round=limit(round);tip=limit(tip);
    character.updateWorldMatrix(true,false);
    if(target&&[target.x,target.y,target.z].every(Number.isFinite))
      character.worldToLocal(gaze.copy(target));
    else gaze.set(0,0,3);
    for(const eye of eyes)eye.update(gaze,limit(blink),emotion);
    for(const weights of morphs){
      weights[0]=clipMouth?0:smile*(1-.35*round)*(.64+.36*smooth(0,.15,open));
      weights[1]=clipMouth?0:round;
      weights[2]=.75*h-.42*c+.18*listenAmount;
      weights[4]=h;
      weights[5]=d;
      weights[6]=a;
      weights[7]=a*(clipMouth?.4:smooth(.015,.21,open));
      weights[3]=clipMouth?0:1-smooth(.015,.17,open);
    }
    if(!clipMouth){
      jaw.quaternion.copy(neutral).multiply(new T.Quaternion().setFromAxisAngle(axis,.143-.515*open-.012*smile*smooth(0,.16,open)));
      tongue.position.copy(tonguePos);
      tongue.position.y+=-.025+.026*smooth(.06,.45,open)-.033*a;
      tongue.quaternion.copy(tongueRest).multiply(new T.Quaternion().setFromAxisAngle(axis,open*(.23*tip-.08*round)));
      for(const {j,pos} of lips){
        j.position.copy(pos);
        j.position.x+=Math.sign(pos.x)*(.006*smile-.009*round);
        j.position.y+=-.006*smile+.007*round;
        j.position.z+=(.008*smile+.008*a)*smooth(.01,.19,open)+.003*open;
      }
    }
  }
  return {body,restore,face,character,eyes};
}

function eyeSurface(T,side,parent){
  // Cornea and the two eyelids share a curved almond-shaped opening.
  // Build once. Refit the lid boundary and shade the iris in local 3D at runtime.
  const n=96, half=24,rows=half*2+8,cols=n+1;
  const geometry=new T.BufferGeometry(), indices=[];
  const xyz=new T.BufferAttribute(new Float32Array(cols*(rows+1)*3),3);
  const rgb=new T.BufferAttribute(new Float32Array(cols*(rows+1)*3),3);
  for(let i=0;i<rows;i++)for(let k=0;k<n;k++){
    const a=cols*i+k;indices.push(a,a+1,a+cols,a+1,a+1+cols,a+cols);
  }
  geometry.setAttribute('position',xyz);geometry.setAttribute('color',rgb);geometry.setIndex(indices);
  const mesh=new T.Mesh(geometry,new T.MeshBasicMaterial({side:T.DoubleSide,vertexColors:true}));
  mesh.frustumCulled=false;mesh.name=side>0?'eye.L':'eye.R';parent.add(mesh);
  const center=new T.Vector3(side*(side<0?.059:.076),-.001,side<0?.199:.179);
  const point=new T.Vector3(),dir=new T.Vector3();
  const nx=.43*side,nz=Math.sqrt(1-nx*nx);
  const pivot=center.clone().add(new T.Vector3(-nx,0,-nz).multiplyScalar(.033));
  const aim=new T.Vector3();
  function update(target,blink,emotion){
    const {calm,happy,doubt,angry}=emotion;
    const high=side<0?doubt:0,lowSide=side>0?doubt:0;
    dir.subVectors(target,pivot);
    const yaw=clampAngle(Math.atan2(dir.x,Math.max(.16,dir.z)));
    const pitch=clampAngle(Math.atan2(dir.y,Math.max(.16,Math.hypot(dir.x,dir.z))));
    aim.set(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch));
    const dx=.033*Math.sin(yaw)*Math.cos(pitch),dy=.033*Math.sin(pitch);
    for(let k=0;k<=n;k++){
      const u=2*k/n-1,edge=Math.max(0,1-u*u),h=.0158*Math.pow(edge,.7);
      const x=u*.0295;
      const outside=side*u;
      const slant=outside*(.0017+.011*angry+.005*lowSide-.004*happy-.004*high);
      const seam=slant+h*(-.16+.42*happy-.32*calm);
      const brow=.99-.41*calm-.04*happy+.31*high-.71*lowSide-.67*angry;
      const lid=.9-.12*calm-.51*happy+.11*high-.14*lowSide-.16*angry;
      const top=(1-blink)*(h*brow+slant)+blink*seam;
      const low=(1-blink)*(-h*lid+slant)+blink*seam;
      for(let j=0;j<=rows;j++){
        const f=(j-4)/(2*half),lid=f<0||f>1;
        const t=Math.max(0,Math.min(1,f)),l=Math.abs(f-t)*half/2;
        const y=low+(top-low)*t+(f-t)*half/2*(.006+Math.abs((f<0?-h:h)-(f<0?low:top)));
        const z=-(x*x+y*y)*11.5+.0006-l*l*.0045-Math.pow(u,6)*.003;
        point.set(center.x+x*nz+z*nx,center.y+y,center.z-x*nx+z*nz);
        const id=j*cols+k;
        xyz.setXYZ(id,point.x,point.y,point.z);
        const a=x-dx,b=y-dy,d=Math.hypot(a,b)/.021;
        const fibers=.05*Math.sin(47*Math.atan2(b,a)+12*d)+.035*Math.cos(81*Math.atan2(b,a));
        const sparkle=bell(Math.hypot(a+.0061,b-.0062)/.00184)+.38*bell(Math.hypot(a-.006,b-.002)/.0012);
        const radius=.625+.055*happy-.15*angry;
        const iris=(.41-.28*b/.016+fibers)*smooth(1,.83,d)*smooth(radius,radius+.085,d);
        const white=.052*smooth(.98,1.24,d)*smooth(.028,.021,Math.abs(x));
        const shade=(.23+.77*smooth(0,.01,top-y))*smooth(.97,.63,Math.abs(u));
        if(lid||blink>=.999){
          const fur=smooth(.2,.8,l);
          rgb.setXYZ(id,.004+.071*fur,.001+.023*fur,.001+.009*fur);
        }else{
          rgb.setXYZ(id,shade*(.003+.405*iris+white)+sparkle,shade*(.002+.16*iris+white*.86)+sparkle,
            shade*(.0015+.036*iris+white*.7)+sparkle);
        }
      }
    }
    xyz.needsUpdate=rgb.needsUpdate=true;
    return aim;
  }
  return {update,mesh,pivot,aim};
}
