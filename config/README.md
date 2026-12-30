# Your settings

Git ignores everything in this folder except this file and `examples/`. Your rooms, addresses and tokens stay on your Mac.

| You create | What it does |
| --- | --- |
| `desk.json` | Name, time zone, port, when the screen dims. Optional. |
| `modules/<name>.json` | Switches one integration on. Delete the file to switch it off. |
| `secrets.env` | Tokens and private links, `KEY=value`. |
| `actions.json` | Replaces the list of Mac actions in `mac/actions.json`. Optional. |
| `bar.json` | Replaces the touch bar keys in `mac/bar.json`. Optional. |
| `data/` | Written by Desk: pairing, snoozes, chosen apps. |

`npm run enable <name>` copies an example into `modules/`. Edit the copy, then restart the helper.
Each module is explained in [docs/MODULES.md](../docs/MODULES.md).
