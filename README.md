# Christmas countdown

A 3D countdown to Christmas Day, built with [three.js](https://threejs.org/): particle digits that re-form every second, a spiral light tree, snow and bloom.

**Live:** https://cichockimc.github.io/christmas-countdown/

- Counts down to midnight on 25 December in the viewer's time zone. Christmas Day shows a message with fireworks; from Boxing Day it counts to the next Christmas.
- Drag to look around, tap or click for sparkles (Space or Enter also works).
- Adjusts particle counts and effects for phones, and falls back to a plain text countdown without WebGL.

## URL options

| Option | Example | Effect |
| --- | --- | --- |
| `now` | `?now=2026-12-24T23:59:50` | Pretend the current local time is this |
| `freeze` | `?now=2026-12-20T12:00:00&freeze` | Stop the clock at `now` (for screenshots) |
| `quality` | `?quality=low` or `?quality=high` | Override the automatic quality setting |

## Build

```sh
npm install
npm run build   # bundles src/main.js into app.js
```

GitHub Pages serves the repository root of `main`, so commit `app.js` after building.
