// Moth & Moonflower v1.0.0 — bot gates. The solver line must win
// every garden at par; random (seeded, toggle + flutter), all-lamps
// -on flutter-spam, same-toggle-repeat, single-lamp spam and
// no-input bots must fail every garden. Toggles are free, so
// gardens are built so blundering is dear: a wrong lamp captures
// moths outright, and several lamp states must be right in sequence.
// M4 ablation gates: removing a bound system must change the
// solver's par (or, Garden 11's bat, appear in the optimal line),
// proving breeze/bat/pollen decisions are load-bearing, and a
// pollen rescue must convert a scare / a moonset loss.
// Run: node tests/bot.js
import {
  LEVELS, createState, applyToggle, applyFlutter, spendPollen, solve,
} from '../physics.js';

let passed = 0; let failed = 0;
function check(name, cond, extra) {
  if (cond) { passed++; console.log('  PASS ' + name); }
  else { failed++; console.error('  FAIL ' + name + (extra !== undefined ? ' — ' + extra : '')); }
}
function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
}

for (const lv of LEVELS) {
  // Solver wins at par.
  {
    const st = createState(lv);
    const line = solve(lv);
    check(`garden ${lv.id}: solver finds a line`, Array.isArray(line));
    let legal = true;
    for (const step of line) {
      for (const id of step.toggles) if (!applyToggle(lv, st, id).ok) legal = false;
      if (!applyFlutter(lv, st).ok) legal = false;
    }
    check(`garden ${lv.id}: solver wins at par ${lv.par}`,
      legal && st.status === 'won' && st.turns === lv.par,
      `${st.status} in ${st.turns}`);
    console.log(`  garden ${lv.id} solver: ${st.turns} turns, ${st.toggles} toggles, `
      + `line ${line.map((s) => s.lamps.join('+')).join(' → ')}`);
  }
  // Random bot: uniform over toggle-a-lamp + flutter, 500 seeded
  // trials. Denials are free, so cap iterations.
  {
    let wins = 0;
    const rand = rng(20261216 + lv.id);
    for (let t = 0; t < 500; t++) {
      const st = createState(lv);
      let guard = 0;
      while (st.status === 'playing' && guard++ < 300) {
        const a = Math.floor(rand() * (lv.lamps.length + 1));
        if (a === lv.lamps.length) applyFlutter(lv, st);
        else applyToggle(lv, st, lv.lamps[a].id);
      }
      if (st.status === 'won') wins++;
    }
    check(`garden ${lv.id}: random bot 0/500`, wins === 0, wins);
  }
  // All-lamps-on flutter-spam.
  {
    const st = createState(lv);
    lv.lamps.forEach((l) => applyToggle(lv, st, l.id));
    while (st.status === 'playing') applyFlutter(lv, st);
    check(`garden ${lv.id}: all-lamps-on spam fails`, st.status === 'lost', st.status);
  }
  // Same-toggle-repeat: toggle one lamp every turn, then flutter.
  {
    let wins = 0;
    for (const lamp of lv.lamps) {
      const st = createState(lv);
      let guard = 0;
      while (st.status === 'playing' && guard++ < 300) {
        applyToggle(lv, st, lamp.id);
        applyFlutter(lv, st);
      }
      if (st.status === 'won') wins++;
    }
    check(`garden ${lv.id}: same-toggle bots all fail`, wins === 0, wins);
  }
  // Single-lamp spam: light one lamp, flutter to moonset.
  {
    let wins = 0;
    for (const lamp of lv.lamps) {
      const st = createState(lv);
      applyToggle(lv, st, lamp.id);
      while (st.status === 'playing') applyFlutter(lv, st);
      if (st.status === 'won') wins++;
    }
    check(`garden ${lv.id}: single-lamp bots all fail`, wins === 0, wins);
  }
  // No-input: nothing settled, round still open; flutter denied.
  {
    const st = createState(lv);
    const r = applyFlutter(lv, st);
    check(`garden ${lv.id}: no-input never wins`,
      st.status === 'playing' && st.moths.every((m) => !m.delivered)
      && !r.ok && r.reason === 'no-lamp-lit');
  }
}

// --- M4 ablations: each bound system changes optimal play ---
{
  const ablated = (lv, drop) => {
    const c = structuredClone(lv);
    delete c._hedges;
    c.systems = { ...lv.systems, [drop]: undefined };
    c.budget = 40;
    const line = solve(c);
    return line ? line.length : null;
  };
  // [garden, system, expected ablated par] — breeze helps (par
  // rises without it), bat hinders (par falls without it).
  const cases = [
    [7, 'breeze', 8], [8, 'bat', 10],
    [9, 'breeze', 10], [9, 'bat', 7],
    [10, 'breeze', 8], [10, 'bat', 8], // either alone is easier: pure interaction
    [11, 'breeze', 11],
    [12, 'breeze', 13], [12, 'bat', 10],
  ];
  for (const [id, drop, want] of cases) {
    const lv = LEVELS[id - 1];
    const got = ablated(lv, drop);
    check(`garden ${id}: removing ${drop} moves par ${lv.par} -> ${want}`,
      got === want && got !== lv.par, got);
  }
  // Garden 11's bat: par-equal ablated, but the optimal line is
  // startled by it — the patrol still shapes the route taken.
  {
    const lv = LEVELS[10];
    const st = createState(lv);
    const evs = [];
    for (const step of solve(lv)) {
      step.toggles.forEach((t) => applyToggle(lv, st, t));
      evs.push(...applyFlutter(lv, st).events);
    }
    check('garden 11: optimal line rides the breeze and meets the bat',
      evs.filter((e) => e.type === 'breeze').length >= 2
      && evs.some((e) => e.type === 'bat-scare'));
  }
  // Pollen rescue converts an outcome in a real garden: Garden 8,
  // east lamp then west lamp startles Rosalind from (7,3) back to
  // (8,3); hushing the bat that turn lets her keep the cell.
  {
    const lv = LEVELS[7];
    const play = (hush) => {
      const st = createState(lv, { pollen: 2 });
      applyToggle(lv, st, 'east');
      applyFlutter(lv, st);
      if (hush) spendPollen(lv, st, 'hush');
      applyToggle(lv, st, 'east');
      applyToggle(lv, st, 'west');
      const evs = applyFlutter(lv, st).events;
      return { st, evs };
    };
    const plain = play(false);
    const hushed = play(true);
    const rose = (r) => r.st.moths.find((m) => m.name === 'Rosalind');
    check('bat scare costs Rosalind a cell in garden 8',
      plain.evs.some((e) => e.type === 'bat-scare')
      && rose(plain).x === 8 && rose(plain).y === 3);
    check('hush lets Rosalind keep the cell',
      !hushed.evs.some((e) => e.type === 'bat-scare')
      && rose(hushed).x === 7 && rose(hushed).y === 3
      && hushed.st.pollen === 0);
  }
}

console.log(`bot: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
