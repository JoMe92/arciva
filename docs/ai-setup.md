# Set up the AI

Descriptions, suggested ratings, the search by meaning and the assistant are optional. They use your own subscription, through a small program that you install next to Arciva. [Suggestions and AI](user-guide/suggestions.md) explains what the functions do and what is sent.

- [What you need](#what-you-need)
- [1. Install the program](#1-install-the-program)
- [2. Choose the program](#2-choose-the-program)
- [3. Sign in](#3-sign-in)
- [4. Turn it on](#4-turn-it-on)
- [If something does not work](#if-something-does-not-work)

## What you need

| | Claude Code | Codex |
| --- | --- | --- |
| Company | Anthropic | OpenAI |
| Subscription | Claude Pro or higher. The free plan is not enough. | A ChatGPT plan with access to [Codex CLI](https://developers.openai.com/codex/cli) |

Install either program or both. Install it **on the computer that runs Arciva**, for the user that starts Arciva. Phones and other computers that only open Arciva in the browser need nothing.

> The Docker image contains neither program, and Arciva in a container cannot use one that is installed outside. Use the [desktop application](desktop.md), which also runs [without a screen](desktop.md#without-a-screen).

Nothing else has to be installed. The desktop application brings everything that it needs for photos, including the model that turns them upright.

## 1. Install the program

Use the installers below. They put the program into a folder in which Arciva finds it. You need no administrator rights and no Node.js.

### Windows

Open **PowerShell** from the start menu and run one of these.

Claude Code:

```powershell
irm https://claude.ai/install.ps1 | iex
```

Codex:

```powershell
powershell -ExecutionPolicy ByPass -c "irm https://chatgpt.com/codex/install.ps1 | iex"
```

Close Arciva and start it again, so that it finds the new program.

### macOS

Open **Terminal** and run one of these.

Claude Code:

```bash
curl -fsSL https://claude.ai/install.sh | bash
```

Codex:

```bash
curl -fsSL https://chatgpt.com/codex/install.sh | sh
```

Do not use Homebrew for this: an application that you start from the Finder does not see its folder.

### Linux and Raspberry Pi

The commands are the same as for macOS. On a Raspberry Pi, you need a 64-bit system. Run them as the user that runs Arciva, not with `sudo`. On a computer without a screen, use SSH.

### WSL

If Arciva runs inside WSL, install the program there as well, with the Linux command in the WSL terminal. A program that is installed in Windows does not count.

### Check it

Open a **new** terminal:

```bash
claude --version
codex --version
```

The one you installed prints its version. The makers describe other ways and problems: [Claude Code](https://code.claude.com/docs/en/setup), [Codex](https://developers.openai.com/codex/cli).

## 2. Choose the program

On your phone, in the desktop app or in a browser, open **Settings → AI**. Under **Program for photos and chat**, choose **Claude Code** for Anthropic or **Codex** for OpenAI. Your choice applies to photo analysis and the assistant on every device where you use this Arciva account. Other accounts can use another program on the same server.

To change programs, choose **Turn off AI** first. This stops the current request and removes waiting photos from the queue. Choose the other program, sign in if needed and turn the AI back on. You can then ask Arciva to analyze photos it missed. If you continue an old chat, the new provider can receive earlier messages. Choose **New chat** to start without that history.

The server setting [`AI_PROGRAM`](configuration.md#upright-photos-and-ai) sets the default for accounts that have made no choice. You can select Codex without changing it or restarting the server.

## 3. Sign in

### Codex with ChatGPT

1. Allow [device code login](https://developers.openai.com/codex/auth/#login-on-headless-devices) in the security settings of ChatGPT. In a workspace, an administrator may have to allow it.
2. In **Settings → AI**, choose **Codex**, then **Sign in with ChatGPT**. Arciva shows a one-time code. Only use a code you requested yourself. Never share it.
3. Choose **Open OpenAI sign-in**, sign in to ChatGPT and enter the code there. You can do this on the phone as well.
4. Return to Arciva. When **Turn on AI** appears, the sign-in is complete. If you only signed in for the search, you can now choose **Codex** under **2. Choose the photos**.

**Cancel sign-in** stops a pending request. If the code expires, choose **Try again**. If your server has an older version of Codex or Arciva, use the command below. With a newer version, **Use a terminal** shows the command.

### Claude Code or signing in from a terminal

1. In Arciva, open **Settings → AI** and choose **Copy command**.
2. Paste the command into a terminal on the computer that runs Arciva. Use PowerShell on Windows or Terminal on other systems. Press Enter.
3. Follow its steps in the browser. On a computer without a screen, open the address it shows on any other device.
4. Return to Arciva. It notices the sign-in by itself.

![The AI section before the sign-in, with a command to copy](user-guide/images/ai-sign-in.webp "Copy your own command. It differs for each account and system.")

Even if you already use Claude Code or Codex, sign in once for Arciva. Each program keeps its credentials in a separate folder for each Arciva account. Enter your password only on the provider's page.

## 4. Turn it on

![The AI section after the sign-in, with the button Turn on](user-guide/images/ai-turn-on.webp "Nothing is sent before you choose Turn on.")

1. Read what is sent, and choose **Turn on AI**. New photos are analyzed from now on.
2. For photos you already have, choose **Analyze … photos from before**. A large library uses a lot of your plan. If its limit is reached, the photos wait and continue later.

**Assistant** now appears on every page. **Turn off AI** stops everything. Each account in Arciva signs in and decides for itself.

[Configuration](configuration.md#upright-photos-and-ai) has more settings, for example another model. The search by meaning needs nothing else. A key for TensorX is optional: it [saves one request per search](user-guide/suggestions.md#search-by-meaning), and is entered in **Settings → AI**.

## If something does not work

| Problem | Solution |
| --- | --- |
| Arciva cannot find Claude Code or Codex | Start Arciva again after the installation. Check the version in a new terminal, as the same user. If you installed it another way, set `CLAUDE_PATH` or `CODEX_PATH` to the full path of the program in the [server configuration](configuration.md#upright-photos-and-ai). |
| It names Claude Code, but you installed Codex | Choose **Codex** in **Settings → AI**, as in [step 2](#2-choose-the-program). |
| It keeps waiting for your sign-in | Run the command from the settings, not only `claude` or `codex`. Run it as the user that runs Arciva. |
| "Please sign in to Claude Code again" | The sign-in has expired. Copy the command and repeat step 3. |
| "The 5-hour limit of your Claude Code plan is reached", or the weekly one | Wait until the time in the message. Photos then continue by themselves. In the chat, choose **Continue**. |
