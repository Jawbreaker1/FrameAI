# FrameAI Companion

[Installera](./INSTALL.md#svenska) · [English](./README.en.md) · [Avinstallera](./AVINSTALLERA.md)

Bosse är en virtuell labrador för Steam Frame. Du kan börja med att klappa honom med kontrollerna, kalla på honom eller låta honom följa med i ett samtal om något ni ser i rummet. Prova på en öppen golvyta.

## Så är appen byggd

- **Kropp och ljud.** OpenXR, C++ och OpenGL ritar hunden och nallen på headsetet. Huvud, ögon, öron, käke och svans bidrar till uttrycken. Pröva kontrollerna för pålitlig beröring. Handspårning utan kontroller och ögonspårning beror på vad runtime och hårdvaran faktiskt lämnar ut.
- **Samtal.** Codex app-server och WebRTC sköter realtidsrösten. Appen använder din egen ChatGPT-inloggning. Separata uppgifter kan följa samtalet, identifiera detaljer eller hämta webbinformation. Kontot måste stödja de valda funktionerna. Appen begär ingen separat API-nyckel.
- **Världen.** [Syn](./VISION.md) används för att beskriva och lokalisera det ni ser. [Rumsuppfattning](./RUM.md) är ungefärlig. Bosse kan ha fel om både vad något är och var det finns.

## Dina uppgifter

Börja med tyst läge. När du väljer ett röstsamtal skickas tal till OpenAI. Valda bildrutor skickas om syn är på. Bilddelning och lokal felsökningslogg är förvalda. Loggen kan innehålla tal från andra i närheten. Stäng av funktionerna i appen om du vill och radera loggen efter behov. Sparade minnen är ett separat val. När du aktiverar dem kan utvalda uppgifter följa med till Codex i senare samtal. Inga personliga minnen följer med installationspaketet.

## Utveckling

Kör `npm.cmd ci --ignore-scripts` och `npm.cmd test` med Node 22.22 eller senare. Enhetstesterna använder simulerade indata. Separata headsetprov kräver en egen profil och kan aktivera maskinvara. [Hur modellen och ljuden förbereds](./HUNDMODELLER.md) · [Rörelsestudie](./AVATAR.md) · [Tal och uttryck](./TALANIMATION.md)

## Credits

3D models by [Feral Motion](https://feralmotion.itch.io/labrador), adapted for FrameAI. [Dog Sounds by iainmccurdy](https://freesound.org/people/iainmccurdy/sounds/640743/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) and [dog growls.wav by klangfabrik](https://freesound.org/people/klangfabrik/sounds/434049/) under [CC0](https://creativecommons.org/publicdomain/zero/1.0/). Audio edited, levelled, filtered and encoded for FrameAI. Run `node FrameAI-Companion.mjs --credits` for the same sources.
