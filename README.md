# Christmas countdown

A 3D countdown to Christmas Day, in more than one version.

**Live:** https://cichockimc.github.io/christmas-countdown/

| Path | What |
| --- | --- |
| `/` | Home page with a link to each version |
| [`/claude/`](https://cichockimc.github.io/christmas-countdown/claude/) | Claude version (Claude Opus 5.5), published 19 December 2026, 03:59 GMT |
| `/codex/` | Reserved for the Codex version, not published yet |
| `/kreska/` | Reserved for the Kreska version (Claude), not published yet |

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

GitHub Pages serves the repository root of `main`, so commit `claude/app.js` after building.

## Adding the Codex or Kreska version

Put its files in `codex/` or `kreska/` with an `index.html`. Then, in the root `index.html`, turn that card into a link: change its `<div class="card inactive" aria-disabled="true">` to `<a class="card" href="codex/">` (or `href="kreska/"`, and the closing tag to `</a>`), and fill in the model and publish time.
