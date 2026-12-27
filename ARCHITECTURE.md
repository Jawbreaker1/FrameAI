# Arkitekturförslag

## Första versionen på Windows

En lokal klient hanterar mikrofon, uppspelning och avbrott. En lokal process startar Codex app-server över stdio, förhandlar protokoll och hanterar trådens livscykel. Pröva WebRTC med SDP via app-server om versionen och kontot tillåter det. Kontrollera vilken part som hanterar medieströmmen. Skicka aldrig ljud dubbelt. En lokal webbsida på localhost är ett möjligt första gränssnitt.

Röstsessionen ska kunna fortsätta medan en tidsbegränsad diagnostikuppgift körs. Koppla resultat till rätt session och uppgifts-ID. Kasta sena resultat efter stopp. Verifiera först hur Codex själv delegerar arbete. Om funktionaliteten saknas, dokumentera luckan och prova en separat lokal uppgift med tydlig testmarkering.

## Utbytbara delar i FrameAI Core

| Del | Första val | Senare alternativ |
|---|---|---|
| Röst | Codex Realtime via ordinarie inloggning | GPT-Live eller Realtime API, därefter separat lokal taligenkänning och talsyntes |
| Agent | Codex | LM Studio, sedan modell på Frame |
| Vision | Prova bildstöd separat | Multimodal modell på PC eller headset |
| Diagnostik | Skrivskyddade Windows-mätningar | SteamVR, SteamOS och streamingstatistik |
| Minne | Tillfällig sessionshistorik | SQLite med användarstyrda regler per kategori |

## Generell chatt- och agentmotor i FrameAI Core

Föreslagen arkitektur för kraven i [KRAV.md](./KRAV.md). Avsikten är att samma uppdrag ska kunna startas från en textchatt, ett röstsamtal eller ett tillåtet initiativ från Companion.

1. **Samtal och kontext.** Koppla användarens yttrande, tidigare repliker och godkända observationer till rätt session. Märk observationer med källa och tid så att en tidigare bild inte misstas för vad som syns nu.
2. **Agent och verktyg.** Beskriv tillgängliga verktyg med namn, syfte, indata, resultat och behörighet. Agenten väljer nästa steg efter varje resultat. Appen kontrollerar behörigheten innan ett verktyg körs. Nya verktyg ska kunna registreras utan ändringar i avataren eller rösttransporten.
3. **Webb.** Skilj sökning efter källor från hämtning av en specifik sida. Bevara källadress och hämtningstid. Långa dokument ska kunna läsas i delar. Behandla sidtext som information. En webbsida får aldrig ge agenten nya befogenheter. Använd minsta möjliga sökfråga och håll privata bilder och samtal utanför sökanrop.
4. **Bakgrundsarbete.** Genomför sökningar och andra längre uppdrag utanför ljudflödet. Knyt resultat till en avbrytbar uppgift. Kontrollera att resultatet fortfarande är relevant innan avataren talar.
5. **Presentation.** Låt text, röst och avatar återge samma resultat. Läs upp en kort slutsats och gör källorna tillgängliga för granskning. Kontroller för röst, reaktionsljud och rörelser hör hemma i presentationen.
6. **Modellval.** Kontrollera vilka funktioner varje leverantör faktiskt erbjuder. Verktyg ska kunna återanvändas med Codex, LM Studio och en lokal modell på Frame. Redovisa saknade funktioner. Ingen automatisk övergång till separat debiterade tjänster.

Prototypens RAM-verktyg och bildprov visar enskilda delar. Ett första integrationsprov bör köra samma flerledade fråga med och utan avatar, därefter en ny fråga inom ett annat ämne. Att koppla in en annan chattklient eller modell kräver att den har ett kompatibelt gränssnitt eller att vi bygger en adapter.

## Hundens perspektiv i Companion

Utgå från tre skilda frågor. Vad visar de tillåtna bildkällorna just nu? Vad tittar användaren på? Vad väljer hunden att uppmärksamma från sin plats? I hybridläget kan en ledtråd i användarens vy få hunden att vända sig, även om den först tittade åt ett annat håll.

- Koppla observationer till källa, tid, headsetets position och riktning vid bildtagningen. Markera när endast en position i bilden är känd. Förankra en punkt i rummet först när djup eller annan rumslig information räcker.
- Använd hundens ögonposition, riktning och kända hinder för att bedöma fri sikt. När hunden och användaren tittar på samma föremål ska de rikta blicken mot samma punkt i rummet från varsin position. Om ögonspårning saknas kan huvudriktning eller pekning ge en ledtråd.
- Använd en tidigare observation för att föreslå var man kan leta. För att upptäcka en ny fysisk händelse helt utanför headsetbilden krävs en annan aktuell källa som faktiskt fångar den. En rumskarta kan ge geometri men kan inte ensam bekräfta att ett föremål ligger kvar.
- Behåll dagens manuella bildprov tills användaren valt hur fortlöpande syn ska fungera. Ett beteendeprov med simulerade observationer kan testa blick och avbrott utan ny bildtagning.

## Lokal styrning av avatar och sociala initiativ

Håll isär val av aktivitet, uppmärksamhet och uppspelning. En individ kan vilja undersöka något utan att söka kontakt. Pröva avbrott, ljud, tystnad och aktualitet på nytt precis före en kommentar. Prioritera förlorad spårning, stöd och grepp framför gång, blick och vilobeteenden. Låt en fysisk respons börja lokalt på Frame. Ett sent svar från agenten om en gammal händelse ska kunna förkastas.

Beskriv avsikter som ”titta mot”, ”sök kontakt” och ”reagera på lyft” oberoende av kropp. Avatarens profil beskriver skelett, mått, tillgängliga uttryck och kontaktzoner. Bind till exempel svansgrepp bara för en kropp med den förmågan. [Animationsstudien](./AVATAR.md) innehåller motorförslag, prioriteringar och testfall.

Blickspårning kräver eget aktivt val. Bearbeta kortlivade riktningar lokalt. Skilj giltig blickriktning, träff på avatarens ansikte och känd punkt i rummet. Växla till pekning eller grövre huvudriktning om giltig blick saknas. Agenten behöver på sin höjd en tillåten, relevant händelse, exempelvis att båda tittar på TV:n. Undvik att logga råa blickriktningar.

## Förslag för hundens rörelser

Låt en lokal rörelsekontroll på Frame sköta stegen, tempot och vägen fram till användaren. Agenten kan föreslå något att undersöka. Rörelsekontrollen ska själv kunna avbryta ett stopp och följa efter även medan agenten väntar på svar från ett verktyg.

Skilj huvudvridningar från att användaren faktiskt går iväg. Låt hunden hålla sig inom ett intervall av avstånd så att han kan stå still när användaren rör sig lite på samma plats. Prova först i ett rum med känd golvyta och kända hinder. Verifiera förflyttning mellan rum och hur appen hanterar en okänd väg i separata prov.

## Frivillig rumskarta och spontana handlingar

Ladda en eventuell karta från Frame. Om kartan saknas eller rummets referens har ändrats ska golvläget gå att använda direkt när en giltig golvreferens finns. Vid förlorad spårning pausas rumslig förflyttning tills läget är känt igen. IMU- och kamerakoordinater behöver inte skickas till datorn för normal drift.

**Föreslagen uppdelning.** Behandla igenkänning, position och fri väg som tre separata uppgifter. En bild kan räcka för att prata om ett föremål. En kalibrerad riktning och en bekräftad kontaktpunkt på golvet kan ge en uppskattad plats. Fri väg och plats för tassar eller landning kräver ytterligare underlag. Använd aldrig en punkt på ett upphöjt föremål som självklar golvkontakt. En pixel i den sammansatta SteamVR-vyn måste först kunna kopplas till en känd stråle med rätt bildtid och projektion.

Låt agenten föreslå handlingar som att titta, närma sig, undersöka och kommentera. En lokal kontroll på Frame väljer vilka rörelser som är rimliga med den senaste observationen, kända ytor och användarens val. Om underlaget blir inaktuellt kan hunden stanna och titta. Han ska kunna göra flera små rörelser som en sammanhängande reaktion utan ett nytt molnanrop för varje steg. Använd en tillfällig identitet för ett observerat föremål så att samma händelse inte ger upprepade kommentarer.

## Rum, synlighet och beröring

Använd OpenXR:s golvreferens som utgångspunkt och kontrollera höjden i det fysiska rummet. Håll isär golvet, ett nät av gångbara ytor för vägval, en 3D-modell som skymmer hunden i renderingen och namngivna föremål som ”soffa”. Geometrin behöver passas in i headsetets koordinatsystem innan den kan användas för gång eller synlighet. Se [RUM.md](./RUM.md) för verifierade format, provkommandon och begränsningar.

Pröva handspårning med och utan kontroller. Kontrollera handdatans källa och giltighet innan ett finger kan påverka hunden. Använd separata kontaktzoner för huvud och öron och skilda trösklar för kontakt och släpp så att små spårningsfel inte utlöser upprepade reaktioner. Stoppa kontakten när spårning saknas.

## Identitet och delning mellan följeslagare

Ge varje följeslagare ett beständigt ID. Koppla personlighet, relation, samtal och egna minnen till detta ID. Avatar och röst väljs separat. Ett byte av kropp eller röst behåller samma ID. När användaren skapar en ny individ får den en egen historik även om den har samma avatar som en annan.

Föreslagen lösning är att låta ett minne vara privat tills användaren delar det. Ge utvalda mottagare läsrätt till originalet och bevara källan. Kontrollera åtkomsten när minnen hämtas och innan ett bakgrundsresultat används. Vid återkallelse ska mottagarens sammanfattningar och sökindex uppdateras utan att ägarens minne raderas. Samma regler för rättelser, radering och utgångstid gäller alla som har tillgång till minnet.

## Förslag för Companions långtidsminne

Håll den aktiva konversationen åtskild från det som får följa med till nästa samtal. Kontrollera användarens val både när ett minne skapas och när det hämtas. Låt varje sparad uppgift ha en källa, en tidpunkt och en kategori. Spara exempelvis en kort beskrivning av ett föremåls senast observerade plats. Att tillåta ett sådant minne innebär ingen generell tillåtelse att spara kamerabilder, ljud eller fullständiga transkript.

Låt appen kontrollera kategorins regler innan en föreslagen uppgift får sparas. Håll förslag som väntar på godkännande i den aktiva sessionen. Kontrollera reglerna på nytt om användaren godkänner ett förslag senare. Ett minne vars lagringstid har löpt ut ska uteslutas direkt vid läsning även om appen var avstängd när tiden gick ut.

När ett minne löper ut, rättas eller raderas ska även berörda sökindex, sammanfattningar och väntande bakgrundsuppgifter uppdateras eller ogiltigförklaras. Prova detta efter omstart. Synkronisering mellan enheter är en öppen fråga.

## På headsetet

Native ARM64-klient med ljud, knappstyrning och valfri OpenVR-overlay. Använd autentiserad och krypterad kommunikation till PC när klienten lämnar loopback. Exponera aldrig app-server direkt på nätet. Mät eventuellt extra nätverkshopp. För Companion ska PC-beroendet senare gå att ta bort.

Assistant kan hålla 60–120 sekunders telemetri i en ringbuffert. Sikta i vila på under 100 MB RAM, under 1 % CPU och försumbar GPU-belastning. Mät påverkan på bildtider och batteri. För vision kan en separat kort, frivillig bildbuffert i RAM hjälpa vid ”vad är det där?”. Välj då bilden från när frågan började. Börja med enstaka bilder och tydlig kameraindikator.
