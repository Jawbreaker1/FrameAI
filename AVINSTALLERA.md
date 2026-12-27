# Avinstallera FrameAI

Stäng hela FrameAI-fönstret på headsetet. Välj samma verifierade SSH-profil som vid installationen. Öppna PowerShell i mappen med appfilen.

**Detta raderar även appens lokala inloggning, profil, minnen och senaste samtalslogg på headsetet.**

~~~powershell
$env:FRAMEAI_SSH_CONFIG = "$HOME\.ssh\config"
node .\FrameAI-Companion.mjs remove --confirm
node .\FrameAI-Companion.mjs status
~~~

Kontrollera att status visar **ej installerat**, att genvägen saknas och att antalet tillfälliga FrameAI-kataloger är noll. Vid SSH-fel är borttagningen obekräftad. Vid låst installation stänger du FrameAI och försöker igen. I en källkodsklon kan du även använda [Avinstallera-FrameAI.cmd](./Avinstallera-FrameAI.cmd).

Borttagningen gäller den märkta installationen i `~/.frameai`, dess Codex- och Node-program, hunden, menyposten och märkta tillfälliga installationer. Din Windows-inloggning, separata appar och SSH-inställningar finns kvar. Du kan sedan ta bort installationsfilen från datorn. Om du aktiverade SSH enbart för detta projekt kan du ta bort just den publika nyckel du lade till på Frame och återställa utvecklarläget.

[English removal steps](./INSTALL.md#english) · [Kom igång igen](./README.md)
