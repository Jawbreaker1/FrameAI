# När en avatar pratar och samtidigt ler

**Companion på Steam Frame · beslutsunderlag och lokala prov**

Hunden tittar på dig och säger ”Men mamma, får lilla Molly följa med?” med ett snett leende. Mitt i *mamma* möts läpparna helt. Leendet syns ändå i mungipan, kinden och ögonen. På *lilla* kan tungspetsen skymta. När du avbryter tystnar han och munnen slappnar av. Han ser dig fortfarande i ögonen, nu lite förnärmad.

Det är det första provet jag skulle bygga. Animera samma replik för hand en gång som kvalitetsreferens. Jämför sedan den automatiska animationen mot den. Det skiljer problem med modellens rörlighet från problem med ljudanalysen.

**Status.** [Robotprovet på Frame](./COMPANION.md) styr munnen från svarsljudets nivå och frekvensinnehåll. [Labradorprovet på Windows](./HUNDMODELLER.md) har separata kontroller för käke, tunga, läppar, ögon och sociala miner. Den tysta talsekvensen visar hur rörelser kan kombineras. Automatisk svensk läppsynk och samtal med labradoren på Frame återstår.

## Titta på de här först

| Material | Vad vi vill lära oss |
|---|---|
| [EMOTE · samma röst, åtta uttryck](https://radekd.com/research/emote/) | Jämför neutral, glad, arg och föraktfull i ”One voice. Eight emotions”. Pausa vid samma stavelse i varje version. Vad lever kvar av känslan när munnen måste slutas? Prova också med ljudet avstängt. Modellen har [villkor för icke-kommersiell forskning](https://emote.is.tue.mpg.de/license.html). Använd demonstrationen som referens. |
| [JALI · film från SIGGRAPH](https://www.youtube.com/watch?v=vniMsN53ZPI) och [artikeln, figur 2](https://dgp.toronto.edu/~elf/JALISIG16.pdf#page=3) | Jämför hur mycket käken arbetar med hur tydligt läpparna formar orden. En mumlande hund och samma hund som övertydligt säger ”min boll” kan använda olika mycket av varje rörelse. Metoden använder ljud och transkription. Vi kan använda principen även när samtalet saknar tidsatta ord. |
| [KTH · Jonas Beskow, figur 2–3 och tabell 1](https://www.speech.kth.se/~beskow/papers/es95rul.pdf#page=2) | Svenskt tal. Separata kontroller för tungspets, läpprundning, kontakt mellan läpparna och underläpp mot tänder. I arbetet grupperas 45 språkljud i 21 synliga talformer, så kallade visem. En användbar karta för svenska. Vår hund kan behöva färre former. |
| [KTH · Olov Engwalls animerade tungmodell](https://www.speech.kth.se/~olov/tract.html) och [mätningarna, figur 2](https://www.isca-archive.org/eurospeech_2003/engwall03_eurospeech.pdf#page=2) | Studera tungspets och tungkropp i profil när käken rör sig. Studien omfattar en svensk talare. Titta efter rörelsemönster och anpassa storleken till nospartiet. |
| [Speech Driven Tongue Animation · CVPR 2022, film och artikel](https://salmedina.github.io/tongue-anim) | Medina med flera mätte tunga, käke och läppar tillsammans. Bra referens för när tungan faktiskt syns. [Koden](https://github.com/salmedina/SpeechDrivenTongueAnimation) har MIT-licens. För rörelsedata gäller ett separat avtal med krav på hänvisning till artikeln. Granska det före användning. |

### Material att öppna i Blender

- [Dog från Blender Studio](https://studio.blender.org/characters/dog/v1/) är en riggad hund med brett leende. Studera hur ett långt nosparti fungerar från sidan. Kräver exakt Blender 3.6. Behåll vår egen silhuett, material och personlighet.
- [Snow v4](https://studio.blender.org/characters/snow/v4/) visar hur flera ansiktskontroller kombineras och hur särskilda korrigeringar kan rädda formen när de används samtidigt. För Blender 4.1 och senare. Båda riggarna är märkta CC BY. Vid återanvändning följ respektive angiven kreditering, länka licensen och ange bearbetningar.
- Blender Studios lektioner om [mungipor när käken öppnas](https://studio.blender.org/training/facial-rigging/mouth-open-corrective-shape-keys/) och [tungan](https://studio.blender.org/training/facial-rigging/tongue/) är särskilt relevanta. Delar av kursen kräver abonnemang. Inget köp behövs för att börja med riggarna.

## Så skulle jag bygga hundens mun

Använd ett gemensamt språk för rörelserna i Companion. Varje avatar översätter sedan en rörelse till sin egen form. En människa kan spetsa läpparna tydligt. På hunden kan samma ljud ge en liten rund öppning mellan två mjuka kanter i nospartiet. Den hårda nosen ligger kvar. Prova detta i profil innan vi lägger tid på ytdetaljer.

1. **Ge munnen djup.** En led långt bak i underkäken, en mörk munhåla, diskreta övre och undre tandkanter, en mjuk insida och ett par flexibla läppkanter. Övre tandraden följer huvudet, den undre följer käken. Tungan får en bas, en kropp och en rörlig spets. Begränsa rörelsen mot gom, tänder och läppar. En liten skugga inne i munnen ska göra djupet läsbart även från sidan.
2. **Låt talet bestämma kontakten.** Styr käköppning, tätning, underläpp mot överkäke, bredd, rundning, framskjutning och tungspets var för sig. Låt angränsande ljud påverka varandra, så att rundningen i ”sol” kan börja redan under S. Det kallas koartikulation. Använd tidsatta språkljud när en framtida lokal röst erbjuder dem. Vid strömmande ljud med osäker analys kan rörelserna bli mindre.
3. **Låt känslan ha en egen tidskurva.** Styr mungiporna var för sig samt kinder, ögonlock och öron. Prova ett snett leende som börjar före repliken, växer på ”Molly” och dröjer kvar efteråt. En sur version kan hålla ena mungipan nere och öronen lite bakåt. Behåll separat blickmål så att talanalysen aldrig vrider bort ögonen från personen.
4. **Rätta kombinationerna.** Skapa små korrigerande former i Blender för leende med sluten mun, leende med rundning och sur min med öppen käke. När ett M kräver tätning vinner kontakten i mitten. Mungiporna kan fortsätta lyfta. Kontrollera efter GLB-export att samma kombinationer fungerar i spelmotorn. Skriv ut reglerna i klienten om de bara finns som Blender-drivrutiner.

| Lyssna efter | Titta efter |
|---|---|
| ”Mamma, pappa, bebis” | Läpparna möts även i ett leende. Ett B eller P släpps tydligt. |
| ”Får vi fika?” | Underläppen närmar sig övre tandkanten. Det ska gå att se skillnaden mot M. |
| ”Sil, syl, sol” och ”bit, byt, bot” | Jämför öppning, rundning och framskjutning. [Stockholms universitet om den synliga skillnaden mellan svenska vokaler](https://resources.ling.su.se/hartmut/audiovis_V_perc.pdf). |
| ”Lilla Molly” | Tungspetsen lyfts bakom den övre tandraden vid L. Den får gärna skymmas av läpparna. |
| ”Jaha. Verkligen?” | Låt uttrycket skifta mitt i pausen. Munnen ska kunna vara stilla medan humöret ändras. |

Tal, flämtning, slick på nosen och gäspning behöver turas om att styra samma tunga. Låt ett andetag eller skratt ha sin egen rörelse. Hög ljudnivå räcker inte för att avgöra vad munnen ska göra.

### Från skall till tal

**Provscen ur [röstprofilen](./KRAV.md#beslut-om-avatar-personlighet-och-röst).** Han slumrar, vaknar med ett litet skall och muttrar ”Vafan, jag sov ju.” Prova att låta samma röst göra båda ljuden i ett andetag som referens. Jämför med ett lokalt hundljud anpassat till talröstens klang, styrka och placering i rummet. På nära håll ska skallet fortfarande kännas lagom starkt.

- **Skallet.** Låt bröstkorgen ge en liten stöt, käken öppnas kort och öronen fara upp. Prova en egen rörelse för skallet. Ett inspelat skall behöver ingen svensk stavning för att animeras.
- **Övergången.** På väg tillbaka från skallet söker underläppen redan tandkanten för V i ”vafan”. Huvudet och öronen får hinna ikapp. En återgång till neutral mun mellan ljuden skulle dela upp reaktionen i två delar.
- **Tajming och avbrott.** Styr ljud och rörelse från samma händelse. Spela bara ett skall och låt det kunna ersätta hela repliken. Om talet redan börjar får ett försenat skall utgå. Vid avbrott tas väntande ljud, ord och tillhörande munrörelser bort tillsammans. Behåll hans nyvakna blick.
- **Tyst variant.** Med hundljuden avstängda kan öronen fortfarande rycka till. Hoppa över skallrörelsen och låt läpparna gå direkt till första ordet. Prova även med bara ett gny som svar och utan efterföljande tal.

## Vad som fungerade på Windows

Alla prover använde Windows svenska syntetröst Bengt i minnet, 16 kHz mono. Ingen mikrofon, uppspelning, Codex-session eller betaltjänst. Ingen ljudfil sparades. Testerna mäter olika saker och kan inte användas som en gemensam poängtabell.

### HeadAudio

[HeadAudio](https://github.com/met4citizen/HeadAudio) är en liten MIT-licensierad ljudanalys som klassar synliga talformer. Jag körde dess riktiga ljudprocessor i Node med simulerad AudioWorklet-miljö, engelska standardmodellen, 128-sampelsblock och `silMode=0`. Varje ord började med nollställt tillstånd. Provet räknade om en viss klass förekom minst en gång någonstans under ordprovet, även vid fel tidpunkt.

| Förväntad rörelse | Ord med ljudet som gav utslag | Ord utan ljudet som ändå gav utslag |
|---|---:|---:|
| M, B, P → PP | 8 av 12 | 15 av 24 |
| F, V → FF | 0 av 12 | 0 av 24 |

Alla 36 ord gav någon händelse. Det här är ett grovt prov på en enda röst. Det visar varför jag skulle avstå från att låta dessa signaler ensamma styra läppkontakten på svenska. Det mäter varken exakt tidpunkt eller upplevd kvalitet.

### Callable LipSync

[Callable LipSync](https://pypi.org/project/callable-lipsync/) ger kontinuerliga vikter för ansiktets olika rörelser. [Jämför demonstrationerna sida vid sida](https://research.callable.com.ai/lipsync/avatar). Modellen är tränad på engelska. Den ger inga tänder eller tungrörelser. Paketet anger Apache 2.0 och innehåller en NOTICE-fil. Kontrollera även beroendena vid distribution.

Jag körde version 0.5.0 med ONNX Runtime Web 1.22.0, WebAssembly på en tråd, Node 22.22.3 och Ryzen 9 9950X3D. Sju separata klipp per inställning med samma röst, sex korta ord och meningen om Molly. Samma startvärde 42 för varje klipp. Varje läge fick värmas upp före mätning. 301 ljudblock à 40 ms per läge, inklusive tystnad. Tiderna omfattar analys och omvandling till ansiktsvikter, exklusive modellstart, sluttömning, uppspelning och rendering.

| Modell | Begärt ljud i förväg | Ljud in före första posen | Tid per block, median / 95:e percentil |
|---|---:|---:|---:|
| Tiny | 0 ms | 40 ms | 16,66 / 21,87 ms |
| Tiny | 80 ms | 120 ms | 14,74 / 19,09 ms |
| Tiny | 160 ms | 200 ms | 8,42 / 12,72 ms |
| Nano | 160 ms | 200 ms | 2,53 / 3,15 ms |

Med Tiny och 0 ms framförhållning var högsta värdet för `mouthPucker` 0,043 i ”sil”, 0,121 i ”syl” och 0,575 i ”sol”. Det ger tre olika rörelseutslag att granska visuellt. En topp i en kontroll visar varken korrekt läppkontakt eller exakt synk med en vokal.

**Tolka 40 ms försiktigt.** Den första posen kan vara en vilopose. Ingen av tiderna mäter ljud från högtalare mot bild i headsetet. Bibliotekets färdiga webbspelare fördröjer normalt ljudet med 320 ms enligt [projektets dokumentation](https://pypi.org/project/callable-lipsync/). Den spelaren användes inte i provet. Att minska framförhållningen kostade också märkbart mer beräkningstid för Tiny på datorn.

## Rekommenderat prov på Frame

- **Första kandidat.** Pröva Tiny med 0 ms framförhållning mot den handanimerade referensen. Behåll nuvarande ljudväg. Låt lokal kod sköta tunga, känslor och blick. Om det blir för tungt, jämför med en enklare svensk ljudmodell och handgjorda munformer. Nano kräver extra ljud i förväg. [NVIDIA Audio2Face-3D](https://github.com/NVIDIA/Audio2Face-3D) är intressant som jämförelse för käke och tunga på datorn. [SDK:t kräver NVIDIA-GPU med CUDA](https://github.com/NVIDIA/Audio2Face-3D-SDK).
- **Separera ljud och bild.** I prototypen kommer motpartens ljud via [ontrack](./web/session.mjs) till [receive](./web/app.mjs) och [Meter](./web/audio.mjs). Analysera bara en kopia av avatarens inkommande röst, lokalt på Frame. Lägg beräkningen på en egen arbetstråd. Använd aldrig mikrofonkanalen som källa för hans läppar. Ladda modellerna lokalt. Låt samma gränssnitt ta emot en framtida lokal röst.
- **Håll tiden.** Skicka bara rörelsevikter med uppspelningstid och replikens id till renderaren. Översätt ljudklockan till renderarens monotona klocka och interpolera mellan modellens 25 poser/s. Kasta försenade poser. Vid bortfall får munnen mjukt återgå till det aktuella känslouttrycket. Fördröj aldrig hela samtalet automatiskt för att dölja ett synkfel.
- **Avbryt.** Prova ett kort ”mm” och sedan ett tydligt avbrott mitt i ett ord. Vid tillfällig dämpning följer munnen den pågående repliken. Vid verkligt stopp, mutning eller byte av replik ska gamla poser rensas och munnen släppa talrörelsen. Nuvarande nivåmätare väntar drygt 420 ms efter tal för att markera tystnad. Den signalen är för grov för läppsynk.
- **Bedöm rörelsen.** Spela samma replik neutralt, leende och surt. Visa först i blandad ordning utan ljud. Kan användaren se humöret medan orden formas? Kontrollera sedan ljud och bild framifrån, i profil och snett uppifrån på golvet, samt i famnen. Kontrollera båda ögonens vyer efter glipor och tunga genom tänderna. Jämför i normal fart före granskning i slowmotion.
- **Mät mot ljudet.** Markera läppslut, öppningen vid P/B och sista rörelse efter avbrott i ett tidsmärkt referensklipp. Jämför med faktisk uppspelning och tiden då bilden visas. Rapportera skillnaden med tecken och spridning per händelse. [Schwartz och Savariaux](https://journals.plos.org/ploscompbiol/article?id=10.1371%2Fjournal.pcbi.1003743) visar varför en enda fast förskjutning inte beskriver naturligt tal. Mät också svarstid, missade bildrutor och batteribelastning med och utan ansiktsanimation. Välj modell först efter det provet.

## Upprepa Windows-provet

Kör [test/viseme-probe.mjs](./test/viseme-probe.mjs) från projektroten i PowerShell med Node 22 och svensk OneCore-röst. [Talskriptet](./test/speech.ps1) väljer första installerade sv-SE-rösten. Andra röster kan ge andra värden. Följande hämtar enbart offentliga paket och två filer från [den testade HeadAudio-versionen](https://github.com/met4citizen/HeadAudio/tree/9f7654914559cf3beaf731117d2efa91958ef640). Provskriptet kontrollerar deras SHA-256 före import. Inget läggs till i appens beroenden.

```powershell
$prov = New-Item -ItemType Directory -Path (Join-Path $env:TEMP ([guid]::NewGuid().ToString()))
$bas = 'https://raw.githubusercontent.com/met4citizen/HeadAudio/9f7654914559cf3beaf731117d2efa91958ef640/dist'
foreach ($fil in 'headworklet.min.mjs','model-en-mixed.bin') {
    Invoke-WebRequest -Uri "$bas/$fil" -OutFile (Join-Path $prov.FullName $fil)
}
node test/viseme-probe.mjs headaudio $prov.FullName
npm.cmd install --prefix $prov.FullName --ignore-scripts --no-audit --no-fund --save-exact callable-lipsync@0.5.0 onnxruntime-web@1.22.0
node test/viseme-probe.mjs callable $prov.FullName
$prov.FullName
```

Båda proven avslutas själva och kan stoppas med Ctrl+C. Efter provet kan just den utskrivna tillfälliga mappen tas bort. Inga processer behöver startas eller avinstalleras på headsetet.
