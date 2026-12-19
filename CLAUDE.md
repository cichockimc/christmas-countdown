# Christmas countdown

Static site on GitHub Pages (branch `main`, repository root of the public repo). Sources are edited in the private repo `christmas-countdown-src` under `site/`; `build.sh` encrypts every HTML page with StatiCrypt and writes the public repo. Never edit the public repo by hand. `claude/` has its own bundling step (see README).

- `/` home page linking to each version
- `/claude/` three.js version
- `/codex/` reserved, not published
- `/kreska/` hand-drawn version, built under the KRESKA rules below
- `/patchwork/` family version, also built under the KRESKA rules (its own stage classes: `s-early`, `s-mid`, `s-week`, `s-eve`, `s-day`)

## KRESKA (permanent design rule for `kreska/` and `patchwork/`)

KRESKA is the design philosophy of the Kreska version. Every change to `kreska/` or `patchwork/` must follow it, on desktop and mobile, in illustrations, animation, typography and written content.

### Art direction
- No AI-generated aesthetics or generic AI-designed websites.
- Inspiration: Andrzej Mleczko's observational humour; the simplicity, warmth and understated humour of classic Peanuts strips.
- Original characters with their own personalities. Expressive, hand-drawn illustrations: slightly irregular ink lines, economical detail, natural imperfections.
- Emotion through posture, facial expression and small gestures.
- Humour from situations, timing and behaviour. Never force a joke.
- Target: something that could run in a beautifully illustrated Christmas edition of a newspaper.

### Visual design
- Warm, nostalgic, slightly mischievous Christmas atmosphere.
- Palette: warm paper white, ink black, muted Christmas red, forest green, a few chosen accents (mustard, brown, night blue). See the CSS variables in `kreska/index.html`.
- Illustrations get breathing room. Typography with character and excellent readability (Fraunces for numbers and headings, Patrick Hand for handwriting; both self-hosted, OFL).
- The countdown is part of the illustration and the composition, and stays the visual centrepiece.
- Every decorative element has a purpose. Richness is fine where it serves the story; no minimalism for its own sake.

### Strictly avoid
Generic SaaS layouts; glassmorphism, neon gradients, heavy shadows; rounded cards everywhere; emoji as illustrations; stock vector graphics; plastic 3D characters; excess sparkle, glow and floating decorations; symmetrical sterile compositions; unnecessary headings, badges, feature sections and marketing copy; forced cheer and sentimental clichés; anything that looks like a typical AI-assistant website.

### Story and cast
- Santa: overworked, enjoys procrastinating (asleep in the armchair, newspaper on his belly).
- The reindeer: harnessed, increasingly worried about the deadline.
- The elves: their own everyday problems (cards on the ladder, tangled fairy lights).
- Behaviour changes as Christmas approaches (body classes `stage-far`, `stage-near`, `close`, `final`, `xmas`, `wigilia-on`). Leave small details for visitors to find (newspaper headlines, the to-do list).

### Animation
Subtle, character-driven, purposeful: occasional blinks, breathing, impatient tapping, gentle snow, a glance at the clock. No constant motion or distracting effects. Respect `prefers-reduced-motion`. Prefer custom hand-drawn SVG (shared `#wobble` filter for the ink line).

### Quality control
Before calling a page done, review it critically:
- Would it pass as the work of a talented human illustrator and web designer with a distinct sense of humour?
- Does every element belong to the same visual world?
- Is anything generic, unnecessary, over-polished or obviously AI-generated? Remove or redesign it.

## Kreska functional requirements (keep when changing the design)
- Large real-time countdown (DAYS, HOURS, MINUTES, SECONDS) to 25 December 2026, 00:00 Europe/London, visible immediately on desktop and mobile, updating every second without reload.
- Smaller countdown to Wigilia: 24 December 2026, 17:00 Polish time (16:00 London).
- At Christmas midnight: illustrated celebration with the messages "Merry Christmas, you lovely bunch of absolute chaos!" and "Wesołych Świąt, Kochani ❤️".
- `?now=2026-12-24T23:59:50` simulates the current time for testing.
