# Security

## Reporting a problem

Please report it privately with "Report a vulnerability" on this repository's Security tab. If that button is missing, open an issue that asks for a private contact and leaves the details out. Do not include your own tokens, addresses or logs.

## What Desk protects, and what it does not

Desk is made for one household on a network it trusts.

**Not protected**

- The link between the screen and the helper is plain HTTP. Someone who can watch the network can read what is shown and copy the pairing cookie. That cookie works for a year.
- Anyone holding a paired, unlocked device can use everything Desk shows, including the trackpad if you switched it on.
- Someone who can already use your Mac account can read `config/`.

**Protected**

- Only home, link-local and private VPN addresses are answered.
- Every request except pairing needs a session. Pairing allows five tries a minute from one address, and twenty wrong codes an hour in all.
- Cookies are `HttpOnly` and `SameSite=Strict`. Changes from another site are refused.
- Locks, doors, gates, garages and alarms are never operated. See `helper/lib/guard.js` and `test/rules.test.js`.
- Mac actions come from a fixed list and run without a shell.
- Tokens are read from `config/secrets.env` and are never sent to the screen or written to the log.

## If a device is lost

Stop the helper, delete `config/data/auth.json`, and start it again. Every device must pair again with a new code. If the Home Assistant token may have leaked, delete it in your Home Assistant profile.
