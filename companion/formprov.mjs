// Build a PRIVATE offline preview with a locally licensed Feral Motion asset.
// Source GLB, dependencies and generated preview all stay outside the Git tree.
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {createLabrador,expression,moods,restingJaw} from './labrador.mjs';
const [asset,out,toolDir]=process.argv.slice(2);
if(!asset||!out||!toolDir)throw Error('node companion/formprov.mjs source.glb preview.html tools-dir');
const here=path.dirname(fileURLToPath(import.meta.url));
const root=path.dirname(here);
function external(f){
  const rel=path.relative(root,f);
  if(!path.isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+path.sep))throw Error('Keep local assets outside Git');
}
external(fs.realpathSync(asset));external(fs.realpathSync(path.dirname(out)));
external(fs.realpathSync(toolDir));
const require=createRequire(path.resolve(toolDir,'package.json'));
const bytes=fs.readFileSync(asset);
assert.equal(createHash('sha256').update(bytes).digest('hex'),'3cbfa00efef04738433bf685fb64c37576cf565ce6fef4d083927c7ea7860c98',
 'Expected the reviewed version of Labrador_AllAnimations.glb');
const T=require('three');
const {GLTFLoader}=require('three/examples/jsm/loaders/GLTFLoader.js');
const offset=20+bytes.readUInt32LE(12);
const json=JSON.parse(bytes.toString('utf8',20,offset));
assert.equal(json.skins[0].joints.length,47);
assert.equal(json.animations.length,21);
assert.equal(json.meshes[0].primitives.reduce((n,p)=>n+json.accessors[p.indices].count/3,0),72163);
// Geometry test only. Skip texture decoding on Node, retain all textures in the preview.
json.materials=json.materials.map(({name})=>({name}));
delete json.images;delete json.textures;
const str=JSON.stringify(json), content=Buffer.from(str+' '.repeat((-Buffer.byteLength(str))&3));
const buf=Buffer.concat([bytes.subarray(0,20),content,bytes.subarray(offset)]);
buf.writeUInt32LE(buf.length,8);buf.writeUInt32LE(content.length,12);
const {scene,animations}=await new GLTFLoader().parseAsync(buf.buffer.slice(buf.byteOffset,buf.byteOffset+buf.length),'');
const rig=createLabrador(T,scene);
// The old strip was exposed when the ear rose away from the head.
// Check both cheek patches in head coordinates independent of camera or pose.
const headSpace=rig.character.matrixWorld.clone().invert();
const cheeks=[0,0],v=new T.Vector3(),n=new T.Vector3();
scene.traverse(m=>{
  if(!m.isSkinnedMesh||m.material.name!=='Labrador_Mat')return;
  const {position,normal,cheek}=m.geometry.attributes;
  assert.equal(cheek.count,position.count);
  for(let i=0;i<position.count;i++){
    const weight=cheek.getZ(i);
    assert.ok(weight>=0&&weight<=1);
    if(weight<.999)continue;
    v.fromBufferAttribute(position,i).applyMatrix4(headSpace);
    n.fromBufferAttribute(normal,i).transformDirection(headSpace);
    const side=v.x<0?0:1;
    assert.ok(n.x*Math.sign(v.x)>.7,'inverted cheek under ear');
    assert.ok(Math.abs(v.x)<(side?.14:.20),'cheek protrusion');
    cheeks[side]++;
  }
});
assert.ok(cheeks.every(n=>n>20),'missing cheek coverage');
console.log('Cheek patch vertex counts',cheeks);
const mixer=new T.AnimationMixer(scene);
let testCases=0;
for(const name of ['Sit_Idle','Idle','Bark','Play_Bow']){
  rig.restore();mixer.stopAllAction();
  const clip=animations.find(a=>a.name===name);
  mixer.clipAction(clip).play();
  for(let k=0;k<8;k++){
    rig.restore();
    mixer.setTime(clip.duration*k/8);
    const emotion=expression(moods[k%4],k<4?.45:1);
    rig.body({emotion,time:k/8,phase:k*.75,clipMouth:name==='Bark'});
    scene.updateMatrixWorld(true);
    const before=rig.character.matrixWorld.clone();
    for(const side of [-.25,0,.25]){
      const aim=new T.Vector3(side,.06,1.3);
      const target=rig.character.localToWorld(aim.clone());
      rig.face({target,blink:k===7?1:0,jaw:k/7,emotion,tip:.45,round:.42,clipMouth:name==='Bark'});
      scene.updateMatrixWorld(true);
      assert.ok(before.equals(rig.character.matrixWorld),'eye movement changed the head transform');
      for(const eye of rig.eyes){
        assert.ok(aim.clone().sub(eye.pivot).normalize().distanceTo(eye.aim)<1e-6);
        for(const a of Object.values(eye.mesh.geometry.attributes))assert.ok(a.array.every(Number.isFinite));
      }
      scene.traverse(m=>{
        if(!m.isSkinnedMesh)return;
        m.skeleton.update();
        assert.equal(m.morphTargetInfluences.length,8);
        for(let i=0;i<m.geometry.attributes.position.count;i+=113){
          const p=m.getVertexPosition(i,new T.Vector3());
          assert.ok(Number.isFinite(p.lengthSq()));
        }
      });
      testCases++;
    }
  }
}
console.log(testCases,'target/pose checks passed. Original animation count',animations.length-2,'plus Look and Turn');
// Sample the animation across the whole chain. Including the lower clipped
// poses in a single matrix-finiteness test would miss tail-floor collisions.
rig.restore();mixer.stopAllAction();
const sitting=animations.find(a=>a.name==='Sit_Idle');
mixer.clipAction(sitting).play();mixer.setTime(sitting.duration*.45);
const bones=['head','earL','earR','ear_tipL','ear_tipR',...Array.from({length:8},(_,i)=>'tail0'+(i+1))].map(n=>scene.getObjectByName(n));
const reference=bones.map(b=>b.quaternion.clone());
let poses=0,clearance=Infinity;
const ranges={};
for(const name of moods)for(const strength of [0,.3,.65,1]){
 const emotion=expression(name,strength);
 const x=[],ears=[[],[],[],[]];
 for(let k=0;k<32;k++){
   const phase=2*Math.PI*k/32;
   rig.body({emotion,time:k/12,phase,listen:.34});
   for(const [i,b] of bones.entries()){
     assert.ok(b.matrixWorld.elements.every(Number.isFinite));
     if(i>=5)clearance=Math.min(clearance,b.matrixWorld.elements[13]);
     if(i>=1&&i<=4)ears[i-1].push(b.quaternion.clone());
   }
   x.push(bones.at(-1).matrixWorld.elements[12]);
   if(k%8===0){
     const target=rig.character.localToWorld(new T.Vector3(0,.04,1.3));
     rig.face({target,emotion,jaw:k===0?restingJaw(emotion):.48,round:k===8?.77:0,tip:.4,blink:k===24?1:0});
     for(const eye of rig.eyes){
       const xyz=eye.mesh.geometry.attributes.position;
       const middle=(xyz.count-1)/2;
       assert.ok(xyz.getY(middle+97)>=xyz.getY(middle-97)-1e-6);
       if(k===24)assert.ok(Math.abs(xyz.getY(middle+97)-xyz.getY(middle-97))<1e-6);
     }
   }
   rig.restore();
   assert.ok(bones.every((b,i)=>b.quaternion.equals(reference[i])),'cumulative pose drift');
   poses++;
 }
 assert.ok(ears.every(samples=>samples.some(q=>q.angleTo(samples[0])>.01)),'stationary ear joint');
 if(strength===1)ranges[name]=Math.max(...x)-Math.min(...x);
}
assert.ok(clearance>.035,'tail joint below safety margin');
assert.ok(ranges.happy>.6&&ranges.happy>ranges.calm*3&&ranges.angry<ranges.happy*.28);
console.log(poses,'motion samples. Minimum joint height (m)',clearance,'lateral tail span (m)',ranges);
const js=require('esbuild').buildSync({
  entryPoints:[path.join(here,'studio.mjs')],nodePaths:[path.resolve(toolDir,'node_modules')],
  platform:'browser',format:'iife',bundle:true,write:false,minify:true,legalComments:'inline'
}).outputFiles[0].text;
const html=fs.readFileSync(path.join(here,'studio.html'),'utf8');
const license=fs.readFileSync(path.resolve(toolDir,'node_modules/three/LICENSE'),'utf8');
fs.writeFileSync(out,html.replace('<!--THREE-->',()=>'<!--'+license+'-->')
  .replace('<!--ASSET-->',()=>bytes.toString('base64'))
  .replace('/*STUDIO*/',()=>js),{flag:'wx'});
console.log('Private offline preview created');
