// Private Frame runtime data. Use the same hash-pinned mesh as the Windows study.
// All positions, skin weights and displacements stay in bind space.
import {createLabrador} from './labrador.mjs';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import path from 'node:path';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
const [asset,out,toolDir]=process.argv.slice(2);
if(!asset||!out||!toolDir)throw Error('node companion/pack.mjs Labrador_AllAnimations.glb labrador.gz tools-dir');
for(const f of [asset,path.dirname(out),toolDir]){
  const rel=path.relative(fileURLToPath(new URL('../',import.meta.url)),fs.realpathSync(f));
  if(!path.isAbsolute(rel)&&!rel.startsWith('..'+path.sep))throw Error('Keep private data outside Git');
}
const require=createRequire(path.resolve(toolDir,'package.json'));
const T=require('three'),{GLTFLoader}=require('three/examples/jsm/loaders/GLTFLoader.js');
const {PNG}=require('pngjs'),jpeg=require('jpeg-js');
const buf=fs.readFileSync(asset);
assert.equal(createHash('sha256').update(buf).digest('hex'),'3cbfa00efef04738433bf685fb64c37576cf565ce6fef4d083927c7ea7860c98');
const offset=20+buf.readUInt32LE(12), json=JSON.parse(buf.toString('utf8',20,offset)),bin=buf.subarray(offset+8);
const texture = i => {
 const im=json.images[i],bv=json.bufferViews[im.bufferView],d=bin.subarray(bv.byteOffset,bv.byteOffset+bv.byteLength);
 return im.mimeType==="image/png"?PNG.sync.read(d):jpeg.decode(d,{useTArray:true});
};
const textures=[texture(0),texture(2)];
json.materials=json.materials.map(({name})=>({name}));delete json.images; delete json.textures;
const str=JSON.stringify(json), content=Buffer.from(str+' '.repeat((-Buffer.byteLength(str))&3));
const glb=Buffer.concat([buf.subarray(0,20),content,buf.subarray(offset)]);
glb.writeUInt32LE(glb.length,8); glb.writeUInt32LE(content.length,12);
const {scene,animations}=await new GLTFLoader().parseAsync(glb.buffer.slice(glb.byteOffset,glb.byteOffset+glb.length),'');
const meshes=[];scene.traverse(o=>{if(o.isSkinnedMesh)meshes.push(o)});
const mixer=new T.AnimationMixer(scene);
function pose(anim="Sit_Idle",phase=.25){
 mixer.stopAllAction();
 let clip=animations.find(a=>a.name===anim);
 mixer.clipAction(clip).play();
 mixer.setTime(clip.duration*phase);
 scene.updateMatrixWorld(true);
 for(let m of meshes)m.skeleton.update();
}

assert.equal(meshes[0].material.name,'Labrador_Mat');
const rig=createLabrador(T,scene);
const bones=meshes[0].skeleton.bones;
assert.equal(bones.length,47);
for(const [i,name] of [[11,'tail01'],[18,'tail08'],[22,'neck01'],[23,'neck02'],[24,'head'],[25,'earL'],[27,'earR'],[29,'jaw'],[30,'tongue'],[31,'lipL'],[32,'lipR']])assert.equal(bones[i].name,name);
const jaw=bones[29].quaternion.clone();
const chunks=[Buffer.from('FRAMEK10')];
function add(data){chunks.push(Buffer.from(data.buffer,data.byteOffset,data.byteLength))}
const matrix=m=>add(Float32Array.from([...m.elements.slice(0,3),...m.elements.slice(4,7),...m.elements.slice(8,11),...m.elements.slice(12,15)]));
pose('Sit_Idle',.45);
bones[29].quaternion.copy(jaw);
scene.updateMatrixWorld(true);
for(const [i,b] of bones.entries()){
  const parent=bones.indexOf(b.parent);
  assert.ok(parent<i&&(i===0||parent>=0));
  add(Int32Array.of(parent));
  matrix(i?b.matrix:b.matrixWorld);
  matrix(meshes[0].skeleton.boneInverses[i]);
}
matrix(rig.character.matrix);
for(const [j,m] of meshes.entries()){
  assert.ok(m.bindMatrix.equals(new T.Matrix4())&&m.matrixWorld.equals(new T.Matrix4()));
  assert.ok(m.skeleton.bones.every((b,i)=>bones[i]===b));
  const g=m.geometry, a=g.attributes,n=a.position.count;
  const values=new Float32Array(46*n);
  for(let i=0;i<n;i++){
    let k=46*i;
    for(const attr of [a.position,a.normal,a.uv,a.color,a.skinIndex,a.skinWeight,a.cheek,...g.morphAttributes.position]){
      if(!attr){k+=3;continue}
      for(let l=0;l<attr.itemSize;l++)values[k++]=attr.getComponent(i,l);
    }
    assert.equal(k,46*(i+1));
  }
  assert.ok(values.every(Number.isFinite));
  add(Uint32Array.of(n,g.index.count));
  add(values);
  add(Uint16Array.from(g.index.array));
  const {width,height,data}=textures[j];
  assert.equal(width,2048);assert.equal(height,2048);
  add(data);
}
// Sample the artist's clips at their authored rate. Sit/Lie are reversible.
for(const [name,frames] of [['Idle',121],['Walk',33],['Sit',46],['Sniff',67],['Play_Bow',114],['Lie_Down',56]]){
  const clip=animations.find(a=>a.name===name);
  assert.ok(clip.duration*30>=frames-.001);
  add(Uint32Array.of(frames));
  for(let f=0;f<=frames;f++){
    pose(name,Math.min(.999999,f/(clip.duration*30)));
    for(const [i,b] of bones.entries())matrix(i?b.matrix:b.matrixWorld);
  }
}
const data=Buffer.concat(chunks);
fs.writeFileSync(out,gzipSync(data,{level:3}),{flag:'wx'});
console.log('Frame Labrador',data.length,'bytes, gzip',fs.statSync(out).size);
