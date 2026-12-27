// Shared by the private runtime packer and the headset installer. No SSH or writes here.
import {readFileSync as read} from 'node:fs';
import {createHash} from 'node:crypto';

const file=f=>read(new URL(f,import.meta.url),'utf8').replaceAll('\r\n','\n');
export function buildFiles(op,arg){
  const files={};
  if(op==='geometry'){
    const source=arg==='--haptics'?'companion-haptics':arg==='--hands'?'companion-hands':arg==='--comfort'?'companion-comfort':arg==='--audio'?'companion-audio':arg==='--near'?'companion-near':arg==='--toy'?'teddy-gl':'companion-geometry';
    files['geometry.cpp']=file('../test/'+source+'.cpp');
  }
  if(op==='build'||op==='room-build'){
    const shared=[
      'dog.cpp','dog.hpp','hands.hpp','bare.hpp','quality.hpp','signals.hpp','mesh.hpp','finish.hpp',
      'anatomy.hpp','lab.hpp','labshader.hpp','space.hpp','posture.hpp','pivot.hpp',
      'focus.hpp','teddy.hpp','shadow.hpp','comfort.hpp','haptics.hpp'
    ];
    const specific=op==='room-build'?['room.cpp','trail.hpp']:['vrpreferences.json','profile.cpp'];
    for(const name of [...shared,...specific])files[name]=file(name);
  }
  if(op==='build'&&arg){
    const packed=read(arg);
    if(packed.length>32*1024*1024||packed[0]!==31||packed[1]!==139)throw Error('Use companion/pack.mjs first');
    files.labrador=packed.toString('base64');
    files.sha=createHash('sha256').update(packed).digest('hex');
  }
  return files;
}
