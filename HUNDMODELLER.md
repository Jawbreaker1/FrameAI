# Labradoren och ljudbanken

## Användning och ägande

3D models by [Feral Motion](https://feralmotion.itch.io/labrador). FrameAI använder en bearbetad variant med egna uttryck, animationer och styrning. [Skaparens svar om en optimerad modell i en app](https://itch.io/post/18169451) beskriver hur modellen får ingå i ett projekt. Originalfilerna ingår inte i källkoden. Sprid inte modellfiler separat. Se [ljudkällor och licenser](./COMPANION.md#credits).

## Installera eller bygga

**För att använda Bosse** räcker [den färdiga appen](./INSTALL.md). I en klon hämtar `npm.cmd run bosse:setup` samma verifierade installationsfil. Inga separata modeller eller ljud packas upp på datorn.

**För att bygga om appen från egna tillåtna original** behöver du de filversioner som koden kontrollerar. Använd en tom arbetskatalog utanför Git. Lägg `Labrador_AllAnimations.glb` från modellen i den katalogen. Byggverktyget förutsätter Node 22.22 eller senare.

~~~powershell
$work = Join-Path $HOME 'FrameAI-assets'
$tools = Join-Path $work 'tools'
$cache = Join-Path $HOME '.frameai-cache\bosse-k10-v1'
New-Item -ItemType Directory -Force $cache
npm.cmd install --prefix $tools --ignore-scripts --no-audit --no-fund --save-exact three@0.180.0 pngjs@7 jpeg-js@0.4.4
node companion/pack.mjs (Join-Path $work 'Labrador_AllAnimations.glb') (Join-Path $cache 'labrador10.gz') $tools
~~~

Lägg ljudkällornas HQ-versioner i arbetskatalogen som [voice640.mp3](https://cdn.freesound.org/previews/640/640743_3655844-hq.mp3) respektive [voice434.mp3](https://cdn.freesound.org/previews/434/434049_181941-hq.mp3). Kör `node companion/voices.mjs $work`. Ljudbyggaren använder Node och FFmpeg i WSL Ubuntu 24.04 på Windows. Kör sedan `npm.cmd run bosse:package`. Källornas versioner och kodningsverktygen påverkar kontrollsummorna. Byggaren avbryter om indata avviker från de förväntade.

Installationsfilen hamnar i `dist`. `--check` kontrollerar innehållet och `--credits` visar källorna. Originalfiler, modellcache, bearbetade ljud och byggresultat ska hållas utanför Git.
