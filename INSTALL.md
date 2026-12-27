# FrameAI Companion · Windows → Steam Frame

[English](#english) · [Svenska](#svenska) · [v0.1.0](https://github.com/Jawbreaker1/FrameAI/releases/tag/v0.1.0)

## English

**Start here for a new Frame.** This is a developer preview. Installation uses the SSH client at `C:/Program Files/Git/usr/bin/ssh.exe` and Node.js 22.22 or later. Set aside time for the first download and native build. The headset needs internet, SteamVR, the SteamOS development tools including Python 3, g++, Qt WebEngine, FFmpeg and the SteamVR headers. A ChatGPT account with Codex realtime access is required. Account and model availability vary.

1. Install [Git for Windows](https://git-scm.com/download/win) in its default folder and [Node.js](https://nodejs.org/en/download). Open PowerShell. Keep the headset awake on the same trusted network.
2. Follow [Valve's Steam Frame guide](https://partner.steamgames.com/doc/steamhardware/steamframe/setup). Enable Developer Mode and set your own user password on the headset. Use the IP address shown in its network settings.
3. If you have a working SSH key, reuse your verified profile. Otherwise follow [SSH setup](#ssh). The installer requires a known host key and noninteractive SSH access. The headset password stays out of the config.
4. [Download the installer](https://github.com/Jawbreaker1/FrameAI/releases/download/v0.1.0/FrameAI-Companion.mjs). Follow [Windows setup](./README.en.md#windows-setup) to verify it, check status, install and sign in. The browser runs on Windows. The login is stored under the FrameAI installation on your headset. The browser callback uses local port 1455.
5. Start with **Show dog silently**. Before a call, review view sharing, the local debug log and memory. View sharing and logging start enabled. Bystanders, displays and background speech may be included. Get permission first. Select **Family** for gentler language.

**From a clone**, run `npm.cmd run bosse:setup` in the project root. This downloads and verifies the same single-file installer in `dist`. It never runs it automatically. Run the steps in the README from that folder. The source archive alone does not include third-party originals.

**Troubleshooting** · If `status` fails, check the address, key, SSH agent and alias. Verify any changed fingerprint directly on Frame. If setup stopped after the app was installed, close FrameAI, run `status` and use `update` to retry the remaining steps. If login fails, check port 1455 and that your account supports Codex. If the launcher is missing, check `status` for the menu entry. To uninstall, close FrameAI, run `node .\FrameAI-Companion.mjs remove --confirm` then `node .\FrameAI-Companion.mjs status`. This also deletes local memories, logs and the app login. SSH access and Developer Mode are managed separately.

## Svenska

**Börja här för ett nytt headset.** Det här är en utvecklarversion. Första installationen hämtar program och kompilerar hunden på Frame. Headsetet behöver internet, SteamVR och utvecklingsverktygen i SteamOS, bland annat Python 3, g++, Qt WebEngine, FFmpeg och SteamVR:s headerfiler. Röst kräver att ditt ChatGPT-konto har tillgång till Codex med realtidsröst. Tillgången till funktioner och modeller kan variera.

1. Installera [Git for Windows](https://git-scm.com/download/win) på standardplatsen och [Node.js](https://nodejs.org/en/download) 22.22 eller senare. Öppna PowerShell. Håll headsetet vaket på samma betrodda nätverk.
2. Följ [Valves guide för Steam Frame](https://partner.steamgames.com/doc/steamhardware/steamframe/setup). Slå på Developer Mode och sätt eget användarlösenord på headsetet. Hämta nätverksadressen i wifi-inställningarna.
3. Använd en befintlig verifierad SSH-profil eller följ [SSH-guiden](#ssh). Installationen kräver en känd värdnyckel och nyckelinloggning utan lösenordsfrågor. Spara aldrig lösenordet i profilen.
4. [Hämta appen](https://github.com/Jawbreaker1/FrameAI/releases/download/v0.1.0/FrameAI-Companion.mjs) och följ [Windows-guiden](./README.md#installation-från-windows). Du loggar in via datorns webbläsare. Inloggningen sparas i FrameAI på ditt headset. Webbläsaren använder lokal port 1455.
5. Börja med **Visa hunden tyst**. Kontrollera bilddelning, felsökningslogg och minne före samtal. Bilddelning och loggning är aktiva från början. Be andra i rummet om lov först. Välj **Familj** för mildare språk.

**Från en klon** kör du `npm.cmd run bosse:setup` i projektroten. Det hämtar och verifierar samma installationsfil i `dist`. Kör stegen i README därifrån. Originalmodellen och ljudfilerna ingår inte i källkoden.

**Felsökning** · Vid anslutningsfel kontrollerar du nätverksadress, värdnyckel, SSH-agent och alias. Verifiera ändrade fingeravtryck på headsetet. Om installationen avbröts efter att appen installerades, stäng FrameAI, kontrollera `status` och kör `update`. Vid inloggningsfel kontrollerar du port 1455 och ditt kontos tillgång till Codex. Kontrollera menyposten med `status`. [Avinstallera](./AVINSTALLERA.md)

## SSH

Use your own local address, account and key path. This example assumes the `steamos` user. Save the profile as `$HOME\.ssh\config` or use a separate config file. Preserve existing entries. If using a separate file, set `FRAMEAI_SSH_CONFIG` to that path in every new PowerShell window.

Ange din lokala adress, ditt användarnamn och din nyckelsökväg. Exemplet använder kontot `steamos`. Behåll befintliga poster i `$HOME\.ssh\config`. Om du väljer en egen fil behöver du ange sökvägen i `FRAMEAI_SSH_CONFIG` i varje nytt PowerShell-fönster.

~~~sshconfig
Host frame
    HostName REPLACE_WITH_FRAME_ADDRESS
    User steamos
    IdentityFile ~/.ssh/frameai_ed25519
    IdentitiesOnly yes
~~~

If you need a new key, use Git Bash and [generate an SSH key](https://docs.github.com/en/authentication/connecting-to-github-with-ssh/generating-a-new-ssh-key-and-adding-it-to-the-ssh-agent) with `ssh-keygen -t ed25519 -f ~/.ssh/frameai_ed25519`. Preserve existing keys. Use an agent accessible to Git for Windows for a passphrase-protected key. Check the SSH host fingerprint against `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub` run locally in the headset terminal. Only accept a matching ED25519 fingerprint. In Git Bash, `ssh-copy-id -i ~/.ssh/frameai_ed25519.pub frame` adds the **public** key to your account on Frame if ssh-copy-id is installed. Alternatively add the public line to `~/.ssh/authorized_keys` on Frame. Keep the private key on Windows.

Behöver du en ny nyckel kan du använda kommandot ovan i Git Bash. Behåll befintliga nycklar. Använd en SSH-agent som Git for Windows når om nyckeln har lösenfras. Kontrollera värdnyckelns fingeravtryck med kommandot ovan direkt på headsetet före första anslutningen. Lägg bara till den **publika** nyckelraden i `~/.ssh/authorized_keys` på Frame. Den privata nyckeln ska stanna på datorn.

### PowerShell

~~~powershell
$env:FRAMEAI_SSH_CONFIG = "$HOME\.ssh\config"
& 'C:/Program Files/Git/usr/bin/ssh.exe' -T -F $env:FRAMEAI_SSH_CONFIG -o BatchMode=yes -o StrictHostKeyChecking=yes frame 'uname -m'
~~~

Expected output / Förväntat svar · `aarch64`
