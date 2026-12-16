# Moth & Moonflower — devlog

## v1.0.0 — Moonset Release (M6, 2026-12-16)

The release build: the playtested v0.5.0 garden, versioned and
tagged with no gameplay, feel or UI changes. Twelve gardens in four
acts, each solver-certified at par with budgets at par+3; toggle the
lamps for free, Flutter to drift every moth toward its nearest lit
lamp, and settle each moth on its own moonflower before moonset.
From Garden 7 the breeze rows, the bat patrol and the pollen purse
interact — wind can carry a moth clear of the bat or straight into
it, and spare turns bank the rescues that earlier speed earns.
Moonlit stone flags, silver-leaf topiary, trumpet moonflowers,
patterned moth wings and a glasshouse menu over the live animated
night garden. Visual scorecard 2.7 average, no category below 2;
random, all-lamps-on, same-toggle, single-lamp and no-input bots
fail every garden.

## v0.5.0 — Moonlit Stone & Silver Leaves (M5 PEAK pass, 2026-12-16)

A display pass, judged screenshot-first. The board is now pale
moonlit stone flags — mineral clouds, hairline cracks, moss creeping
from the edges, four tints in a broken checker — edged with rough
stones and brass corner finials over dark soil. Hedges are clipped
topiary: a procedural silver-green leaf texture with cream blossom
dots, three-lobed crowns, varied per cell; the same leaves dress the
background hedge rows, trees and new foreground silhouettes.
Moonflowers are open trumpets in their own colour with amber
stamens, cupped shut until their moth settles. Moth wings carry
their colour to the body with an inked outline (the cream moth no
longer vanishes against a lit lamp), and moths sharing a cell fan
wider with a height stagger. Lit lamps pool warm light on the flags.
The bat's patrol cells are pulsing lilac rings; breeze rows lay flat
double-chevron arrows pointing downwind. A lilac rim light lifts
everything off the indigo, the glasshouse windows glow amber, the
menu fits the whole round on one pane at desktop heights, and
portrait framing finally fills the screen with the garden.

## v0.4.0 — The Garden Stirs (M4 depth systems, 2026-12-16)

The three sealed systems wake, one at a time, then combined.
Gardens 1–6 keep the “?” chips; from Garden 7 the chips tell the
truth about the garden you are in.

- **Breeze (Garden 7):** the marked aqua row blows sideways on named
  turns, after each moth's Flutter step. Chevrons drift the way it
  blows and the row brightens before a breeze turn; the chip names
  the turns. Ride it for a free cell, or be clear of the row.
- **Bat (Garden 8):** a plum-dark patrol with scalloped wings and
  amber eyes works the lilac dots, one cell each turn, and startles
  any moth that lands on it back to where it began. It hovers over
  next turn's cell, so timing is a decision, never a surprise.
- **Pollen & nectar:** spare turns on a win bank pollen in a purse
  that carries between gardens. Hush the bat for one Flutter (2,
  key H) or borrow a turn before moonset (3, key T). Pars are
  certified without rescues; a borrowed turn never re-banks itself
  or inflates the score. Every refusal — no bat, already hushed,
  empty purse — is named and free.
- **Combined (Gardens 9–12):** breeze rows blow straight through
  bat patrols, so the wind can carry a moth clear of the bat or
  into it. Act III is renamed The Stirring Rows. New pars
  7/11/8/9/9/11 for Gardens 7–12, solver-certified through the real
  rules; ablation gates prove each system moves optimal play
  (Garden 10 is pure interaction: either system alone is easier
  than both together). Random/all-on/single-lamp bots still fail
  every garden.
- **Causal animation:** a moth's turn now plays segment by segment —
  Flutter step, breeze ride (aqua trail), bat scare back — so the
  whole chain reads in the world, in order.

## v0.3.0 — Wings & Lamplight (M3 feel & juice, 2026-12-16)

The core verb gets its game-feel pass; no sim rules changed, pars
and bot gates untouched.

- **Lamp flare anticipation/settle:** toggling fires an expanding
  silver pulse ring, the globe overshoots and settles, the lamp
  button pops, and each lamp chimes its own pentatonic note so the
  ear knows which lamp flared.
- **Flight:** moths crouch before launch, arc with banking into
  turns and pitch, wings beat fast–glide–flare across the arc, and
  a pollen-dust trail marks the path. Landing squash on arrival.
  Idle moths face their nearest lit lamp; moths sharing a cell fan
  out instead of merging over the flower.
- **Named poses:** wrong-colour flowers make the moth dart in and
  recoil while the bloom flinches shut; basking hops in lamplight
  with amber sparkle; hedge-shadow sinks the moth low with folded
  wings. Each carries a small world pop plus its toast.
- **Bloom burst:** delivery expands a colour ring, petals overshoot
  open, and the win panel waits for the burst instead of hiding the
  settled garden. Flower colour domes and soil rings enlarged.
- **Moonset pressure:** the HUD moon (and the Flutter button's moon)
  thins to a crescent as turns spend, the count pulses inside three
  turns, the vignette deepens, moonlight dims, and a low silver tick
  sounds. Projected score replaces the dead 0-until-win readout.
- **Legibility plumbing:** multi-event toasts queue one line at a
  time (deliveries first) with reading-time scaling; denials get a
  rose toast, a Flutter-button shake and a vignette flash; key 4 in
  a 3-lamp garden is now a named denial; inputs pressed mid-flight
  are buffered and fire on landing; the hint no longer duplicates
  the garden card on desktop.
- **Audio mix:** bus compression, ambience lift as lamps light and
  moths settle, delivery arpeggios that climb as the garden fills.
- **Camera:** per-garden framing (tall courts get headroom, portrait
  centres) with a one-second entry dolly.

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
