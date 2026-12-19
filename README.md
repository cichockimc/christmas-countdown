# Christmas countdown

A countdown to Christmas Day, in more than one version.

Every page is password-protected: the HTML in this repository is encrypted with [StatiCrypt](https://github.com/robinmoisson/staticrypt) and decrypted in the browser. The plaintext sources and the build script live in a private repository.

**Live:** https://cichockimc.github.io/christmas-countdown/

| Path | What |
| --- | --- |
| `/` | Home page with a link to each version |
| `/patchwork/` | Family version (Claude Opus 5.5, Claude Fable 5.2), published 19 December 2026, 06:00 GMT |
| [`/claude/`](https://cichockimc.github.io/christmas-countdown/claude/) | Claude version (Claude Opus 5.5), published 19 December 2026, 03:59 GMT |
| `/kreska/` | Kreska version (Claude), hand-drawn, published 19 December 2026, 05:06 GMT |

## Claude version

Built with [three.js](https://threejs.org/): particle digits that re-form every second, a spiral light tree, snow and bloom.

- Counts down to midnight on 25 December in the viewer's time zone. Christmas Day shows a message with fireworks; from Boxing Day it counts to the next Christmas.
- Drag to look around, tap or click for sparkles (Space or Enter also works).
- Adjusts particle counts and effects for phones, and falls back to a plain text countdown without WebGL.

URL options:

| Option | Example | Effect |
| --- | --- | --- |
| `now` | `claude/?now=2026-12-24T23:59:50` | Pretend the current local time is this |
| `freeze` | `claude/?now=2026-12-20T12:00:00&freeze` | Stop the clock at `now` (for screenshots) |
| `quality` | `claude/?quality=low` or `claude/?quality=high` | Override the automatic quality setting |

Build:

```sh
cd claude
npm install
npm run build   # bundles src/main.js into app.js
```

Commit `claude/app.js` after building. GitHub Pages serves the repository root of `main` of the public repository, which holds the encrypted output of `build.sh`.

## Adding a version

Put its files in a new folder with an `index.html` (in the private source repository) and add a card for it to the root `index.html`: copy an existing `<a class="card" href="...">` block and fill in the title, model and publish time. Any file that is not HTML must be added to the allow-list in `build.sh`.
