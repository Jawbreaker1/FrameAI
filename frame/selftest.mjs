import {execFileSync,spawn} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {once} from 'node:events';
import {fileURLToPath} from 'node:url';
import {ssh,sshArgs} from './peer.mjs';

const spatial=process.argv.includes('--spatial');
if(spatial&&process.argv.length!==3)throw Error('Kör --spatial separat, utan XR.');
const toy=process.argv.includes('--toy');
if(toy&&process.argv.slice(2).some(x=>!['--toy','--xr'].includes(x)))throw Error('Kör --toy separat eller med --xr');
const reflect=['--reflect','--reflect-pc','--reflect-view'].includes(process.argv[2]);
const reflectView=process.argv[2]==='--reflect-view';
const extremeEn=process.argv[2]==='--extreme-en';
const extreme=extremeEn||process.argv[2]==='--extreme';
const friend=extreme||reflect||process.argv.includes('--friend');
if(friend&&process.argv.length!==3)throw Error('Kör --friend separat, utan XR.');
const instinct=process.argv.includes('--instinct');
const identity=process.argv.includes('--identity');
const handScene=process.argv[2]==='--recognition';
const together=process.argv[2]==='--together';
const dialog=process.argv[2]==='--read-dialog';
const reading=['--read-still','--read-recent','--read-dialog'].includes(process.argv[2]);
let still;
if(reading){
  if(process.argv.length!==3)throw Error('Use a single approved JPEG on stdin.');
  const input=readFileSync(0);
  if(input.length<4||input.length>3*1024*1024||input.readUInt16BE()!==0xffd8||input.readUInt16BE(input.length-2)!==0xffd9)throw Error('JPEG');
  still=input.toString('base64');
}
const activity=process.argv[2]==='--activity';
const menus=['--menus','--menus-pc'].includes(process.argv[2]);
if(menus&&process.argv.length!==3)throw Error('Kör menyprovet separat.');
const stand=['--floor-stand','--floor-stand-pc'].includes(process.argv[2]);
const pc=['--reflect-pc','--english-pc','--menus-pc','--handover-pc','--floor-stand-pc'].includes(process.argv[2]);
const english=['--english-pc','--english'].includes(process.argv[2]);
const approach=stand||english||process.argv[2]==='--approach';
if(approach&&process.argv.length!==3)throw Error('Use --approach alone.');
const sightVoice=process.argv[2]==='--sight-voice';
const handover=['--handover','--handover-pc'].includes(process.argv[2]);
if(handover&&process.argv.length!==3)throw Error('Kör omkopplingsprovet separat.');
const speechLog=process.argv[2]==='--speech-log';
const latency=process.argv[2]==='--latency'||handover||speechLog;
const moments=(latency&&!pc)||sightVoice||reading||activity||together||process.argv[2]==='--moments';
const piano=moments||handScene||process.argv.includes('--piano');
if(piano&&process.argv.length!==3)throw Error('Kör --piano separat, utan XR.');
if(identity&&process.argv.length!==3)throw Error('Kör --identity separat, utan XR.');
const continuity=process.argv.includes('--continuity');
const language=continuity||process.argv.includes('--language');
if(language&&process.argv.length!==3)throw Error('Kör --language separat, utan XR.');
const autoTV=process.argv[2]==='--tv';
const objects=handScene||process.argv[2]==='--objects';
const focus=autoTV||process.argv[2]==='--focus';
if(focus&&(process.argv.length!==5||process.argv.slice(3).some(f=>!f.endsWith('.jpg'))))throw Error('Use --focus synthetic-off.jpg synthetic-on.jpg');
if(objects&&!handScene&&(process.argv.length!==4||!process.argv[3].endsWith('.jpg')))throw Error('Use --objects synthetic-box.jpg');
const scene=focus||(objects&&!handScene)?process.argv.slice(3).map(f=>readFileSync(f).toString('base64')):undefined;
const social=handover||approach||friend||objects||focus||language||piano||identity||instinct||process.argv.includes('--social');
const parallel=toy||social||process.argv.includes('--research');
const dog=parallel||process.argv.includes('--dog')||process.argv.includes('--silent');
const silent=toy||process.argv.includes('--silent');
const phrases=['Vad är två plus tre?','', 'Vad är Sveriges huvudstad?', '', '', '', '', 'Vad är tio plus ett?'];
if(dog)phrases[0]='Säg bara men mamma får lilla Molly följa med och räkna sedan sakta från ett till tio.';
if(parallel){
 phrases[0]='Kolla upp på webben i bakgrunden vilket år Vasa sjönk, och vilket år skeppet bärgades. Ta det från Vasamuseets hemsida.';
 phrases[2]='Du, ställ dig upp och säg vad du tycker om katter medan vi väntar.';
}
if(social){
 phrases[0]='Lägg dig ner. Titta nu, vilken färg har hela bilden?';
 phrases[2]='Vad är det jag samlar på? Och kom ihåg att jag älskar ishockey.';
 phrases[7]='Ställ dig upp och säg vilken sport jag älskar enligt ditt minne.';
}
if(approach){
 phrases[0]='Titta på lådan.';
 phrases[2]='Gå fram till lådan.';
 phrases[7]='';
}
if(stand){
 phrases[0]='Kan du gå bort till gitarren och ställa dig där?';
 phrases[2]='';
}
if(english){
 phrases[0]='@en Look at the box.';
 phrases[2]='@en Walk over to the box.';
 phrases[7]='@en I deserve a gold medal for opening that cardboard box faster than you could ever manage.';
 phrases[8]='@en Can you stay with me for a bit because I have had a really rough day?';
 phrases[9]='@en How long ago was our last chat and what did we do together?';
}
if(friend){
 phrases[0]='Nu har du din nalle igen. Vem är din bästa kompis egentligen, jag eller den där lilla skiten?';
 phrases[2]='Lägg dig ner.';
 phrases[7]='Släpp nallen på golvet, är du snäll.';
 phrases[9]='Kan du hämta nallen från golvet igen?';
 phrases[8]='Du, jag har haft en riktigt tung dag. Jag känner mig ensam. Kan du bara vara hos mig en stund?';
}
if(extreme){
 phrases[0]=extremeEn?'@en Why should you get to sleep in my bed when your teddy doesn\'t snore like you do?':
   'Varför ska du få sova i min säng när din nalle är så mycket tystare än du?';
 phrases[2]=extremeEn?'@en Do I qualify as a professional athlete now that I bought running shoes and never ran a single mile?':
   'Visst är jag elitidrottare nu när jag köpt löparskor utan att springa en enda meter?';
 phrases[7]=extremeEn?'@en Can you just stay with me for a while because today I feel really lonely?':
   'Kan du stanna hos mig en stund för jag känner mig så ensam idag?';
 phrases[8]=phrases[9]='';
}
if(reflect){
 phrases[0]='Jag tycker slutet blev alldeles för lyckligt. Hon stannade ju bara för hans skull. Vad tycker du?';
 phrases[2]='Men tänk om hon faktiskt ville stanna?';
 phrases[7]='Äsch. Jag hade nog gått. Skulle du ha följt med mig?';
 phrases[8]=phrases[9]='';
}
if(focus){
 phrases[0]='Titta på kartongen på golvet framför dig. Vad ser du på den?';
 phrases[2]='Nu tittar vi på tv tillsammans. Vänd dig mot teven och titta på den.';
 phrases[7]='Titta på mig igen och säg hej.';
 phrases[8]='Den här serien tar ju evigheter på sig. Jag gillar ändå att det går så långsamt. Vad tycker du om serien?';
}
if(objects){
 phrases[0]='Vad är det för någonting som ligger här, tror du?';
 phrases[2]=phrases[7]='';
}
if(language){
 phrases[0]='@en What color is grass in the summer? Please answer with one word.';
 phrases[2]='Kan vi byta samtalsspråk till engelska?';
 phrases[7]='Ja, jag bekräftar bytet till engelska.';
 phrases[8]='Vilken färg har snö? Svara bara med ett ord.';
}
if(continuity){
 phrases[0]='@en Tell me in one complete sentence what colors grass, snow, and a clear sky usually have.';
 phrases[2]='Kan vi byta samtalsspråk till engelska?';
 phrases[7]='Nej, jag ångrar mig. Vi behåller samma språk som innan.';
 phrases[8]='@en Name the first five days of the week, in order, starting with Monday.';
}
if(piano){
 phrases[0]=handScene?'Vad är det här för någonting, tror du?':'Vilken pianotangent pekar jag på?';
 phrases[2]=phrases[7]='';
}
if(moments){
  phrases[0]='Vilket instrument syntes alldeles nyss, innan det försvann? Svara kort.';
  phrases[2]='Vilken färg har den stora rutan framför oss just nu?';
  phrases[7]='Nu har jag klantat mig. Jag försökte spela med armbågen. Hur smart var det?';
}
if(sightVoice){
  phrases[0]='Ser du något grönt här?';
  phrases[2]='Har den gröna fyrkanten flyttats sen nyss?';
  phrases[7]='Och nu då? Har den stora gröna fyrkanten flyttats?';
  phrases[8]='Nu undrar jag en annan sak. Har min lilla bil flyttats också?';
}
if(reading){
  phrases[0]='Vilken titel är markerad just nu? Säg vad det står.';
  phrases[2]=phrases[7]='';
}
if(activity){
  phrases[0]='I vårt äventyr fick vi en grön nyckel av en bagare vid fyren. Vad tycker du om det?';
  phrases[2]='Vem gav oss nyckeln i början av vårt äventyr? Svara kort.';
  phrases[7]='Minns du vad lådan i verkstaden hade för färg?';
}
if(dialog){
  phrases[0]='Ser du något spännande?';
  phrases[2]='Vilken då?';
}
if(together){
  phrases[0]='Vi tittar på Interstellar ihop. Jag tar soffan, var vill du ligga?';
  phrases[2]='Vad vill du helst ha till snacks om du får välja?';
  phrases[7]='Vad är själva utgångspunkten i den här filmen? Inga avslöjanden.';
}
if(identity){
 phrases[0]='Jag döper dig till Sigge.';
 phrases[2]='Vi är i Malmö. Kom ihåg det här nätet.';
 phrases[7]='Vad heter du och vilken stad är vi i? Svara bara med två ord.';
}
if(instinct){
 phrases[0]='Kan du morra?';
 phrases[2]='Kom hit.';
 phrases[7]='Nu visar jag en ny bild. Titta, vilken färg är den stora formen i mitten?';
 phrases[8]='Min staty är från World of Warcraft. Han är eldens herre med en stor hammare. Gissa vilken figur jag menar.';
}
if(latency){
 phrases[0]='Vad heter du? Svara kort.';
 phrases[2]='Gillar du katter? Svara kort.';
 phrases[7]='Vad är tre plus två? Säg bara svaret.';
 phrases[8]='Vilken färg har den stora rutan framför oss? Säg bara färgen.';
}
if(speechLog){
 phrases[0]='Bosse, jag har en röd cykel med en gul sadel. Vad tycker du om den kombinationen? Svara kort.';
 phrases[2]='@en Would you rather run beside my bike or sit in the basket? Give me one reason.';
 phrases[7]='Vad hade min cykel för färg? Svara med bara färgen.';
 phrases[8]='@en What colour was the saddle? Just the colour, please.';
}
if(handover){
 phrases[0]='I vår lek är det hemliga ordet ananas. Upprepa bara det ordet.';
 phrases[2]='Vad blir tre plus två? Säg bara svaret.';
 phrases[7]='Nu är färgen på min låtsascykel lila. Upprepa bara färgen.';
 phrases[8]='Vad var vårt hemliga ord och vilken färg hade låtsascykeln? Svara kort.';
 phrases[9]='@en Would you rather run beside my bike or sit in the basket? Give one reason.';
}
const samples=menus||silent||autoTV||spatial?[]:execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-ExecutionPolicy','RemoteSigned','-File',
  fileURLToPath(new URL('../test/speech.ps1',import.meta.url))], {
  input:JSON.stringify(phrases.filter(Boolean)), windowsHide:true,encoding:'utf8',maxBuffer:4*1024*1024
}).trim().split(/\r?\n/);
const read=name=>readFileSync(new URL(name,import.meta.url),'utf8');
const test=Buffer.from((approach?read('../test/box-image.mjs')+'\n':'')+((piano||reflectView)?read('../test/keyboard-image.mjs')+'\n':'')+read('./headset-test.mjs')).toString('base64');
const cmd='set -eu; umask 077; ulimit -c 0; cd "$HOME/.frameai"; test -f .frameai-owner; '+
  'exec 9>.lock; flock -n 9 || exit 2; export HOME=$PWD PATH=$PWD:$PATH CODEX_HOME=$PWD/codex-home '+
  'XDG_CACHE_HOME=$PWD/cache XDG_STATE_HOME=$PWD/state XDG_DATA_HOME=$PWD/data XDG_CONFIG_HOME=$PWD/config TMPDIR=$PWD/tmp '+
  'QT_QPA_PLATFORM=offscreen QT_QUICK_BACKEND=software LANG=C.UTF-8; '+
  'IFS= read -r program; exec '+
  (menus?'xvfb-run -a -s "-screen 0 1200x1000x24 -nolisten tcp" env QT_QPA_PLATFORM=xcb ':'')+
  './node --input-type=module -e "$(printf %s "$program" | base64 -d)"';
const child=pc?spawn(process.execPath,['--input-type=module','-e',Buffer.from(test,'base64').toString()],{
  windowsHide:true,stdio:['pipe','inherit','inherit']
}):spawn(ssh,[...sshArgs(),'-o','ClearAllForwardings=yes','frame',cmd],{
  windowsHide:true,stdio:['pipe','inherit','inherit']
});
child.stdin.on('error',()=>{});
// Keep the SSH command below the Windows command line limit.
if(!pc)child.stdin.write(test+'\n');
child.stdin.end(JSON.stringify({reflectView,stand,speechLog,menus,english:english||extremeEn,approach,sightVoice,spatial,still,scene,autoTV,objects,friend,piano:piano||reflectView,moments:moments||reflectView,together,identity,dog,silent,parallel,social,instinct,toyTest:toy,xr:(social||toy)&&process.argv.includes('--xr'),runner:(handover?'const withView='+!pc+';\n':'')+(extreme?'const extremeLocale='+JSON.stringify(extremeEn?'en':'sv')+';\n':'')+(english?'const englishTrial=true;\n':'')+(approach?'const approachTrial=true,standTrial='+stand+';\n':'')+(sightVoice?'const motionTrial=true;\n':'')+(reflect?'const reflectionTrial=true,reflectionView='+reflectView+';\n':'')+(reading?'const withNotes='+(dialog||process.argv[2]==='--read-recent')+',dialog='+dialog+';\n':'')+(together?'const together=true;\n':'')+(objects?'const objectsOnly=true, handScene='+handScene+';\n':'')+(continuity?'const checkContinuity=true;\n':'')+read(speechLog?'../test/speech-log.mjs':handover?'../test/handover-voice.mjs':latency?'../test/latency-voice.mjs':menus?'../test/menus-ui.mjs':spatial?'../test/spatial-ui.mjs':reading?'../test/reading-voice.mjs':activity?'../test/activity-voice.mjs':moments?'../test/moments-voice.mjs':friend?'../test/friend-voice.mjs':autoTV?'../test/auto-tv.mjs':(approach||focus||objects)?'../test/focus-voice.mjs':language?'../test/language-voice.mjs':piano?'../test/piano-voice.mjs':identity?'../test/identity-voice.mjs':toy?'../test/toy-ui.mjs':instinct?'../test/instinct-voice.mjs':social?'../test/social-voice.mjs':parallel?'../test/research-voice.mjs':dog?'../test/sofa.mjs':'../test/runner.mjs'),clips:{0:samples[0],2:samples[1],7:samples[2],8:samples[3],9:samples[4]}}));
const [code]=await once(child,'exit');
process.exitCode=code??1;
