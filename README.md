# Moth & Moonflower

A 3D night-garden lamp puzzle. The garden sleeps under a silver moon
and the moths are restless over the hedges. Toggle the lamps lit or
dark — that part is free — then **Flutter**, and every moth drifts one
cell toward its nearest lit lamp. Settle each moth on the moonflower
of its own colour before the moon sets.

**Play:** https://namdev-muse.github.io/moth-and-moonflower/

**v1.0.0** — twelve gardens, breeze, bat and pollen depth systems,
PEAK graphics/menu pass. See [docs/DEVLOG.md](docs/DEVLOG.md).

Twelve gardens in four acts — The Moonlit Garden, The Glasshouse
Rows, The Stirring Rows, The Last Moon — each with a solver-certified
par, a one-line teach hint, and a distinct trick: mirror capture,
hedge bays, combo shepherding, the aqua crossing, the wrong-colour
brake, a hedge wall to slide up, then the breeze wakes, the bat
wakes, and both together through a tall fountain court, a tempting
centre lamp, and Moonset itself.

![Menu over the live night garden](docs/screenshots/menu-1280x720.png)
![Active play — lamps lit, moths drifting](docs/screenshots/gameplay-1280x720.png)
![Garden 9 — breeze row and bat patrol together](docs/screenshots/garden9-1280x720.png)

## How to play

- **Toggle a lamp** lit or dark: tap it in the garden, tap its button,
  keys **1–4**, or arrows to choose + **Enter**. Toggling is free —
  arrange the light before you commit.
- **Flutter** (**Space** or the moon button) moves *every* unsettled
  moth one cell toward its **nearest lit lamp** and costs one turn.
  Ties go to the lowest-numbered lamp; step ties break east, north,
  south, west.
- **Hedges block:** a moth slides to the next-best closer step, and if
  no step brings it closer it waits in hedge shadow. A moth already on
  its lamp's cell basks and stays.
- Each moth settles only on the **moonflower of its own colour**.
  Drift toward a wrong-colour flower and it shies away, staying put —
  the turn is spent and the refusal is named.
- Settle every moth within the turn budget. Match par for rank **S**,
  par+2 for **A**. Score, best and rank per garden are saved.
- **R** restage · **P** pause · **M** mute.
- From Garden 7 the garden stirs: **breeze rows** (aqua, marked in
  the world) push every moth standing in them one cell sideways on
  named turns, after its Flutter step; a **bat** patrols lilac-marked
  cells from Garden 8 and startles any moth that lands on it back to
  where it began the turn — it sits where it will be on your next
  Flutter, so timing is a decision, not a surprise. Spare turns on a
  win bank **pollen**; spend 2 to hush the bat for one Flutter
  (**H**) or 3 to borrow a turn before moonset (**T**). No garden
  needs a rescue — pars are certified without them — but a breeze
  can carry a moth clear of the bat, or straight into it.

There is no oracle: the game shows which lamps are lit and every moth
and flower colour — never which toggles to make. Two lit lamps can
shepherd two moths at once, and darkening a lamp sets a moth free;
that interplay is the puzzle.


## Tech

- Three.js **0.160.0** pinned via jsdelivr import map, no build step —
  static files, GitHub Pages friendly.
- `physics.js` is a pure deterministic sim (no DOM, no canvas, no
  `Math.random`): lamp toggles, Flutter movement, named denials, the
  seeded breeze/bat/pollen rules, and an exact breadth-first solver
  that certifies each garden's par by searching through the real
  toggle/Flutter rules over every lamp subset. Budgets sit at par+3.
- `game.js` is the view: ACES tone mapping, shadow-casting moonlight,
  authored moths with patterned wings, lantern-cage lamps with real
  point lights, blooming moonflowers, a conservatory glasshouse
  backdrop, fireflies, particle bursts, and Web Audio chimes, flutter
  noise and night ambience. Desktop-first 1920×1080, portrait-fit.
- Feel (v0.3.0): every event has a pose — lamps flare with a pulse
  ring and settle, moths crouch, bank and trail pollen dust, a
  wrong-colour flower makes its moth dart and recoil while the bloom
  flinches, basking and hedge-shadow read in the world, deliveries
  burst the flower open. Toasts queue one event at a time, inputs
  pressed mid-flight are buffered, each lamp chimes its own note,
  and the HUD moon thins to a crescent as moonset approaches.
- Bot gates prove the gardens can't be blundered through: random
  toggle+Flutter (0/500 seeded per garden), all-lamps-on spam,
  same-toggle-repeat, single-lamp spam and no-input all fail every
  garden; the solver line wins each at par. Ablation gates prove the
  depth systems bind: removing the breeze or the bat moves the
  solver's par in Gardens 7–12 (Garden 10 is pure interaction —
  either system alone is easier than both together).

## Develop

```sh
npm run serve          # http://localhost:8972
npm test               # smoke (sim/solver/denials/depth) + bot gates
npm run render-check   # headless Chromium: menu, denial, solver win, loss
npm run tail-check     # deep links + size sweep, no overflow
npm run screenshots    # docs/screenshots set for eye inspection
```

Playtests can deep-link any garden with `?level=N&unlock=1` (not in
the player-facing UI).

## Licence

MIT — see [LICENSE](LICENSE).
