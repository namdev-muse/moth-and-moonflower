# Moth & Moonflower — devlog

## v0.2.0 — Twelve Gardens (M2 level craft, 2026-12-16)

The round grows from 3 gardens to **12 in four acts**, pars
sawtoothing per act (rest beat opens, spike closes):
9/10/6 · 8/9/12 · 8/10/9 · 7/10/13, budgets par+3.

- **Act II, The Glasshouse Rows:** Undine the aqua moth joins
  (The Aqua Crossing), the wrong-colour brake becomes a parking
  tool, and Four Wings at Dusk runs four moths through three lamp
  phases with capture traps on every shortcut.
- **Act III, The Hedge Maze:** crossing bells, a hedge wall a moth
  must slide up and through the top gap, and Two Lamps Burning
  teaches combo shepherding in pairs.
- **Act IV, The Last Moon:** a tall 6×9 fountain court, a tempting
  centre lamp that is nearest to everyone and right for no one, and
  Moonset — four moths, every trick, par 13.
- Every garden hand-designed with a readable phase line first, then
  solver-certified (exact BFS over lamp subsets through the real
  rules) and bot-gated: random 0/500, all-on / same-toggle /
  single-lamp / no-input all fail. Several drafts died to solver
  shortcuts and random wins and were redesigned — gates never
  weakened.
- Menu garden book now groups cards under act headings with a
  silver-filigree scroll rail.

## v0.1.0 — First Bloom (M1 core, built locally 2026-12-16)

Game #48 of the rolling sprint (second 3D game of the loop), chained
from The Dovecote Post finale. A night-garden moth-guiding puzzle:
toggle garden lamps lit/dark for free, then Flutter — every moth
drifts one cell toward its nearest lit lamp. Settle each moth on its
matching-colour moonflower before moonset.

- **Core verb:** toggle a lamp (tap / keys 1–4 / arrows+Enter), free;
  Flutter (Space) costs one turn. Nearest-lamp seeking with
  documented tie-breaks (lowest lamp number; steps east/north/south/
  west), hedge-shadow parking, basking on a lamp cell, wrong-colour
  flowers refused by name. No oracle anywhere.
- **3 gardens**, solver-certified pars 9 / 10 / 6 (sawtooth: mirror
  capture, hedge bays, then a four-lamp combo-shepherd rest beat),
  budgets par+3, score/best/S-A-B rank saved per garden.
- **Bot gates:** random toggle+Flutter 0/500 seeded per garden,
  all-lamps-on spam, same-toggle-repeat, single-lamp spam and
  no-input all fail every garden. Level design iterated against the
  gates (mirror-capture geometry, where a wrong lamp pulls moths
  home) until they genuinely passed — gates were never weakened.
- **Depth seeded, sealed:** breeze rows, bat patrol, pollen & nectar
  defined and unit-tested in `physics.js`, including the
  breeze-pushes-moth-into-bat interaction. Locked in the UI as “?”
  glasshouse chips; M4 binds them.
- **View:** live animated night-garden menu (moon, stars, fireflies,
  conservatory glasshouse, layered hedges), authored patterned moths,
  lantern-cage lamps with point lights, blooming moonflowers,
  moonlit-glasshouse UI with silver filigree and a moon-phase Flutter
  button, Web Audio chimes/flutter/night ambience, screen stack
  (menu/how/settings/pause/complete/gameover), teach-at-first-contact
  hints, rank moons stamped on garden cards.
- **Tests:** smoke, bot, headless render-check (menu v0.1.0, named
  denial, solver-line win through public inputs, loss, pause/keys),
  tail-check (deep links + 1280×720 / 2560×1080 / 1080×2340 sweep),
  screenshot set eye-inspected.

M1 was built **locally only** by the chain: no repo, no live site, no
FUN GO claimed until the first milestone run creates the repo,
uploads via browser, verifies the live site and playtests it.
