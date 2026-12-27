# FrameAI Companion · Modellering och animation

**Aktuell rekommendation.** Utvärdera [Feral Motions labrador och den bearbetade versionen](./HUNDMODELLER.md) innan vi väljer slutlig modell. Hunden behöver kunna möta användarens blick med ögonen även när huvudet står stilla och kunna tala med en bibehållen min. Den [installerade prototypen](./COMPANION.md) är fortfarande roboten. Tidigare förslag om robotens design nedan är alternativa lösningar.

## Vad vi har provat

- **På testheadsetet.** SteamVR:s ARM64-laddare listar `XR_EXT_eye_gaze_interaction` version 2. Två frågor med `xrGetSystemProperties` gav `supportsEyeGazeInteraction = true`. Ingen session med blickspårning startades, inga blickpositioner lästes och inga behörigheter ändrades. Handstöd och golvreferens beskrivs i [RUM.md](./RUM.md).
- **På Windows.** Läst rörelsedata från en labrador, beräknat tassarnas rörelser i rummet och kört tio separata beteendeprov med påhittad indata. En fristående 3D-studie jämför gång, två lyft, tyst ögonkontakt, delad blick och en fis. Klippet driver enbart gången. Modell, poser, återstående rörelser och det valbara ljudeffektprovet är egna skisser. Inga privata bilder, mikrofondata eller separat debiterade anrop ingår.
- **Golvprovet på Frame.** Testpersonen såg den förenklade AR-hunden i rummet. Provet stoppades. Nu har roboten även animerad mun, tunga och pupiller. Två lokala ljudanalyser har provats på Windows med svenskt syntetiskt tal. Se [talanimation, filmer, Blender-riggar och mätningar](./TALANIMATION.md).
- **Återstår.** Prova en riggad modell i stereo med röst, samtidig ansiktsmimik, rörliga läppar och tunga. Bedöm blickprecision, samspelet med rösten och prestanda. Fortsätt sedan med beröring och skymning av fingrar enligt [milstolparna](./ROADMAP.md).

## Från form till rörlig hund

1. **Börja med silhuett och skala.** Jämför två enkla modeller i verklig storlek i headsetet. Börja runt 30 cm i mankhöjd som ett provmått. Bedöm om han ser ut att få plats i famnen, om handen ryms under magen och om ögonen går att läsa från soffan. Granska från golvnivå, uppifrån, tätt intill ansiktet och underifrån vid ett lyft. Välj proportioner efter provet.
2. **Bygg lederna innan ytan detaljarbetas.** Ge bäcken och bröstkorg möjlighet att vrida sig lite oberoende. Ge skuldrorna rörelseutrymme. Framben behöver skuldra, armbåge, handled och tass. Bakben behöver höft, knä, has och tass. Pröva ytterlägen vid hopkrupen vila, vändning, sprattel och häng i svansen. En ledad svans behöver begränsningar och en definierad greppunkt. Använd separata leder för nacke, huvud och öron. Styr blick och blinkning var för sig.
3. **Första materialförslaget.** Rundade, sidenmatta skal med mjuka kanter, mörkare flexibla leder, gummerade trampdynor, ett återhållet sken i ögonen och en liten varm färgaccent. Hårda paneler följer var sitt ben utan att tänjas. Vikta bara mjuka övergångar över flera ben. Se till att fogarna förblir täckta under lyften. Baka mindre detaljer i normal- och materialkartor. Lägg geometrin på silhuett, ansikte och tassar. Prova en mjuk kontaktskugga som tunnas ut när han lyfts. Kontrollera ögonens ljusstyrka mot både mörk TV och ljust rum.
4. **Exportera en liten provuppsättning.** Spara redigerbar modell och styrskelett separat från det förenklade skelettet som används i spelet. Applicera enhetlig skala. Baka rörelser från styrskelettet till animerade ben och namngivna Blender Actions. Kontrollera enheter, axlar, bindpose, rotförflyttning, uttryck och klippgränser efter export. [Blenders glTF-export](https://docs.blender.org/manual/en/latest/addons/scene_gltf2.html) och [Godots import av GLB](https://docs.godotengine.org/en/stable/tutorials/assets_pipeline/importing_3d_scenes/available_formats.html) beskriver flödet.
5. **Skilj individ och kropp.** Varje avatar behöver ett eget skelett, rörelsebibliotek och en profil för blickriktning, kontaktzoner och möjliga reaktioner. Återanvänd samma sociala händelse, exempelvis att bli överraskad. Anpassa hur kroppen visar den. En annan fyrfoting kan få omarbetade steg. En helt annan kroppsform behöver nya rörelser. Bevara individens identitet, röstval och godkända minnen.

## Vad som gör rörelsen trovärdig

**Tyngd och tassar.** Överför rörelsens rytm, viktförskjutning och kontaktordning från ett referensklipp. Anpassa sträckan per steg efter robotens ben. Styr världsförflyttningen på ett enda ställe. Lås en belastad tass mot dess kontaktpunkt tills den ska lyftas, blanda in och ut låsningen och korrigera kroppen om tassen hamnar utom räckhåll. Låt hasen behålla sitt böjmönster. Längden på ett hårt skal får inte ändras. Se [Kovar m.fl. om glidande fötter](https://research.cs.wisc.edu/graphics/Gallery/kovar.vol/Cleanup/). Deras tillåtna bensträckning passar sämre för hårda robotdelar.

**Personlighet.** Animera igenkännbara förberedelser, exempelvis vikten över tre tassar innan han petar på en strumpa. Låt ögonen upptäcka något innan huvudet följer efter. Ett öra kan vinklas mot användaren medan hunden tittar på TV. Låt små rörelser klinga av med olika fördröjning. Lägg in verklig stillhet. Prova samma situation med och utan tal. När användaren avbryter ska hunden kunna växla till lyssnande direkt.

### Öron och huvud

- Ge varje öra ett eget fäste och en mjukare spets. Håll längden på de enskilda delarna konstant när örat reser sig. Spetsen kan följa efter med en liten fördröjning. Visa intresse genom att resa det ena örat och låta det andra följa efter. Variera hur länge de stannar uppe.
- Låt hunden fundera genom att vrida huvudet runt nosens längdaxel medan blicken ligger kvar på användaren. Prova ungefär 20–30 graders lutning, en paus och en mindre motrörelse åt andra hållet. Undvik att hela kroppen välter med huvudet. Vinklar och tid är provvärden.
- Låt klappning gå före öronens lyssningsrörelse. Flytta hjässa och öron med huvudet. Använd separata kontaktzoner för vänster och höger öra och låt zonerna följa örats böjning. Prova att stryka över hjässan till ena örat och vidare ut i luften. Kontrollera att hunden följer rätt sida, slappnar av och avslutar reaktionen utan att rycka.
- I den interaktiva skissen för Windows styr mus eller pekskärm klappningen. Varje synlig bildpunkt på huvudet märks med vilken del som ligger närmast betraktaren. Ett automatiserat webbläsarprov träffade huvudet och respektive öra i tre poser, inklusive båda lutningarna. Det räcker för skärmen. I headsetet behöver vi mäta avståndet till den rörliga ytan i tre dimensioner så att en hand framför örat inte räknas som kontakt.

**Metoder att jämföra.** Inspelad gång ger en mätbar utgångspunkt. Handgjorda poser ger kontroll över komisk tajming och ovanliga lyft. Procedurmässig anpassning behövs för varierande handhöjd, underlag och blickmål. [Zhang m.fl. visar inlärd styrning av fyrfotingar](https://www.research.ed.ac.uk/en/publications/mode-adaptive-neural-networks-for-quadruped-motion-control/). Undersök den vägen om övergångarna vid vändning och tempobyte fortfarande är svaga. Träning och körning på Frame är då egna projekt. Första provet behöver ingen sådan modell.

### Mätning av en verklig hund

[Lei Han m.fl., Lifelike Agility and Play in Quadrupedal Robots using Reinforcement Learning and Generative Pre-trained Models, data v1](https://doi.org/10.6084/m9.figshare.24968946.v1) innehåller 33 BVH-filer när metadata från macOS räknas bort. Figshares datapost anger [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). [Författarnas artikel](https://www.nature.com/articles/s42256-024-00861-3) identifierar labradoren och skiljer mellan ursprunglig rörelse och robotens anpassade data. Behåll källangivelse, licenslänk och en beskrivning av ändringar vid användning. Andra klipp, källkod och modeller behöver egna licenskontroller.

| Mätning i dog_quad_walk_001.bvh | Resultat |
|---|---|
| Omfattning | 61 leder med kanaler, 13 197 bildrutor vid cirka 120 Hz, 109,975 sekunder |
| Urval | 91 stegcykler mellan två på varandra följande beräknade markkontakter med vänster framtass |
| Tid per cykel | Median 0,758 s. Mittenhälften 0,700–0,800 s |
| Median för varje tass inom cykeln | Vänster fram 0 %, höger bak 32,6 %, höger fram 51,1 %, vänster bak 79,6 % |
| Vertikal rörelse i bäckenet | Median för skillnaden mellan högsta och lägsta position delad med cykelns horisontella längd var 3,8 % |

[Analysen](./test/labrador.mjs) räknar fram ledpositioner från lokala rörelser i BVH-filen. Den uppskattar stöd när tassens horisontella hastighet är högst 30 filenheter/s och höjden är högst fyra enheter över tassens tionde percentil. Avbrott på högst tre bildrutor slås ihop. Minst 18 bildrutor krävs per kontakt. Välj relativt raka cykler på 0,6–1,3 s med en kontaktstart per tass och genomsnittlig förflyttning 70–145 filenheter/s. Detta är en uppskattning från ett klipp, utan tryckmätning. En liten robot kan behöva helt annan stegfrekvens.

I rörelsestudien används bildruta 1501–1582, räknat från noll, ett enskilt stegvarv på 0,675 s. Ett urval av leder riktades efter gånglinjen och samplades om till 40 Hz. Framåtrörelsen togs bort för visning på stället. Skarven utjämnades och proportionerna ändrades. Den förenklade visningen kan visa glidning och föränderlig lemlängd. Använd den för att jämföra uttryck och tajming. Testa stel geometri och tasslåsning med produktionsriggen.

## Beröring och lyft

| Händelse | Reaktion som ska provas |
|---|---|
| Hand nära magen | Ingen automatisk fasthäftning. Prova först ett medvetet grepp med kontrollen och sedan stöd underifrån med öppen hand, om spårningen räcker. |
| Lyft under magen | Flytta tyngden mot stödet, låt tassarna lämna marken i turordning och slappna av. Låt huvudet söka användarens ansikte. Prova försiktig övergång till stöd med två händer. |
| Lyft i robotsvansen | Håll kvar greppunkten. Stäng av den fria svansviftningen vid greppet. Låt kroppen pendla under handen med begränsade ledvinklar. Först en överraskad min, sedan sprattel, sedan en blick. En möjlig replik är ”Jaha. Och vem av oss behöver gå en lydnadskurs?” |
| Släpp | Sök en verifierad yta, sträck fram tassarna före kontakt, fjädra i lederna och hitta balansen. Vid spårningsbortfall stoppar vi styrningen och återgår kontrollerat när det finns stöd. En övergång från spårningsfel får aldrig bli ett kast. |

[Valve beskriver kontrollernas grepp, beröring och 6-DOF](https://partner.steamgames.com/doc/steamhardware/steamframe/input). [Godot XR Tools](https://github.com/GodotVR/godot-xr-tools) har MIT-licensierad kod och [greppunkter](https://godotvr.github.io/godot-xr-tools/docs/grab_point/) som kan ge oss placering och handposer. Vi behöver själva styra tyngdpunkt, svans, balans och återgång. [OpenXR skiljer på datakällor för händer](https://registry.khronos.org/OpenXR/specs/1.1/man/html/XrHandTrackingDataSourceEXT.html). Kontrollera källan särskilt när händerna skymmer varandra. Virtuell beröring ger inget verkligt motstånd.

## Delad uppmärksamhet

[Valve bekräftar stöd i Godot på Frame](https://partner.steamgames.com/doc/steamhardware/steamframe/engines/godot). Följ [Godots inställningar för Eye Gaze Interaction](https://docs.godotengine.org/en/4.6/tutorials/xr/openxr_settings.html). Lägg till en pose för `/user/eyes_ext/input/gaze_ext/pose` och använd samma koordinatsystem och tid för blick och mål. Kontrollera behörighet, aktiv inmatning, giltighet, spårning och färskhet. OpenXR ger en gemensam riktning. Avstånd, vad användaren tänker på och objektets namn kräver annan information.

1. Behandla blicken lokalt när funktionen är på. Om spårning saknas eller avbryts, kasta pågående tidsmätning. Prova huvudriktning och handpekning som alternativ. Skicka inga råa ögondata till agenten. En sidoblick startar ingen kamera eller webbfråga.
2. Vid blick på hundens synliga ansikte kan han möta blicken efter cirka 0,9 s, luta huvudet efter 1,8 s och ibland fråga ”What??” vid 2,8 s. Avbryt om användaren börjar tala eller ser bort. Prova spärr mot upprepning. Tidsgränserna är förslag. Ett ansikte framför en TV kan ligga på samma stråle som TV:n. Testa falska träffar.
3. Vid en riktning åt höger kan han först flytta ögonen efter 220 ms och sedan huvudet efter 500 ms. Filtrera korta blickar och lämna utrymme för eget intresse. En trovärdig träff på ett föremål ger en punkt i rummet. Beräkna hundens blick från hans ögon mot punkten. Saknas avstånd kan han visa allmänt intresse åt samma håll.
4. Testa i headsetet med stilla huvud och tre mål, sedan med rörligt huvud och stilla ögonmål. Mät giltiga prover, förväxling mellan mål, falska blickmöten och tid till första synliga reaktion separat. Stäng av ögonspårningen och upprepa. Testet av systemstödet svarar inte på dessa frågor.

## Motor och prestanda

- **Första försök.** [Valve dokumenterar OpenXR och Linux ARM64 i Godot](https://partner.steamgames.com/doc/steamhardware/steamframe/engines/godot). Välj en stabil version med minst 4.6-funktionerna och Frame-profilen. Prova Mobile med Vulkan först och jämför med Compatibility om drivrutin och XR-miljö stöder det. [Godots allmänna XR-råd](https://docs.godotengine.org/en/4.6/tutorials/xr/setting_up_xr.html) skiljer på datorer och fristående headset. Frame behöver mätas för sig. [Valve rekommenderar Android för Unity](https://partner.steamgames.com/doc/steamhardware/steamframe/engines/unity). Det är ett alternativ om Godot får problem med passthrough eller prestanda.
- **Rörelse.** Blanda vila, gång, stopp och lyft i [AnimationTree](https://docs.godotengine.org/en/4.6/tutorials/animation/animation_tree.html). Lägg på blick och uttryck med separata spår. [SkeletonModifier3D](https://docs.godotengine.org/en/4.6/classes/class_skeletonmodifier3d.html) arbetar efter animationen. Prova [TwoBoneIK3D](https://docs.godotengine.org/en/4.6/classes/class_twoboneik3d.html) för två länkar med bestämd böjriktning, ge hasen egen styrning och använd [fjädring](https://docs.godotengine.org/en/4.6/classes/class_springbonesimulator3d.html) sparsamt för öron och fri svans. Undvik att två system samtidigt styr samma led.
- **Mät på Frame med datorn avstängd.** Jämför tom AR-scen, stående hund, gång med tasskontakt, lyft nära ansiktet och samma sekvens under ett röstsamtal. Mät CPU- och GPU-bildtider, p95, tappade bildrutor, värme och ljudavbrott vid aktuell bildfrekvens. Vid 90 Hz är intervallet 11,1 ms för helheten. Mät hur långt en belastad tass glider, avståndet mellan hand och greppunkt samt om hunden hoppar till när spårning återkommer. Spela även upp utan ljud och låt testaren beskriva känslan i varje grepp innan repliken avslöjas.

## Upprepa proven

Kör från projektroten på Windows. Det andra kommandot använder befintlig SSH-anslutning och frågar bara efter systemstöd. Det skapar ingen XR-session. Proven avslutas själva och kräver ingen tjänst i bakgrunden.

~~~powershell
node --test test/companion-behaviour.test.mjs test/companion-gaze.test.mjs
node test/room.mjs --gaze-support
~~~

För en ny gånganalys, hämta [originalarkivet, cirka 74 MB](https://ndownloader.figshare.com/files/43971117) som raw_bvh_data.zip till Hämtade filer. Kör sedan följande kommando. Verktyget `tar` i Windows läser en fil ur arkivet till minnet. Inga data packas upp i projektet. Flaggan `--cycle` lägger till de bearbetade ledpositionerna för provcykeln i utskriften.

~~~powershell
node test/labrador.mjs "$HOME\Downloads\raw_bvh_data.zip"
~~~

[Grepp och initiativ](./test/companion-behaviour.mjs) samt [blick](./test/companion-gaze.mjs) är fristående beteendeprov. De använder förenklade kontaktzoner, en sfär kring ansiktet och syntetiska tidsstämplar. De är inte kopplade till den installerade klienten. Ingen ny avinstallation behövs på Frame.
