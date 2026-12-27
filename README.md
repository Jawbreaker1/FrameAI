# FrameAI för Steam Frame

**Svenska** · [English](./README.en.md) · [English PDF](./docs/FrameAI.en.pdf)

*Even virtual dogs are man’s best friend.*

**Bosse ser din värld.** Sätt på dig Steam Frame så sitter en virtuell labrador på ditt eget golv. När du delar vyn kan ni prata om gitarren vid bokhyllan, strumporna på golvet eller vad som just hände i serien på din TV.

[![Bosse och nallen i ett vardagsrum med en gitarr, strumpor och en TV.](./docs/grafik/vardagsrum.jpg)](./docs/FrameAI.pdf)

*AI-genererad konceptbild. Minerna nedan kommer från vår 3D-modell.*

**[Möt Bosse i den illustrerade guiden (PDF)](./docs/FrameAI.pdf)** · [Hämta Bosse](https://github.com/Jawbreaker1/FrameAI/releases/tag/v0.1.0) · [Kom igång](#kom-igång) · [Installera](#installation-från-windows)

## Därför finns Bosse

Många människor är ofrivilligt ensamma. Ibland är det de små sakerna man saknar mest, som att kunna vända sig till någon mitt i en film och fråga ”Såg du det där?”

Du ser Bosse på golvet bredvid soffan i ditt eget vardagsrum. När du delar din vy kan han se det du ser. Kanske har han en och annan syrlig kommentar om hur filmen slutar. Ni kan också bara sitta tysta tillsammans.

Bosse kan aldrig ersätta en annan människa. **Vi hoppas att han kan hålla dig sällskap när du som bäst behöver det.**

## Prata med Bosse

Fråga vad han tyckte om slutet på filmen. Ångra dig mitt i hans svar. Be honom kolla upp vem som spelade huvudrollen och fortsätt prata om något helt annat. Bosse kan återkomma när det blir en paus.

**Snabbt svar** använder OpenAI Realtime via Codex och WebRTC. Ljudet går åt båda hållen så att du kan avbryta direkt. Bosse kan börja svara medan GPT-6.3 Astra fortfarande funderar i bakgrunden.

Han kan vara varm, skeptisk och rätt käftig. Du väljer själv tonläget och hur ofta han tar initiativ. Stryk honom över ryggen med handkontrollen och känn hur vibrationerna följer rörelsen. Håll sedan hans nalle precis utom räckhåll. Titta på öronen.

![Bosse ser lugn, glad, skeptisk och arg ut.](./docs/grafik/miner.jpg)

## Det ni ser tillsammans

**”Var står gitarren?”** Bosse kan känna igen din gitarr, beskriva var den står och vända sig mot den. Fråga **”Vad ligger på golvet?”** utan att först namnge något. Du behöver varken märka upp sakerna eller bygga ett virtuellt rum.

**”Vart tog bollen vägen?”** Med synminnet på kan Bosse följa en kort videosekvens. Frame håller upp till sex sekunder i arbetsminnet. Bosse kan jämföra det han ser nu med upp till fyra tidigare bildrutor i tidsordning. Snabba rörelser kan hamna mellan rutorna.

![Illustration av en boll som rullar från skåpet mot krukväxten under fyra sekunder.](./docs/grafik/sekvens.png)

### Gå bort till gitarren

Säg ”Titta på gitarren” och sedan ”Gå fram till den”. Om Bosse ser var stället möter golvet kan han uppskatta vart han ska gå. Ge honom lite plats. Han kan fortfarande gå rakt genom en fåtölj. [Se skissen över hur han hittar fram.](./docs/grafik/gitarr.png)

## Det Bosse minns

- **Under kvällen** hjälper tidslinjen honom att knyta ihop det ni tittar på och pratar om. När eftertexterna rullar kan ni gå tillbaka till en detalj från första scenen.
- **Nästa gång ni ses** kan Bosse minnas ett internt skämt, vad ni gjorde sist och ungefär hur länge sedan det var. Slå på **Spara och använd minnen med Codex** under **Våra minnen** för att spara utvalda minnen på Frame mellan samtalen. Du kan läsa, rätta, pausa och radera dem.

## Kom igång

När **FrameAI Companion** är installerad körs den direkt på Steam Frame. Datorn kan vara avstängd. För samtal behöver du internet och en ChatGPT-inloggning med stöd för Codex röstfunktion.

1. Öppna **+ → Launch Program → FrameAI**. Välj en fri golvyta.
2. Välj **Visa hunden tyst** för att prova utan kamera och mikrofon. För samtal, välj **Codex · Snabbt svar**, språk och humor. **Extrem** är förvalt. **Familj** ger en mildare ton.
3. Kontrollera bilddelning och minne. Välj **Prata med hunden**. Prova ”Kom hit”, ”Hämta nallen” eller ”Vad ser du framför oss?”.
4. Välj **Stoppa** för att avsluta samtalet och släppa mikrofonen. Stäng fönstret för att avsluta appen.

**Innan du visar Bosse för andra** kan du stänga av bilddelning och felsökningslogg. Båda är på från början i samtalsläget. Utvalda bildrutor skickas till OpenAI. Valda minnen kan delas med Codex om du aktiverar minnet. Den separata loggen sparar det senaste samtalets text lokalt och kan få med bakgrundstal.

### Installation från Windows

**[Hämta Bosse för Windows](https://github.com/Jawbreaker1/FrameAI/releases/download/v0.1.0/FrameAI-Companion.mjs)** · [Version 0.1.0 och kontrollsumma](https://github.com/Jawbreaker1/FrameAI/releases/tag/v0.1.0) · [Förbered din Frame](./INSTALL.md#svenska)

Installationsfilen innehåller appen, labradoren och hundljuden. Du behöver Git for Windows på standardplatsen, Node.js 22.22 eller senare, en verifierad SSH-profil med aliaset `frame` och internet. Du kan installera utan GitHub-konto. Logga in med ditt eget ChatGPT-konto på Frame.

<details>
<summary><strong>Visa installationsstegen</strong></summary>

Öppna PowerShell i mappen med filen. Anpassa sökvägen till din SSH-profil. Kör ett steg i taget och avbryt vid fel.

~~~powershell
$env:FRAMEAI_SSH_CONFIG = "$HOME\.ssh\config"
$sha = (Get-FileHash .\FrameAI-Companion.mjs -Algorithm SHA256).Hash
if ($sha -ne "024728cb054b49a917ba9ed566917e6a5d99bc7803fcb363eeccc8bb267ad598") { throw "SHA-256 mismatch" }
node .\FrameAI-Companion.mjs --check
node .\FrameAI-Companion.mjs status
~~~

När du fått kontakt med ett nytt headset kör du följande.

~~~powershell
node .\FrameAI-Companion.mjs install
node .\FrameAI-Companion.mjs login
~~~

Öppna länken i terminalen och logga in. Låt terminalen vara öppen tills inloggningen är klar. Öppna sedan **+ → Launch Program → FrameAI** på headsetet.

Har du redan FrameAI på ditt headset? Stäng appen och kör `node .\FrameAI-Companion.mjs update`. Du behåller inloggning och minnen. [Felsökning och installation från en klon](./INSTALL.md#svenska)

</details>

**Avinstallation** · Stäng FrameAI och kör `node .\FrameAI-Companion.mjs remove --confirm` med samma profil. Det raderar även appens inloggning, minnen och loggar på headsetet. [Kontrollera borttagningen](./AVINSTALLERA.md)

## Mer om FrameAI

Companion är vår första prototyp. Vi planerar även **FrameAI Assistant**, en lätt spelassistent som ska kunna undersöka nätverk och bildfrekvens medan du spelar.

[Companion](./COMPANION.md) · [Syn](./VISION.md) · [Rumsförståelse](./RUM.md) · [Projektmål](./PROJECT.md) · [Labradormodell från Feral Motion](./HUNDMODELLER.md#användning-och-ägande)
