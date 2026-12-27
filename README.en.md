# FrameAI for Steam Frame

[Svenska](./README.md) · **English** · [Svensk PDF](./docs/FrameAI.pdf)

*Even virtual dogs are man’s best friend.*

**Bosse sees your world.** Put on Steam Frame and there’s a virtual Labrador sitting on your floor. Share your view and you can talk about the guitar by the bookcase, the socks on the floor or what just happened on your TV.

[![Bosse with his teddy in a living room with a guitar, striped socks and a TV.](./docs/grafik/vardagsrum.jpg)](./docs/FrameAI.en.pdf)

*AI-generated concept art. The expressions below come from our 3D model.*

**[Meet Bosse in the illustrated guide (PDF)](./docs/FrameAI.en.pdf)** · [Download Bosse](https://github.com/Jawbreaker1/FrameAI/releases/tag/v0.1.0) · [Get started](#getting-started) · [Install](#windows-setup)

## Why Bosse exists

Many people spend more time alone than they’d like. Sometimes it’s the little things you miss most, like turning to someone halfway through a film and asking, “Did you see that?”

You can see Bosse sitting on the floor beside your sofa, right there in your own living room. When you share your view, he can see what you see. He might have a few choice words about the ending. Or you can just sit quietly together.

Bosse can never take the place of another person. **We hope he can keep you company when you need it most.**

## Talk to Bosse

Ask him what he thought of the ending. Change your mind halfway through his answer. Ask him to look up who played the lead, then carry on talking about something else. He can bring it up when there’s a pause.

**Quick reply** uses OpenAI Realtime via Codex and WebRTC. Audio flows both ways so you can cut in mid-sentence. Bosse can start answering while GPT-6.3 Astra is still thinking in the background.

He can be affectionate, sceptical and a little too honest. You choose how blunt he can be and how often he starts a conversation. Stroke his back with your controller and feel the vibration follow your hand. Now hold his teddy just out of reach. Watch his ears.

![Bosse looking calm, happy, sceptical and angry.](./docs/grafik/expressions.jpg)

## What Bosse sees

**“Where’s my guitar?”** Bosse can recognise your guitar, describe where it is and turn towards it. Try **“What’s on the floor?”** without naming anything first. You don’t have to tag objects or build a virtual copy of the room.

**“Where did the ball go?”** With visual memory on, Bosse can follow a short video sequence. Frame holds up to six seconds in memory. Bosse can compare what he sees now with up to four earlier frames in time order. Quick movements can still slip between frames.

![Illustration of a ball rolling from the cabinet towards a plant over four seconds.](./docs/grafik/sequence.png)

### Go over to the guitar

Try “Look at the guitar”, then “Go over to it”. If Bosse can see where the stand touches the floor, he can estimate where to walk. Give him some space. He can still walk right through an armchair. [See how he finds the guitar.](./docs/grafik/guitar.png)

## What Bosse remembers

- **During the evening**, the activity timeline helps him connect things you’ve seen and talked about. When the credits roll, ask him about a detail from the opening scene.
- **Next time you meet**, Bosse can remember a running joke, what you did together and roughly how long it’s been. Select **Save and use memories with Codex** under **Our memories** for persistent memory between sessions. You can review, edit, pause or delete the memories saved on Frame.

## Getting started

Once installed, **FrameAI Companion** runs directly on Steam Frame. Your PC can stay off. Conversation needs internet access and a ChatGPT account with Codex voice access.

1. Open **+ → Launch Program → FrameAI** and choose a clear patch of floor.
2. Select **Show dog silently** to try Bosse without the microphone or camera. For a conversation, choose **Codex · Quick reply**, your language and a humour style. **Extreme** is the default. Choose **Family** for a gentler tone.
3. Check view sharing and memory. Select **Talk to your dog**. Try “Come here”, “Fetch your teddy” or “What can you see in front of us?”
4. Select **Stop** to end the call and release the microphone. Close the window to quit.

**Before a demo**, consider turning off view sharing and the debug log. Both are on by default in conversation mode. Selected frames go to OpenAI. If you enable memory, selected memories can go to Codex. The separate log keeps text from your latest conversation on Frame and may include background speech.

### Windows setup

**[Download Bosse for Windows](https://github.com/Jawbreaker1/FrameAI/releases/download/v0.1.0/FrameAI-Companion.mjs)** · [Version 0.1.0 and checksum](https://github.com/Jawbreaker1/FrameAI/releases/tag/v0.1.0) · [Prepare your Frame](./INSTALL.md#english)

The installer includes the app, Labrador and dog sounds. You need Git for Windows in its default location, Node.js 22.22 or later, a verified SSH profile with the alias `frame` and internet access. No GitHub account is needed. Use your own ChatGPT account to sign in on Frame.

<details>
<summary><strong>Show the installation steps</strong></summary>

Open PowerShell in the folder containing the file. Adjust the SSH profile path. Run one step at a time and stop on any error.

~~~powershell
$env:FRAMEAI_SSH_CONFIG = "$HOME\.ssh\config"
$sha = (Get-FileHash .\FrameAI-Companion.mjs -Algorithm SHA256).Hash
if ($sha -ne "024728cb054b49a917ba9ed566917e6a5d99bc7803fcb363eeccc8bb267ad598") { throw "SHA-256 mismatch" }
node .\FrameAI-Companion.mjs --check
node .\FrameAI-Companion.mjs status
~~~

After a successful status check on a new headset, run these two commands.

~~~powershell
node .\FrameAI-Companion.mjs install
node .\FrameAI-Companion.mjs login
~~~

Open the link printed in the terminal and sign in. Keep the terminal open until sign-in finishes. Then open **+ → Launch Program → FrameAI** on the headset.

Already installed? Close FrameAI and run `node .\FrameAI-Companion.mjs update`. This preserves sign-in and memories. [Troubleshooting and setup from a clone](./INSTALL.md#english)

</details>

**Uninstall** · Close FrameAI and run `node .\FrameAI-Companion.mjs remove --confirm` with the same profile. This deletes the local FrameAI sign-in, memories and logs on the headset. Run `node .\FrameAI-Companion.mjs status` to check removal.

## Two apps on one platform

Companion is our first prototype. We’re also planning **FrameAI Assistant**, a lightweight gaming assistant to investigate network problems and frame rates while you play.

Further reading in Swedish · [Companion](./COMPANION.md) · [Vision](./VISION.md) · [Room awareness](./RUM.md) · [Project goals](./PROJECT.md) · [Labrador model by Feral Motion](./HUNDMODELLER.md#användning-och-ägande)
