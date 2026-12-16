// Moth & Moonflower v1.0.0 — pure simulation. No DOM, no canvas,
// no Math.random: the same lamps always draw the same moths.
//
// One readable verb: toggle a garden lamp. Toggling a lamp lit or
// dark is FREE (tap it, keys 1-4, arrows + Enter). Pressing
// Flutter (Space) moves every undelivered moth ONE cell toward
// its nearest lit lamp and costs ONE turn. Win: every moth
// settles on its matching-colour moonflower within the budget.
//
// Movement rules (deterministic, documented for the player):
//   * A moth seeks the nearest lit lamp by Manhattan distance;
//     ties go to the lowest-numbered lamp.
//   * It steps to the neighbouring cell that brings it closest
//     to that lamp; step ties break east, then north, then
//     south, then west (the garden's eastward bias).
//   * Hedges are never entered. If the direct step is hedged the
//     moth slides to the next-best closer step; if no step brings
//     it closer it stays put, in hedge shadow.
//   * A moth already on its lamp's cell basks and stays.
//   * Landing on its matching moonflower delivers it. The best
//     step onto a wrong-colour flower is refused by name — the
//     moth shies away and stays put (the turn is still spent).
//   * Moths do not block each other and may share a cell.
// Denials cost nothing and name their reason: toggling an unknown
// lamp, acting after the round closes, Flutter with no lamp lit.
// No oracle: the UI shows which lamps are lit and every moth and
// flower colour — never which toggles to make.
//
// Depth systems (seeded at M1, bound at M4 from Garden 7 — one at
// a time, then combined; Gardens 1-6 keep the sealed "?" chips):
//   (a) Breeze rows — on named turns, moths standing in a marked
//       row are pushed one cell sideways after their Flutter step.
//   (b) Bat patrol — a bat sits on a patrol cell that moves each
//       turn; a moth that enters the bat's cell (by step or by
//       breeze) is scared back to where it began the turn.
//   (c) Pollen & nectar — spare turns on a win bank as pollen;
//       pollen buys a hushed bat for one Flutter, or one extra
//       turn before moonset.
// They interact when bound: a breeze can push a moth clear of the
// bat or straight into it, waiting out the bat costs the turns
// pollen prices, and rescues are bought with earlier speed.

export const VERSION = '1.0.0';

export const COLOURS = {
  cream: { name: 'cream', hex: '#f3e5c3' },
  rose:  { name: 'rose',  hex: '#e58aa5' },
  lilac: { name: 'lilac', hex: '#b79ce0' },
  aqua:  { name: 'aqua',  hex: '#7fd1c8' },
};

// Step tie-break order: east, north, south, west.
const DIRS = [
  { dx: 1, dy: 0, name: 'east' },
  { dx: 0, dy: -1, name: 'north' },
  { dx: 0, dy: 1, name: 'south' },
  { dx: -1, dy: 0, name: 'west' },
];

const manhattan = (ax, ay, bx, by) => Math.abs(ax - bx) + Math.abs(ay - by);
const key = (x, y) => x + ',' + y;

// Levels. Grid cells: x east, y south. Pars are TURNS (Flutter
// presses), certified in tests by the exact solver below searching
// through applyToggle/applyFlutter themselves. Budget = par + 3.
// systems: null in Gardens 1-6 (sealed); from Garden 7 the breeze,
// bat and pollen purse stir awake one at a time, then combined.
// Pars are certified WITHOUT pollen rescues — nectar is a rescue
// bought with earlier speed, never a requirement. Lamp order is
// the key number (1-based in the UI).
export const LEVELS = [
  {
    id: 1, name: 'First Bloom', act: 'The Moonlit Garden', par: 9,
    w: 9, h: 5,
    hint: 'Toggle a lamp lit, then Flutter — every moth seeks the nearest lit lamp. Only its own colour of moonflower will settle it.',
    lamps: [
      { id: 'west', name: 'West Gate lamp', x: 0, y: 3 },
      { id: 'east', name: 'East Arch lamp', x: 8, y: 1 },
      { id: 'north', name: 'North Trellis lamp', x: 4, y: 0 },
    ],
    hedges: [[4, 2], [2, 4], [6, 4], [0, 0], [8, 4]],
    moths: [
      { colour: 'cream', name: 'Pale', x: 1, y: 1 },
      { colour: 'rose', name: 'Rosalind', x: 7, y: 3 },
    ],
    flowers: [
      { colour: 'cream', x: 5, y: 1 },
      { colour: 'rose', x: 5, y: 3 },
    ],
    systems: null,
  },
  {
    id: 2, name: 'The Hedge Bays', act: 'The Moonlit Garden', par: 10,
    w: 9, h: 6,
    hint: 'A moth with no closer step waits in hedge shadow. Parked moths are patient — light for the ones who can answer.',
    lamps: [
      { id: 'west', name: 'West Gate lamp', x: 0, y: 3 },
      { id: 'east', name: 'East Arch lamp', x: 8, y: 0 },
      { id: 'north', name: 'North Trellis lamp', x: 4, y: 0 },
    ],
    hedges: [[8, 2], [8, 4], [7, 4], [6, 4], [5, 4], [4, 4], [3, 4],
      [3, 1], [3, 2], [5, 2]],
    moths: [
      { colour: 'cream', name: 'Pale', x: 0, y: 0 },
      { colour: 'rose', name: 'Rosalind', x: 8, y: 3 },
      { colour: 'lilac', name: 'Vesper', x: 8, y: 5 },
    ],
    flowers: [
      { colour: 'cream', x: 6, y: 0 },
      { colour: 'rose', x: 3, y: 3 },
      { colour: 'lilac', x: 3, y: 5 },
    ],
    systems: null,
  },
  {
    id: 3, name: 'Four Lamps, One Moon', act: 'The Moonlit Garden', par: 6,
    w: 9, h: 6,
    hint: 'Two lit lamps can shepherd two moths at once — each moth answers its nearest. Darken a lamp to set a moth free.',
    lamps: [
      { id: 'west', name: 'West Gate lamp', x: 0, y: 4 },
      { id: 'east', name: 'East Arch lamp', x: 8, y: 2 },
      { id: 'north', name: 'North Trellis lamp', x: 4, y: 0 },
      { id: 'south', name: 'South Pond lamp', x: 4, y: 5 },
    ],
    hedges: [[4, 2], [2, 4], [6, 5], [1, 5]],
    moths: [
      { colour: 'cream', name: 'Pale', x: 2, y: 1 },
      { colour: 'lilac', name: 'Vesper', x: 2, y: 3 },
      { colour: 'rose', name: 'Rosalind', x: 7, y: 4 },
    ],
    flowers: [
      { colour: 'cream', x: 6, y: 1 },
      { colour: 'lilac', x: 6, y: 3 },
      { colour: 'rose', x: 4, y: 4 },
    ],
    systems: null,
  },
  // ---- Act II: The Glasshouse Rows (aqua joins; brake, bays) ----
  {
    id: 4, name: 'The Aqua Crossing', act: 'The Glasshouse Rows', par: 8,
    w: 9, h: 5,
    hint: 'Undine, the aqua moth, joins the round. Moths may cross paths freely — only flowers care about colour.',
    lamps: [
      { id: 'west', name: 'West Gate lamp', x: 0, y: 2 },
      { id: 'east', name: 'East Arch lamp', x: 8, y: 2 },
      { id: 'north', name: 'North Trellis lamp', x: 4, y: 0 },
    ],
    hedges: [[1, 4], [0, 0], [8, 4]],
    moths: [
      { colour: 'aqua', name: 'Undine', x: 2, y: 1 },
      { colour: 'cream', name: 'Pale', x: 7, y: 3 },
      { colour: 'rose', name: 'Rosalind', x: 4, y: 4 },
    ],
    flowers: [
      { colour: 'aqua', x: 6, y: 1 },
      { colour: 'cream', x: 4, y: 2 },
      { colour: 'rose', x: 6, y: 4 },
    ],
    systems: null,
  },
  {
    id: 5, name: 'The Wrong Colour Brake', act: 'The Glasshouse Rows', par: 9,
    w: 9, h: 6,
    hint: 'A moth shies from the wrong colour and stays put. A shy moth is a parked moth — use the brake.',
    lamps: [
      { id: 'west', name: 'West Gate lamp', x: 0, y: 2 },
      { id: 'east', name: 'East Arch lamp', x: 8, y: 2 },
      { id: 'north', name: 'North Trellis lamp', x: 4, y: 0 },
      { id: 'south', name: 'South Pond lamp', x: 4, y: 5 },
    ],
    hedges: [[2, 0], [6, 5], [0, 5]],
    moths: [
      { colour: 'cream', name: 'Pale', x: 1, y: 2 },
      { colour: 'lilac', name: 'Vesper', x: 5, y: 2 },
      { colour: 'aqua', name: 'Undine', x: 2, y: 4 },
    ],
    flowers: [
      { colour: 'cream', x: 6, y: 2 },
      { colour: 'lilac', x: 1, y: 2 },
      { colour: 'aqua', x: 7, y: 4 },
    ],
    systems: null,
  },
  {
    id: 6, name: 'Four Wings at Dusk', act: 'The Glasshouse Rows', par: 12,
    w: 10, h: 6,
    hint: 'Four moths, three lamps in sequence — and every shortcut lamp captures someone.',
    lamps: [
      { id: 'west', name: 'West Gate lamp', x: 0, y: 3 },
      { id: 'east', name: 'East Arch lamp', x: 9, y: 3 },
      { id: 'north', name: 'North Trellis lamp', x: 7, y: 0 },
      { id: 'south', name: 'South Pond lamp', x: 9, y: 5 },
    ],
    hedges: [[7, 5], [6, 4], [0, 0], [9, 0]],
    moths: [
      { colour: 'cream', name: 'Pale', x: 1, y: 1 },
      { colour: 'aqua', name: 'Undine', x: 1, y: 4 },
      { colour: 'rose', name: 'Rosalind', x: 9, y: 3 },
      { colour: 'lilac', name: 'Vesper', x: 6, y: 5 },
    ],
    flowers: [
      { colour: 'cream', x: 8, y: 1 },
      { colour: 'aqua', x: 4, y: 3 },
      { colour: 'rose', x: 8, y: 3 },
      { colour: 'lilac', x: 7, y: 2 },
    ],
    systems: null,
  },
  // ---- Act III: The Stirring Rows (breeze, then bat, then both) ----
  {
    id: 7, name: 'The Crossing Bells', act: 'The Stirring Rows', par: 7,
    w: 9, h: 6,
    hint: 'The breeze wakes: on turns 2, 5 and 8 it pushes every moth in the marked row one cell east, after its Flutter step. Ride it, or be clear of the row. Spare turns now bank pollen.',
    lamps: [
      { id: 'west', name: 'West Gate lamp', x: 0, y: 2 },
      { id: 'east', name: 'East Arch lamp', x: 8, y: 2 },
      { id: 'south', name: 'South Pond lamp', x: 4, y: 5 },
    ],
    hedges: [[4, 0], [0, 5], [8, 5]],
    moths: [
      { colour: 'lilac', name: 'Vesper', x: 2, y: 4 },
      { colour: 'cream', name: 'Pale', x: 7, y: 1 },
      { colour: 'rose', name: 'Rosalind', x: 4, y: 1 },
    ],
    flowers: [
      { colour: 'lilac', x: 6, y: 4 },
      { colour: 'cream', x: 4, y: 2 },
      { colour: 'rose', x: 6, y: 1 },
    ],
    systems: { breeze: { rows: [{ y: 4, dx: 1, turns: [2, 5, 8] }] }, pollen: true },
  },
  {
    id: 8, name: 'The Hedge Wall', act: 'The Stirring Rows', par: 11,
    w: 10, h: 6,
    hint: 'Something roosts in the eaves: a bat patrols the marked cells, one step each turn, and startles any moth that lands on it back to where it began. Time your crossing — or hush it with pollen (H).',
    lamps: [
      { id: 'west', name: 'West Gate lamp', x: 0, y: 3 },
      { id: 'east', name: 'East Arch lamp', x: 9, y: 3 },
      { id: 'north', name: 'North Trellis lamp', x: 5, y: 0 },
      { id: 'south', name: 'South Pond lamp', x: 5, y: 5 },
    ],
    hedges: [[5, 1], [5, 2], [5, 3], [5, 4], [6, 5], [7, 4]],
    moths: [
      { colour: 'cream', name: 'Pale', x: 3, y: 3 },
      { colour: 'rose', name: 'Rosalind', x: 7, y: 3 },
      { colour: 'aqua', name: 'Undine', x: 7, y: 5 },
    ],
    flowers: [
      { colour: 'cream', x: 8, y: 0 },
      { colour: 'rose', x: 7, y: 1 },
      { colour: 'aqua', x: 6, y: 3 },
    ],
    systems: { bat: { patrol: [[6, 3], [7, 3], [8, 3], [7, 3]] }, pollen: true },
  },
  {
    id: 9, name: 'Two Lamps Burning', act: 'The Stirring Rows', par: 8,
    w: 9, h: 6,
    hint: 'Breeze and bat together: the marked row blows west on turns 3, 6 and 9, straight through the bat\'s patrol. The breeze can carry a moth clear of the bat — or into it.',
    lamps: [
      { id: 'east', name: 'East Arch lamp', x: 8, y: 2 },
      { id: 'orangery', name: 'Orangery lamp', x: 0, y: 0 },
      { id: 'west', name: 'West Gate lamp', x: 0, y: 3 },
      { id: 'south', name: 'South Pond lamp', x: 7, y: 5 },
    ],
    hedges: [[5, 5], [4, 4], [3, 2], [6, 0]],
    moths: [
      { colour: 'cream', name: 'Pale', x: 4, y: 1 },
      { colour: 'lilac', name: 'Vesper', x: 1, y: 4 },
      { colour: 'rose', name: 'Rosalind', x: 8, y: 4 },
      { colour: 'aqua', name: 'Undine', x: 4, y: 5 },
    ],
    flowers: [
      { colour: 'cream', x: 8, y: 1 },
      { colour: 'lilac', x: 1, y: 1 },
      { colour: 'rose', x: 2, y: 3 },
      { colour: 'aqua', x: 3, y: 4 },
    ],
    systems: {
      breeze: { rows: [{ y: 3, dx: -1, turns: [3, 6, 9] }] },
      bat: { patrol: [[2, 3], [3, 3], [4, 3], [3, 3]] }, pollen: true,
    },
  },
  // ---- Act IV: The Last Moon (court, temptation, moonset) ----
  {
    id: 10, name: 'The Fountain Court', act: 'The Last Moon', par: 9,
    w: 6, h: 9,
    hint: 'The fountain court is tall: the breeze runs east across it on turns 3, 6 and 9 while the bat works the east steps. Either alone is kind — together they conspire.',
    lamps: [
      { id: 'north', name: 'Fountain lamp', x: 1, y: 0 },
      { id: 'south', name: 'South Pond lamp', x: 3, y: 8 },
      { id: 'east', name: 'East Arch lamp', x: 5, y: 4 },
      { id: 'west', name: 'West Gate lamp', x: 0, y: 4 },
    ],
    hedges: [[5, 0], [0, 8], [5, 8]],
    moths: [
      { colour: 'aqua', name: 'Undine', x: 1, y: 6 },
      { colour: 'cream', name: 'Pale', x: 4, y: 1 },
      { colour: 'rose', name: 'Rosalind', x: 4, y: 4 },
    ],
    flowers: [
      { colour: 'aqua', x: 1, y: 2 },
      { colour: 'cream', x: 3, y: 3 },
      { colour: 'rose', x: 4, y: 2 },
    ],
    systems: {
      breeze: { rows: [{ y: 3, dx: 1, turns: [3, 6, 9] }] },
      bat: { patrol: [[4, 3], [4, 4], [4, 5], [4, 4]] }, pollen: true,
    },
  },
  {
    id: 11, name: 'The Tempting Lamp', act: 'The Last Moon', par: 9,
    w: 10, h: 6,
    hint: 'The fountain lamp is nearest to everyone — and right for no one. Keep temptation dark, and let the westward breeze on turns 3, 6 and 9 do the carrying instead.',
    lamps: [
      { id: 'west', name: 'West Gate lamp', x: 0, y: 3 },
      { id: 'east', name: 'East Arch lamp', x: 9, y: 3 },
      { id: 'north', name: 'North Trellis lamp', x: 5, y: 0 },
      { id: 'fountain', name: 'Fountain lamp', x: 5, y: 3 },
    ],
    hedges: [[0, 0], [9, 0], [0, 5], [9, 5]],
    moths: [
      { colour: 'cream', name: 'Pale', x: 3, y: 1 },
      { colour: 'aqua', name: 'Undine', x: 4, y: 5 },
      { colour: 'lilac', name: 'Vesper', x: 5, y: 5 },
      { colour: 'rose', name: 'Rosalind', x: 8, y: 4 },
    ],
    flowers: [
      { colour: 'cream', x: 7, y: 1 },
      { colour: 'aqua', x: 7, y: 5 },
      { colour: 'lilac', x: 5, y: 2 },
      { colour: 'rose', x: 3, y: 3 },
    ],
    systems: {
      breeze: { rows: [{ y: 3, dx: -1, turns: [3, 6, 9] }] },
      bat: { patrol: [[4, 3], [5, 3], [6, 3], [5, 3]] }, pollen: true,
    },
  },
  {
    id: 12, name: 'Moonset', act: 'The Last Moon', par: 11,
    w: 11, h: 6,
    hint: 'Four moths, every trick you know — lamps, hedges, breeze, bat and a purse of pollen — one moon. Settle the whole round before moonset.',
    lamps: [
      { id: 'west', name: 'West Gate lamp', x: 0, y: 3 },
      { id: 'east', name: 'East Arch lamp', x: 10, y: 3 },
      { id: 'north', name: 'North Trellis lamp', x: 6, y: 0 },
    ],
    hedges: [[0, 0], [10, 0], [0, 5], [10, 5], [2, 2], [8, 4]],
    moths: [
      { colour: 'cream', name: 'Pale', x: 3, y: 1 },
      { colour: 'aqua', name: 'Undine', x: 4, y: 5 },
      { colour: 'lilac', name: 'Vesper', x: 6, y: 5 },
      { colour: 'rose', name: 'Rosalind', x: 9, y: 4 },
    ],
    flowers: [
      { colour: 'cream', x: 8, y: 1 },
      { colour: 'aqua', x: 8, y: 5 },
      { colour: 'lilac', x: 6, y: 2 },
      { colour: 'rose', x: 3, y: 3 },
    ],
    systems: {
      breeze: { rows: [{ y: 3, dx: -1, turns: [3, 6, 9, 12] }] },
      bat: { patrol: [[4, 3], [5, 3], [6, 3], [5, 3]] }, pollen: true,
    },
  },
];
for (const l of LEVELS) l.budget = l.par + 3;

export function levelById(id) {
  return LEVELS.find((l) => l.id === id) || null;
}

export function createState(level, opts = {}) {
  return {
    levelId: level.id,
    turns: 0,
    toggles: 0,
    lamps: level.lamps.map(() => false),
    moths: level.moths.map((m) => ({
      colour: m.colour, name: m.name, x: m.x, y: m.y, delivered: false,
    })),
    status: 'playing', // 'playing' | 'won' | 'lost'
    pollen: opts.pollen || 0,
    pollenBanked: 0,
    hushed: false,
    budgetBonus: 0,
  };
}

export function cloneState(st) {
  return {
    ...st,
    lamps: st.lamps.slice(),
    moths: st.moths.map((m) => ({ ...m })),
  };
}

export function budgetOf(level, st) {
  return level.budget + (st ? st.budgetBonus : 0);
}

function hedgeSet(level) {
  if (!level._hedges) level._hedges = new Set(level.hedges.map(([x, y]) => key(x, y)));
  return level._hedges;
}

export function flowerAt(level, x, y) {
  return level.flowers.find((f) => f.x === x && f.y === y) || null;
}

// Which lamp a moth at (x,y) seeks under a lit-mask, or -1.
export function targetLamp(level, litMask, x, y) {
  let best = -1; let bestD = Infinity;
  level.lamps.forEach((lamp, i) => {
    if (!litMask[i]) return;
    const d = manhattan(x, y, lamp.x, lamp.y);
    if (d < bestD) { bestD = d; best = i; }
  });
  return best;
}

// Bat cell on a given 1-based Flutter turn, or null when unbound.
export function batAt(level, turn) {
  const bat = level.systems && level.systems.bat;
  if (!bat || !bat.patrol.length) return null;
  const [x, y] = bat.patrol[(turn - 1) % bat.patrol.length];
  return { x, y };
}

// Breeze rows active on a given 1-based Flutter turn.
export function breezeOn(level, turn) {
  const breeze = level.systems && level.systems.breeze;
  if (!breeze) return [];
  return breeze.rows.filter((r) => r.turns.includes(turn));
}

function denial(reason, message) {
  return { ok: false, reason, message, events: [] };
}

export function applyToggle(level, st, lampId) {
  if (st.status !== 'playing') {
    return denial('round-closed', 'The round is closed — restage (R) to garden again.');
  }
  const i = level.lamps.findIndex((l) => l.id === lampId);
  if (i < 0) {
    return denial('unknown-lamp', `There is no lamp called “${lampId}” in this garden.`);
  }
  st.lamps[i] = !st.lamps[i];
  st.toggles++;
  const lamp = level.lamps[i];
  return {
    ok: true,
    events: [{
      type: st.lamps[i] ? 'lamp-lit' : 'lamp-dark',
      lamp: lamp.id, lampIndex: i,
      message: st.lamps[i] ? `${lamp.name} flares lit.` : `${lamp.name} goes dark.`,
    }],
  };
}

// One moth's step toward its target lamp. Mutates the moth,
// appends events. Returns nothing.
function stepMoth(level, st, moth, events) {
  const ti = targetLamp(level, st.lamps, moth.x, moth.y);
  const lamp = level.lamps[ti];
  const from = { x: moth.x, y: moth.y };
  if (moth.x === lamp.x && moth.y === lamp.y) {
    events.push({ type: 'bask', moth: moth.name, colour: moth.colour, from,
      message: `${moth.name} basks at the ${lamp.name}.` });
    return;
  }
  const curD = manhattan(moth.x, moth.y, lamp.x, lamp.y);
  const hedges = hedgeSet(level);
  let best = null;
  for (const d of DIRS) {
    const nx = moth.x + d.dx; const ny = moth.y + d.dy;
    if (nx < 0 || ny < 0 || nx >= level.w || ny >= level.h) continue;
    if (hedges.has(key(nx, ny))) continue;
    const nd = manhattan(nx, ny, lamp.x, lamp.y);
    if (nd >= curD) continue;
    if (!best || nd < best.nd) best = { nx, ny, nd, dir: d.name };
  }
  if (!best) {
    events.push({ type: 'shadow', moth: moth.name, colour: moth.colour, from,
      message: `${moth.name} waits in hedge shadow — no step brings it closer to the ${lamp.name}.` });
    return;
  }
  const flower = flowerAt(level, best.nx, best.ny);
  if (flower && flower.colour !== moth.colour) {
    events.push({ type: 'wrong-flower', moth: moth.name, colour: moth.colour,
      flowerColour: flower.colour, from, at: { x: best.nx, y: best.ny },
      message: `${moth.name} shies from the ${COLOURS[flower.colour].name} moonflower — not its colour — and stays put.` });
    return;
  }
  moth.x = best.nx; moth.y = best.ny;
  if (flower && flower.colour === moth.colour) {
    moth.delivered = true;
    events.push({ type: 'delivered', moth: moth.name, colour: moth.colour,
      from, to: { x: moth.x, y: moth.y },
      message: `${moth.name} settles on the ${COLOURS[moth.colour].name} moonflower as it blooms.` });
  } else {
    events.push({ type: 'step', moth: moth.name, colour: moth.colour,
      from, to: { x: moth.x, y: moth.y }, dir: best.dir,
      message: `${moth.name} flutters ${best.dir} toward the ${lamp.name}.` });
  }
}

export function applyFlutter(level, st) {
  if (st.status !== 'playing') {
    return denial('round-closed', 'The round is closed — restage (R) to garden again.');
  }
  if (!st.lamps.some(Boolean)) {
    return denial('no-lamp-lit', 'No lamp is lit — the moths have nothing to seek. Toggle a lamp first.');
  }
  st.turns++;
  const events = [];
  const starts = st.moths.map((m) => ({ x: m.x, y: m.y }));
  for (const moth of st.moths) {
    if (!moth.delivered) stepMoth(level, st, moth, events);
  }
  // Breeze: push moths standing in a marked row sideways.
  const hedges = hedgeSet(level);
  for (const row of breezeOn(level, st.turns)) {
    st.moths.forEach((moth) => {
      if (moth.delivered || moth.y !== row.y) return;
      const nx = moth.x + row.dx;
      const from = { x: moth.x, y: moth.y };
      if (nx < 0 || nx >= level.w || hedges.has(key(nx, moth.y))) {
        events.push({ type: 'breeze-blocked', moth: moth.name, colour: moth.colour, from,
          message: `The breeze presses ${moth.name} against the hedge.` });
        return;
      }
      const flower = flowerAt(level, nx, moth.y);
      if (flower && flower.colour !== moth.colour) {
        events.push({ type: 'wrong-flower', moth: moth.name, colour: moth.colour,
          flowerColour: flower.colour, from, at: { x: nx, y: moth.y },
          message: `The breeze carries ${moth.name} toward the ${COLOURS[flower.colour].name} moonflower — it shies away and holds its place.` });
        return;
      }
      moth.x = nx;
      if (flower && flower.colour === moth.colour) {
        moth.delivered = true;
        events.push({ type: 'delivered', moth: moth.name, colour: moth.colour,
          from, to: { x: moth.x, y: moth.y }, via: 'breeze',
          message: `The breeze sets ${moth.name} down on the ${COLOURS[moth.colour].name} moonflower.` });
      } else {
        events.push({ type: 'breeze', moth: moth.name, colour: moth.colour,
          from, to: { x: moth.x, y: moth.y },
          message: `The breeze pushes ${moth.name} ${row.dx > 0 ? 'east' : 'west'}.` });
      }
    });
  }
  // Bat: entering the bat's cell scares a moth back to where
  // it began the turn, unless the bat is hushed this Flutter.
  const bat = batAt(level, st.turns);
  if (bat && st.hushed) {
    events.push({ type: 'bat-hushed', message: 'The hushed bat only blinks as the moths pass.' });
  } else if (bat) {
    st.moths.forEach((moth, i) => {
      if (moth.delivered) return;
      if (moth.x === bat.x && moth.y === bat.y) {
        const from = { x: moth.x, y: moth.y };
        moth.x = starts[i].x; moth.y = starts[i].y;
        events.push({ type: 'bat-scare', moth: moth.name, colour: moth.colour,
          from, to: { x: moth.x, y: moth.y },
          message: `The bat startles ${moth.name} back to where it began.` });
      }
    });
  }
  st.hushed = false;
  if (st.moths.every((m) => m.delivered)) {
    st.status = 'won';
    // Spare is measured against the garden's own budget, never the
    // nectar-extended one: a borrowed turn rescues the round, it
    // does not inflate the score or re-bank itself as pollen.
    const spare = level.budget - st.turns;
    if (level.systems && level.systems.pollen) {
      st.pollenBanked = Math.max(0, spare);
      st.pollen += st.pollenBanked;
    }
    events.push({ type: 'won', spare,
      message: spare > 0
        ? `Every moth settled, ${spare} turn${spare === 1 ? '' : 's'} before moonset.`
        : spare === 0
          ? 'Every moth settled as the moon set.'
          : 'Every moth settled on nectar\'s borrowed turn.' });
  } else if (st.turns >= budgetOf(level, st)) {
    st.status = 'lost';
    events.push({ type: 'lost',
      message: 'Moonset — the unsettled moths drift home in the dark.' });
  }
  return { ok: true, events };
}

// Pollen & nectar: spend banked pollen on a rescue.
export const POLLEN_COSTS = { hush: 2, turn: 3 };

export function spendPollen(level, st, kind) {
  if (st.status !== 'playing') {
    return denial('round-closed', 'The round is closed — restage (R) to garden again.');
  }
  if (!(kind in POLLEN_COSTS)) {
    return denial('unknown-rescue', `There is no rescue called “${kind}”.`);
  }
  if (!level.systems || !level.systems.pollen) {
    return denial('pollen-sealed', 'The pollen purse is sealed in this garden — for now.');
  }
  if (kind === 'hush' && !(level.systems && level.systems.bat)) {
    return denial('no-bat', 'No bat patrols this garden — there is nothing to hush.');
  }
  if (kind === 'hush' && st.hushed) {
    return denial('already-hushed', 'The bat is already hushed for the next Flutter.');
  }
  const cost = POLLEN_COSTS[kind];
  if (st.pollen < cost) {
    return denial('pollen-short',
      `That rescue costs ${cost} pollen; the purse holds ${st.pollen}.`);
  }
  st.pollen -= cost;
  if (kind === 'hush') {
    st.hushed = true;
    return { ok: true, events: [{ type: 'pollen-hush',
      message: 'Nectar hushes the bat for the next Flutter.' }] };
  }
  st.budgetBonus++;
  return { ok: true, events: [{ type: 'pollen-turn',
    message: 'Nectar buys one more turn before moonset.' }] };
}

export function scoreFor(level, st) {
  if (st.status !== 'won') return 0;
  const spare = level.budget - st.turns;
  return Math.max(100, 1000 + spare * 150 - st.toggles * 5);
}

export function rankFor(level, turns) {
  if (turns <= level.par) return 'S';
  if (turns <= level.par + 2) return 'A';
  return 'B';
}

// Exact solver: breadth-first over moth positions (+delivered
// flags, +turn/hushed when depth systems are bound, since breeze
// and bat timing depend on the turn number). Each turn it
// enumerates every non-empty lamp subset and applies it through
// applyToggle + applyFlutter themselves, so denials and depth
// rules bind the search. Turn-optimal; among shortest lines it
// keeps the toggle-leanest found. Returns the line as
// [{lamps:[lit lamp ids], toggles:[lamp ids to toggle]}] or null.
export function solve(level, opts = {}) {
  const start = createState(level, opts);
  const depthBound = !!(level.systems && (level.systems.breeze || level.systems.bat));
  const stateKey = (st) =>
    st.moths.map((m) => `${m.x},${m.y},${m.delivered ? 1 : 0}`).join(';')
    + (depthBound ? `|t${st.turns}|h${st.hushed ? 1 : 0}` : '');
  const subsets = [];
  for (let mask = 1; mask < (1 << level.lamps.length); mask++) {
    subsets.push(level.lamps.map((_, i) => !!(mask & (1 << i))));
  }
  let frontier = [{ st: start, line: [] }];
  const seen = new Set([stateKey(start)]);
  while (frontier.length) {
    const next = new Map();
    let bestWin = null;
    for (const node of frontier) {
      for (const subset of subsets) {
        const st = cloneState(node.st);
        const toggles = [];
        subset.forEach((lit, i) => {
          if (st.lamps[i] !== lit) {
            applyToggle(level, st, level.lamps[i].id);
            toggles.push(level.lamps[i].id);
          }
        });
        const r = applyFlutter(level, st);
        if (!r.ok || st.status === 'lost') continue;
        const line = [...node.line, {
          lamps: level.lamps.filter((_, i) => subset[i]).map((l) => l.id),
          toggles,
        }];
        if (st.status === 'won') {
          if (!bestWin || st.toggles < bestWin.st.toggles) bestWin = { st, line };
          continue;
        }
        const k = stateKey(st);
        if (seen.has(k)) continue;
        const prev = next.get(k);
        if (!prev || st.toggles < prev.st.toggles) next.set(k, { st, line });
      }
    }
    if (bestWin) return bestWin.line;
    for (const k of next.keys()) seen.add(k);
    frontier = [...next.values()];
  }
  return null;
}
