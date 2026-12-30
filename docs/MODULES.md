# Modules

A module is on when `config/modules/<name>.json` exists. `npm run enable <name>` makes one from the example. Delete the file to switch it off. Restart the helper after any change.

If something is missing, Desk still opens. The dot at the top right turns amber and says what each module needs.

## General settings

`config/desk.json` is optional. The example shows every setting with its default, apart from `timeZone`, which follows your Mac.

| Setting | Meaning |
| --- | --- |
| `timeZone` | A name such as `Europe/Paris` |
| `port` | 7420 unless you change it |
| `hideAmounts` | Amounts of money start hidden behind the eye button |
| `display.ambientAfterMinutes` | When Desk settles on a larger clock |
| `display.blackAfterMinutes` | When the screen goes black with nobody there |
| `display.dimAfterMinutes` | When the screen dims |
| `display.night` | `from` and `to` for the night clock, or `false` |

## mac

`name` and `role` label the card. `apps` lists bundle ids to start with; edit them on the screen later. `presence` lets activity on the Mac keep the screen awake.

The actions are in `mac/actions.json`. To use your own, copy it to `config/actions.json`. Each action is an `id`, a `label` and a `run` list of a program and its arguments. There is no shell, so pipes and `&&` do nothing. Add `"confirm": true` to ask twice. Never add anything that unlocks a door, deletes, sends or pays.

## weather

`airport` is a four-letter ICAO code, such as `KSFO`. `units` is `C` or `F`. Readings come from aviationweather.gov, and Desk hides one that is older than 90 minutes.

## calendar

Put one or more private `.ics` links in `config/secrets.env` as `CALENDAR_ICS_URLS`, separated by commas. Anyone with such a link can read that calendar, so treat it as a password. Common repeats work. Rare ones, such as "the last Friday", show only their first date.

## home-assistant

1. Put the address of Home Assistant in `url`.
2. Make a long-lived access token in your Home Assistant profile, under Security, and save it as `HA_TOKEN` in `config/secrets.env`.
3. List your rooms, devices and scenes. Desk reads and controls only what you list.

Lights, switches, fans, covers, media players and input booleans can be controlled. `"viewOnly": true` makes any device status only. `icon` is a name from `web/js/icons.js`. `unlockedReminderMinutes` is how long a lock may stay open before it appears under "Needs you".

Locks, doors, gates, garages and alarms are always status only. Desk goes by the entity id and the device class, so give a relay that opens a door an id that says so, or mark it `viewOnly`. A scene works only when Home Assistant lists what is in it and nothing in it is off limits.

## machines

Each host has an `id`, a `name`, a `role` and an `ssh` name. `ssh` is what you would type after `ssh`: a name from `~/.ssh/config`, or `user@host`. It must work without a password prompt. `hotAt` is the temperature that counts as a warning, `sometimesOff` keeps a laptop from raising an alarm, and `"terminal": false` removes its shortcut.

Once a minute Desk reads files under `/proc` and `/sys`, and runs `df` and `nproc`. It changes nothing. Linux only.

## services

`links` is a list of names and addresses. `docker` reads `docker ps` over SSH: `ssh` is the host, `address` is the name used in links, `hide` leaves containers out, `names` and `urls` correct them. Desk opens pages and never starts or stops anything.

## feed

Any address that returns this shape can fill "Needs you" and the Agents page. Every field except `id` and `title` is optional, and times are ISO text or milliseconds.

```json
{
  "attention": [
    { "id": "rent", "module": "bills", "severity": "warn", "title": "Rent is due", "detail": "On Friday", "at": "2030-01-04T09:00:00Z" }
  ],
  "agents": [
    { "id": "scout", "name": "Scout", "role": "Research", "color": "#8fcbe8", "working": true, "lastAt": "2030-01-04T09:00:00Z", "runs": 3, "errors": 0, "cost": 0.42 }
  ],
  "runs": [
    { "id": "r1", "agent": "scout", "title": "Compare suppliers", "running": true, "at": "2030-01-04T09:00:00Z", "step": "Reading", "said": null, "scheduled": false }
  ]
}
```

`severity` is `info`, `warn` or `err`. Set `runUrl`, with `{id}` in it, to show the steps of a run:

```json
{ "running": false, "steps": [{ "type": "tool", "title": "Read a page", "text": "4 results", "at": "2030-01-04T09:00:00Z", "ms": 840 }] }
```

`type` is `start`, `tool`, `say`, `done` or `error`. If the address needs a bearer token, save it as `FEED_TOKEN`.

## claude-code

Lists Claude Code sessions on this Mac and shows the latest messages of one you tap. Parts of your conversations then appear on every paired device, over a link that is not encrypted.

## touch-bar and trackpad

Both need Desk Keys, a small app that may press keys for you. Building it needs Apple's command line tools (`xcode-select --install`):

```sh
scripts/build-keys.sh           # build, start, and start at login
scripts/build-keys.sh remove
```

macOS asks you to allow it under Privacy & Security. The touch bar presses only the keys in `mac/bar.json`; copy that file to `config/bar.json` to change them. The trackpad works only while its panel is open. Anyone holding a paired device can use it, so leave it off if that worries you.

## third-screen

Starts Sidecar, on an iPad signed in to the same Apple Account as the Mac. With `deviceId` and `bundleId` set, Desk returns to the front when Sidecar ends. Apple has no public interface for this, so a macOS update can break it.

## Write your own

Add `helper/modules/<name>.js`, an example with the same name in `config/examples/modules/`, and an entry above.

```js
export default {
  title: 'Tides',
  check: (config, secret) => (config.station ? null : 'Set "station" in config/modules/tides.json'),
  async setup({ config, secret, every, source, changed, log }) {
    let level = null;
    every(600_000, async () => { level = await read(config.station); source(true); changed(); });
    return {
      state: () => ({ tides: level }),   // merged into what the screen receives
      attention: () => [],               // items for "Needs you"
      actions: () => [],                 // buttons on the Shortcuts page
      machines: () => [],                // cards on the Machines page
      routes: { 'POST /api/tides': async ({ body }) => {} },
    };
  },
};
```

`every` runs at once and then on a timer. An error inside it shows as the reason the module needs a look. Everything in `state` reaches the screen, so never put a secret there.
