# Contributing

Thank you. Small, clear changes are the easiest to accept.

1. For anything large, open an issue first.
2. Make a branch, and keep it to one subject.
3. Run `npm test` and `npm run check`.
4. If the change is visible, look at it on a small phone and on an iPad, both ways up, and add a picture of the **demo**.
5. Say what you tested, on which device, and what you did not.

## Please keep

- No dependencies in the helper or the page, and no build step.
- Every integration optional, with an example, a clear message when something is missing, and demo data.
- The safety rules in [AGENTS.md](AGENTS.md). Changes that let Desk operate a lock, run a command from the screen or skip pairing will not be merged.
- Assets you have the right to share. No app icons or company logos.
- Plain words, with no long dashes.

## Never include

Real names, addresses, rooms, entity ids, tokens, logs or pictures of your own setup. Put your own words in `config/private-words.txt`, which Git ignores, and `npm run check` looks for them. Your commits carry the name and email Git is set to use, so choose ones you are happy to publish.

By contributing you agree that your work is shared under the [MIT license](LICENSE).
