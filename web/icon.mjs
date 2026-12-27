// A single drawing for the launcher, Qt window and web panels. Work in a
// 128-unit square so the outline is still one pixel wide at 32 px.
export function bosseIcon(){
  const ink='#192338';
  const ramp=(id,top,bottom)=>`<linearGradient id="${id}" x2="0" y2="1"><stop stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/></linearGradient>`;
  const line=(d,fill='none',width=0,color=ink)=>`<path d="${d}" fill="${fill}" stroke="${color}" stroke-width="${width}"/>`;
  const oval=(x,y,w,h,fill)=>`<ellipse cx="${x}" cy="${y}" rx="${w}" ry="${h}" fill="${fill}"/>`;
  const mirror=part=>part+'<g transform="translate(128 0) scale(-1 1)">'+part+'</g>';
  const ear=line('M44 28Q31 22 17 42C4 59 7 72 16 81Q24 89 35 71L44 45Z','url(#ear)',4)
    +line('M16 62Q20 46 32 37','none',3,'#ffb152');
  const skull='M64 17C89 17 99 30 101 55C102 66 108 73 103 86C98 100 80 103 64 103C48 103 30 100 25 86C20 73 26 66 27 55C29 30 39 17 64 17Z';
  const eye=x=>oval(x,60,8.2,9.3,ink)+oval(x-2.1,56.9,2.9,2.9,'#fffaf2');
  const smile='M40 82Q64 90 88 82Q82 108 64 108Q46 108 40 82Z';
  const snout='M64 66C78 66 89 69 91 81C93 93 75 98 64 87C53 98 35 93 37 81C39 69 50 66 64 66Z';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 128 128" stroke-linecap="round" stroke-linejoin="round">
    <defs>
      ${ramp('tile','#88f9d1','#1db3ae')}
      ${ramp('ear','#de792e','#914122')}
      ${ramp('fur','#ffd87b','#ef8b31')}
      ${ramp('cream','#fff4d7','#ffdb9d')}
    </defs>
    <rect x="2" y="2" width="124" height="124" rx="31" fill="url(#tile)" stroke="#123341" stroke-width="3"/>
    <g transform="rotate(-8 64 64)">
      ${mirror(ear)}
      ${line(skull,'url(#fur)',4)}
      ${line('M36 40Q43 22 68 23','none',3.5,'#ffecac')}
      ${line('M36 47Q40 41 48 43M79 45Q85 41 92 46','none',3.6,'#8e451f')}
      ${eye(44)}${eye(84)}
      ${line(smile,ink,3)}
      ${line('M55 91L57 104C58 119 79 119 80 104L81 90Z','#fa6672',4)}
      ${line('M67 93L68 102','none',2.8,'#ba364f')}
      ${line(snout,'url(#cream)')}
      ${line('M37 82C38 95 55 96 64 87C75 98 91 93 91 81M64 87V80','none',3.8)}
      ${line('M51 71C51 64 77 64 77 71Q77 79 64 83Q51 79 51 71Z',ink)}
      ${line('M56 71Q59 69 65 70','none',2.6,'#657484')}
    </g>
  </svg>`;
}
