// Companion design experiment. No live input, network, memory or app integration.
// Gesture interpretation is upstream. This layer only sees recognized contacts.
export function interaction() {
  let phase='ground', zone=null, start, last=-Infinity, armed=true, held=false;
  return ({ms,tracked,contact,grip,handY,atSurface=false})=>{
    if (!Number.isFinite(ms) || ms<last) throw Error('Tid');
    last=ms;
    const event=cue=>({phase,zone,cue});
    if(!tracked || !Number.isFinite(handY)) {
      if(phase==='carry') phase='recover';
      if(phase==='pending') phase='ground';
      held=false;
      armed=false;
      zone=null;
      return event('pause');
    }
    const pressed=grip===true && armed && !held;
    held=grip===true;
    if(!held) armed=true;
    if(phase==='recover') {
      if(!atSurface) return event('returnToSupport');
      phase='ground';
      return event('settle');
    }
    if(phase==='carry') {
      if(held) return event(null); // The grip owns the zone until release.
      phase=atSurface?'ground':'recover';
      zone=null;
      return event(atSurface?'settle':'returnToSupport');
    }
    if(phase==='pending') {
      if(!held || contact!==zone || ms-start.ms>700) {
        phase='ground';
        zone=null;
      } else if(ms-start.ms>=80 && handY-start.y>=0.03) {
        phase='carry';
        return event(zone==='tail'?'protest':'relax');
      }
    } else if(pressed && ['belly','tail'].includes(contact)) {
      phase='pending';
      zone=contact;
      start={ms,y:handY};
    }
    return event(null);
  };
}

// A/D describe a repertoire. Even an expressive dog can stay quiet.
// These choices affect presentation, never tool, memory or camera permissions.
export function initiative({level,attention,trigger,quiet=false,busy=false,repeated=false}) {
  const available={A:1,B:2,C:3,D:4}[level] ?? 0;
  const needed={observation:1,mood:2,activity:3,habit:4}[trigger] ?? Infinity;
  if (repeated || needed>available) return 'rest';
  if (quiet || busy || attention==='none') return 'solo';
  return attention==='speak'?'invite':attention==='glance'?'glance':'solo';
}
