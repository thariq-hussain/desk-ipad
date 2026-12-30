<div align="center">

<img src="web/icon-512.png" width="96" alt="Desk icon: a dial, a fader and a switch">

# Desk

**An always-on command center for the iPad or iPhone beside your Mac.**

The time, your day, what needs you, your home, your machines and a few safe Mac controls, on one quiet screen.

[Try the demo](#try-it-in-a-minute) · [Set it up](#set-it-up) · [Modules](docs/MODULES.md) · [Privacy](#privacy-and-safety)

<img src="docs/images/hero.png" alt="Desk on an iPad and an iPhone, showing invented demo data">

</div>

Desk is two parts: a small helper that runs on your Mac, and a screen that shows what it knows. Everything beyond the clock is a module you switch on, so it opens well with nothing set up and grows as far as you like.

|  |  |
| :---: | :---: |
| <img src="docs/images/now.png" alt="Now page"><br>**Now.** What needs you, and what is going on around you. | <img src="docs/images/home.png" alt="Home page"><br>**Home.** Tap a light, hold to dim. Locks are view only. |
| <img src="docs/images/machines.png" alt="Machines page"><br>**Machines.** Each computer, with its last hour. | <img src="docs/images/agents.png" alt="Agents page"><br>**Agents.** Your own jobs, and Claude Code sessions. |
| <img src="docs/images/shortcuts.png" alt="Shortcuts page"><br>**Shortcuts.** Apps, a terminal, sound, sleep, services. | <img src="docs/images/phone-now.png" width="260" alt="Now page on an iPhone"><br>**On a phone.** The same pages, laid out again. |

Every picture here shows the demo. The people, places, machines and amounts are invented.

## Try it in a minute

You need a Mac with [Node](https://nodejs.org) 22 or newer. There is nothing else to install.

```sh
git clone <this repository> desk && cd desk
npm run demo
```

Open `http://localhost:7430` and enter `123456`. The demo keeps everything in memory. It reads nothing from your Mac, and no button reaches a real device.

## How it fits together

<img src="docs/images/diagram.svg" alt="The iPad or iPhone talks to the helper on your Mac over your home network. The helper holds your settings and tokens and talks to each module.">

The screen never talks to your home, your servers or your calendar. It asks the helper, and the helper decides.

## Set it up

**1. Start the helper on your Mac**

```sh
npm start
cat config/data/pairing-code.txt
```

If macOS asks whether Node may accept incoming connections, allow it.

**2. Open Desk on the iPad or iPhone**

On the same Wi-Fi, open `http://<your-mac>.local:7420` in Safari and enter the code. The name is in System Settings > General > Sharing. Then choose Share > Add to Home Screen for a full-screen icon.

That is a complete setup. The [native app](#the-native-app) adds a screen that stays on.

**3. Switch on what you want**

```sh
npm run enable mac
npm run enable weather
```

Each command copies one example into `config/modules/`. Edit the copy, then restart the helper.

| Module | What you get | Needs |
| --- | --- | --- |
| `mac` | Load, apps, sound, sleep, from a fixed list | |
| `weather` | Conditions measured at a nearby airport, sunrise, sunset | An airport code |
| `calendar` | What is left of today | A private `.ics` link |
| `home-assistant` | Lights, blinds, fans, scenes, lock status | Home Assistant and a token |
| `machines` | Linux computers over SSH, read only | Your own SSH keys |
| `services` | Pages of things you host, with their state | Links, or Docker over SSH |
| `feed` | Your own alerts, agents and jobs | An address that returns JSON |
| `claude-code` | Claude Code sessions on the Mac, read only | Claude Code |
| `touch-bar` | Keys that follow the Mac's front app | Desk Keys |
| `trackpad` | A trackpad and keyboard for the Mac | Desk Keys |
| `third-screen` | One button for Sidecar | An iPad that supports it |

[docs/MODULES.md](docs/MODULES.md) has every setting. Desk Keys is a small Mac app you build with `scripts/build-keys.sh`.

**4. Keep it running**

```sh
scripts/service.sh install    # starts now and at every login
scripts/service.sh restart    # after changing a setting
scripts/service.sh remove
```

### Let an assistant do it

[AGENTS.md](AGENTS.md) tells Claude Code, Codex, Grok, Gemini and similar tools how to fit Desk to a new owner. Open the folder in one of them and say:

> Read AGENTS.md and set Desk up for me. Ask me what I use.

Keep tokens out of the chat. Paste them into `config/secrets.env` yourself.

## The native app

The app shows the same pages, keeps the screen on, and can use the front camera to notice when someone is there. The camera is off until you switch it on, and pictures never leave the device or get saved.

Desk is not in the App Store. You sideload it with your own Apple ID:

1. Install Xcode and add your Apple ID in Xcode > Settings > Accounts. A free one works.
2. Copy `ios/Local.example.xcconfig` to `ios/Local.xcconfig`, then fill in a bundle id of your own and your team.
3. Connect the iPad or iPhone by cable, unlock it and tap Trust. Turn on Settings > Privacy & Security > Developer Mode if it asks.
4. Run `scripts/ios-install.sh`.
5. The first time, trust yourself on the device in Settings > General > VPN & Device Management.
6. Open Desk and type your Mac's address.

**With a free Apple ID the app stops opening after 7 days.** Run the script again to renew it. Pairing survives. Desk reminds you two days before. A paid developer account lasts a year.

## Privacy and safety

**The link between the screen and the helper is not encrypted.** It is plain HTTP. Anyone who can watch your home network could read what Desk shows, copy the pairing cookie and act as your device. Use Desk only on a network you trust, never forward its port to the internet, and never type a password through the trackpad module. For use away from home, or on a shared network, put both devices on a VPN you control.

What Desk does to stay small and safe:

- **Pairing.** A 6-digit code from the Mac, five tries a minute and twenty wrong codes an hour. The Mac stores only hashes of the code and sessions, plus the code itself in a file only you can read.
- **Home network only.** The helper refuses public addresses.
- **Locks, doors, gates, garages and alarms are view only.** The helper refuses them whatever the page sends. A scene that includes one is refused too.
- **A fixed list of Mac actions.** The screen sends an id. The Mac runs the matching line of `mac/actions.json`, without a shell.
- **Your settings stay yours.** Git ignores your rooms, addresses and tokens in `config/`. Tokens never go to the screen.
- **No account, no analytics, no cloud.** Weather asks aviationweather.gov for one airport. Other modules contact only the addresses you give them.

To unpair every device, stop the helper, delete `config/data/auth.json` and start it again. You get a new code.

More in [SECURITY.md](SECURITY.md).

## What has been tested

Desk is meant for all iPads and iPhones on iOS or iPadOS 17 and later.

| | |
| --- | --- |
| **On a device** | The app this version was made from was tested on an iPad Pro 10.5-inch. |
| **In WebKit, the engine behind Safari** | Every page at the screen sizes of iPad mini, 9.7, 10.5, 11 and 13 inch, iPhone SE, 15 and Pro Max, upright and on the side. |
| **Against stand-in servers** | Home Assistant, a calendar link and a feed: reading them, switching a light, and refusing locks and garages. |
| **Not tested on a device** | This public version of the native app, which has only been compiled. Every iPhone. Every other iPad. Notches and the Dynamic Island. |
| **Not tested in this version** | A real Home Assistant, calendar or feed. SSH machines and Docker. The login service. Desk Keys pressing keys. Starting Sidecar. |

If you try one of these, a note in an issue helps.

## Change it

No build step: edit a file in `web/` and the screen reloads after the helper restarts.

```sh
npm test         # rules, parsers, and the helper itself
npm run check    # looks for private things before you share a copy
```

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE). The typeface is Hanken Grotesk, under the [SIL Open Font License](web/fonts/OFL.txt). Product names belong to their owners. Desk is not affiliated with any of them.
