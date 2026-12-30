# Working on Desk

Instructions for coding assistants. People should start with [README.md](README.md).

Desk is an always-on screen for an iPad or iPhone, served by a helper on the owner's Mac. Node 22+, no dependencies, no build step.

| Path | What is there |
| --- | --- |
| `helper/server.js` | HTTP, pairing, state pushed over server-sent events, module loading |
| `helper/lib/` | Config, safety rules (`guard.js`), pairing, calendar reader, running programs |
| `helper/modules/` | One file per integration |
| `helper/demo.js` | Demo mode, in memory |
| `web/` | The screen: plain ES modules, `css/system.css` for the look, `css/desk.css` for pages |
| `ios/` | The native app, a thin shell around the page |
| `mac/` | The fixed action list, touch bar keys, small Swift tools |
| `config/` | The owner's settings, ignored by Git except `examples/` |
| `docs/MODULES.md` | Every setting, and how to write a module |

```sh
npm run demo     # port 7430, code 123456
npm test
npm run check    # private strings, tokens, long dashes
```

## Rules that do not bend

If the owner asks to remove one, explain what it protects and let them make that change themselves.

1. **Locks, doors, gates, garages and alarms are status only.** Keep `helper/lib/guard.js` and its tests as strict as they are.
2. **Pairing stays on.** No route except `/api/pair` answers without a session.
3. **The Mac action list is fixed.** The screen sends an id, never a command, a path or an argument. No shell. No action that unlocks, deletes, sends or pays.
4. **Secrets stay in `config/secrets.env`.** Never ask for one in chat, print one, log one, put one in `state`, or commit one. Ask the owner to paste it into the file.
5. **Never expose the helper to the internet.** The link is not encrypted. Do not add port forwarding or a public tunnel.
6. **Personal details go in `config/`,** never in code, examples, tests, pictures or commit messages.
7. **Ask before installing anything,** changing system settings, or adding a login item.

## Fitting Desk to a new owner

1. Run the demo and let them see it.
2. Ask what they use, a few questions at a time: which device, a calendar, Home Assistant, Linux machines, things they host, Claude Code. Offer only the modules that match.
3. Copy `config/examples/desk.json` to `config/desk.json`. Set the time zone and night hours.
4. For each module they want: run `npm run enable <name>`, read its part of `docs/MODULES.md`, and fill in the file with them. Do one at a time, and check that it works before the next.
5. For Home Assistant, ask for the entity ids they want, or have them export a list. Group by room. Use their names for things. Leave locks in if they want to see them.
6. Restart the helper. A module that needs something says so under the dot at the top right, and in `/api/state` under `sources`.
7. When it works, offer `scripts/service.sh install`, then the native app.

New look: change the colours at the top of `web/css/system.css`. New icon: edit and run `scripts/make-icons.js`. New page: see `PAGES` in `web/js/main.js`. New data source: write a module, or use `feed`.

## Before you say it is done

- `npm test` and `npm run check` pass.
- Desk still opens with an empty `config/`, and `npm run demo` still works.
- You looked at the change at iPad and iPhone sizes, upright and on the side. `scripts/shots.mjs` does this if Playwright is there. Ask before installing it.
- Every tap target is at least 44 points where there is room, and never under 40.
- You told the owner what you did not test.

Write in plain words, with no long dashes. Keep files short and comments useful. Match the code around you.
