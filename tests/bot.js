// Moth & Moonflower v0.2.0 — bot gates. The solver line must win
// every garden at par; random (seeded, toggle + flutter), all-lamps
// -on flutter-spam, same-toggle-repeat, single-lamp spam and
// no-input bots must fail every garden. Toggles are free, so
// gardens are built so blundering is dear: a wrong lamp captures
// moths outright, and several lamp states must be right in sequence.
// Run: node tests/bot.js
import {
  LEVELS, createState, applyToggle, applyFlutter, solve,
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

console.log(`bot: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
