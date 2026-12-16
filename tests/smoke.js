// Moth & Moonflower v0.4.0 — smoke tests for the pure sim:
// level structure, solver-certified pars, named denials, movement
// rules (nearest lamp, tie-breaks, hedge shadow, bask, wrong
// flower), scoring, and the bound depth systems (breeze from
// Garden 7, bat from Garden 8, pollen purse) including the
// breeze-into-bat interaction and the nectar economy.
// Run: node tests/smoke.js
import {
  VERSION, COLOURS, LEVELS, levelById, createState, cloneState,
  applyToggle, applyFlutter, spendPollen, budgetOf, scoreFor,
  rankFor, solve, targetLamp, batAt, breezeOn, POLLEN_COSTS,
} from '../physics.js';

let passed = 0; let failed = 0;
function check(name, cond, extra) {
  if (cond) { passed++; console.log('  PASS ' + name); }
  else { failed++; console.error('  FAIL ' + name + (extra !== undefined ? ' — ' + extra : '')); }
}

check('version is 0.4.0', VERSION === '0.4.0', VERSION);
check('twelve gardens in four acts', LEVELS.length === 12
  && new Set(LEVELS.map((l) => l.act)).size === 4, LEVELS.length);
check('pars sawtooth by act', LEVELS.map((l) => l.par).join('/')
  === '9/10/6/8/9/12/7/11/8/9/9/11',
  LEVELS.map((l) => l.par).join('/'));

for (const lv of LEVELS) {
  check(`garden ${lv.id}: budget = par + 3`, lv.budget === lv.par + 3);
  check(`garden ${lv.id}: 3-4 lamps`, lv.lamps.length >= 3 && lv.lamps.length <= 4);
  check(`garden ${lv.id}: every moth has a matching flower`,
    lv.moths.every((m) => lv.flowers.some((f) => f.colour === m.colour)));
  check(`garden ${lv.id}: moth colours unique`,
    new Set(lv.moths.map((m) => m.colour)).size === lv.moths.length);
  const occupied = new Set([
    ...lv.lamps.map((l) => l.x + ',' + l.y),
    ...lv.moths.map((m) => m.x + ',' + m.y),
    ...lv.flowers.map((f) => f.x + ',' + f.y),
  ]);
  check(`garden ${lv.id}: no hedge on an entity`,
    lv.hedges.every(([x, y]) => !occupied.has(x + ',' + y)));
  check(`garden ${lv.id}: entities inside grid`,
    [...lv.lamps, ...lv.moths, ...lv.flowers]
      .every((e) => e.x >= 0 && e.y >= 0 && e.x < lv.w && e.y < lv.h));
  if (lv.id <= 6) {
    check(`garden ${lv.id}: depth systems sealed`, lv.systems === null);
  } else {
    check(`garden ${lv.id}: pollen purse open`, !!(lv.systems && lv.systems.pollen));
  }
  const line = solve(lv);
  check(`garden ${lv.id}: solver certifies par ${lv.par}`,
    Array.isArray(line) && line.length === lv.par,
    line && line.length);
  // Solver line replays through the public inputs to a win at par.
  const st = createState(lv);
  let legal = true;
  for (const step of line) {
    for (const id of step.toggles) if (!applyToggle(lv, st, id).ok) legal = false;
    if (!applyFlutter(lv, st).ok) legal = false;
  }
  check(`garden ${lv.id}: solver line wins at par through public inputs`,
    legal && st.status === 'won' && st.turns === lv.par,
    `${st.status} in ${st.turns}`);
  check(`garden ${lv.id}: rank S at par, A at par+2, B at budget`,
    rankFor(lv, lv.par) === 'S' && rankFor(lv, lv.par + 2) === 'A'
    && rankFor(lv, lv.budget) === 'B');
  check(`garden ${lv.id}: win score positive`, scoreFor(lv, st) > 0, scoreFor(lv, st));
}

// --- depth systems bind one at a time, then combined (M4) ---
{
  const sys = (id) => LEVELS[id - 1].systems || {};
  check('garden 7 teaches breeze alone', !!sys(7).breeze && !sys(7).bat);
  check('garden 8 teaches bat alone', !!sys(8).bat && !sys(8).breeze);
  check('gardens 9-12 combine breeze + bat + pollen',
    [9, 10, 11, 12].every((id) => sys(id).breeze && sys(id).bat && sys(id).pollen));
  check('breeze turns are named inside the budget',
    LEVELS.slice(6).every((lv) => !lv.systems.breeze
      || lv.systems.breeze.rows.every((r) => r.turns.every((t) => t >= 1 && t <= lv.budget))));
  check('bat patrol cells are inside the grid and off hedges',
    LEVELS.slice(6).every((lv) => !lv.systems.bat
      || lv.systems.bat.patrol.every(([x, y]) => x >= 0 && y >= 0 && x < lv.w && y < lv.h
        && !lv.hedges.some(([hx, hy]) => hx === x && hy === y))));
  // Economy: a par win in a pollen garden banks exactly the spare
  // (3); a borrowed turn never re-banks or inflates the score.
  const lv7 = LEVELS[6];
  const st7 = createState(lv7);
  for (const step of solve(lv7)) {
    step.toggles.forEach((t) => applyToggle(lv7, st7, t));
    applyFlutter(lv7, st7);
  }
  check('par win banks 3 pollen', st7.status === 'won' && st7.pollenBanked === 3
    && st7.pollen === 3, `${st7.status} banked ${st7.pollenBanked}`);
  const lvB = { ...LEVELS[6], budget: LEVELS[6].par };
  const stB = createState(lvB, { pollen: 3 });
  spendPollen(lvB, stB, 'turn'); // borrow: budget par+1, purse 0
  for (const step of solve(LEVELS[6])) {
    step.toggles.forEach((t) => applyToggle(lvB, stB, t));
    applyFlutter(lvB, stB);
  }
  check('borrowed turn does not re-bank or inflate score',
    stB.status === 'won' && stB.pollenBanked === 0 && stB.pollen === 0
    && scoreFor(lvB, stB) === Math.max(100, 1000 - stB.toggles * 5),
    `banked ${stB.pollenBanked} score ${scoreFor(lvB, stB)}`);
  // Rescue denials name themselves.
  const st8 = createState(LEVELS[7], { pollen: 5 });
  check('hush arms in a bat garden', spendPollen(LEVELS[7], st8, 'hush').ok && st8.hushed);
  check('double hush denied by name',
    spendPollen(LEVELS[7], st8, 'hush').reason === 'already-hushed');
  check('hush with no bat denied by name',
    spendPollen(LEVELS[6], createState(LEVELS[6], { pollen: 5 }), 'hush').reason === 'no-bat');
}

// --- named denials cost nothing ---
{
  const lv = LEVELS[0];
  const st = createState(lv);
  const r1 = applyFlutter(lv, st);
  check('flutter with no lamp lit denied by name',
    !r1.ok && r1.reason === 'no-lamp-lit' && st.turns === 0, r1.reason);
  const r2 = applyToggle(lv, st, 'lantern-of-doom');
  check('toggling unknown lamp denied by name',
    !r2.ok && r2.reason === 'unknown-lamp' && st.toggles === 0, r2.reason);
  const r3 = applyToggle(lv, st, 'east');
  check('toggle lit is free and named',
    r3.ok && st.turns === 0 && st.toggles === 1 && r3.events[0].type === 'lamp-lit');
  const r4 = applyToggle(lv, st, 'east');
  check('toggle dark is free and named',
    r4.ok && st.toggles === 2 && r4.events[0].type === 'lamp-dark');
  // close the round, then act
  applyToggle(lv, st, 'west'); applyToggle(lv, st, 'east'); applyToggle(lv, st, 'north');
  while (st.status === 'playing') applyFlutter(lv, st);
  check('all-lamps-on spam loses garden 1', st.status === 'lost', st.status);
  const r5 = applyToggle(lv, st, 'east');
  const r6 = applyFlutter(lv, st);
  check('acting after the round closes denied by name',
    !r5.ok && r5.reason === 'round-closed' && !r6.ok && r6.reason === 'round-closed');
  check('loss scores zero', scoreFor(lv, st) === 0);
}

// --- movement rules on synthetic gardens ---
function synth(over) {
  const lv = {
    id: 99, name: 'Synthetic', par: 5, budget: 8, w: 7, h: 5,
    lamps: [{ id: 'east', name: 'East lamp', x: 6, y: 2 },
      { id: 'west', name: 'West lamp', x: 0, y: 2 }],
    hedges: [], moths: [{ colour: 'cream', name: 'Pale', x: 2, y: 2 }],
    flowers: [{ colour: 'cream', x: 4, y: 2 }], systems: null, ...over,
  };
  return lv;
}
{
  // nearest lit lamp wins; tie goes to the lowest-numbered lamp
  const lv = synth({});
  check('nearest lamp: east nearer from x=4', targetLamp(lv, [true, true], 4, 2) === 0);
  check('nearest lamp: west nearer from x=2', targetLamp(lv, [true, true], 2, 2) === 1);
  check('nearest lamp tie: lowest number wins', targetLamp(lv, [true, true], 3, 2) === 0);
  check('dark lamps are not sought', targetLamp(lv, [false, true], 5, 2) === 1);
  // step tie-break east before north/south/west
  const lv2 = synth({ lamps: [{ id: 'ne', name: 'NE lamp', x: 5, y: 0 }],
    moths: [{ colour: 'cream', name: 'Pale', x: 2, y: 2 }],
    flowers: [{ colour: 'cream', x: 5, y: 1 }] });
  const st2 = createState(lv2);
  applyToggle(lv2, st2, 'ne');
  const ev2 = applyFlutter(lv2, st2).events;
  check('step tie-break prefers east',
    st2.moths[0].x === 3 && st2.moths[0].y === 2 && ev2[0].dir === 'east',
    `${st2.moths[0].x},${st2.moths[0].y}`);
  // bask: moth on its lamp cell stays
  const lv3 = synth({ moths: [{ colour: 'cream', name: 'Pale', x: 6, y: 2 }] });
  const st3 = createState(lv3);
  applyToggle(lv3, st3, 'east');
  const ev3 = applyFlutter(lv3, st3).events;
  check('moth on its lamp cell basks and stays',
    ev3[0].type === 'bask' && st3.moths[0].x === 6 && st3.turns === 1);
  // hedge shadow: no closer step, moth stays, named
  const lv4 = synth({ hedges: [[6, 1]],
    moths: [{ colour: 'cream', name: 'Pale', x: 6, y: 2 }],
    lamps: [{ id: 'north', name: 'North lamp', x: 6, y: 0 }] });
  const st4 = createState(lv4);
  applyToggle(lv4, st4, 'north');
  const ev4 = applyFlutter(lv4, st4).events;
  check('hedge shadow: moth waits, named',
    ev4[0].type === 'shadow' && st4.moths[0].x === 6 && st4.moths[0].y === 2);
  // slide: direct step hedged, next-best closer step taken
  const lv5 = synth({ hedges: [[3, 2]],
    moths: [{ colour: 'cream', name: 'Pale', x: 2, y: 2 }],
    lamps: [{ id: 'east', name: 'East lamp', x: 6, y: 0 }],
    flowers: [{ colour: 'cream', x: 5, y: 2 }] });
  const st5 = createState(lv5);
  applyToggle(lv5, st5, 'east');
  applyFlutter(lv5, st5);
  check('hedge slide: moth slips sideways closer',
    st5.moths[0].x === 2 && st5.moths[0].y === 1,
    `${st5.moths[0].x},${st5.moths[0].y}`);
  // wrong-colour flower: shy away, stay put, named, turn spent
  const lv6 = synth({
    moths: [{ colour: 'cream', name: 'Pale', x: 2, y: 2 }],
    flowers: [{ colour: 'rose', x: 3, y: 2 }, { colour: 'cream', x: 5, y: 2 }],
    lamps: [{ id: 'east', name: 'East lamp', x: 6, y: 2 }] });
  const st6 = createState(lv6);
  applyToggle(lv6, st6, 'east');
  const ev6 = applyFlutter(lv6, st6).events;
  check('wrong-colour flower: shies away, stays, turn spent',
    ev6[0].type === 'wrong-flower' && st6.moths[0].x === 2
    && !st6.moths[0].delivered && st6.turns === 1);
  // matching flower delivers and wins
  const lv7 = synth({});
  const st7 = createState(lv7);
  applyToggle(lv7, st7, 'east');
  applyFlutter(lv7, st7); applyFlutter(lv7, st7);
  check('matching flower settles and wins',
    st7.moths[0].delivered && st7.status === 'won' && st7.turns === 2);
  // clone is independent
  const c = cloneState(st7);
  c.moths[0].x = 0; c.lamps[0] = false;
  check('cloneState is independent', st7.moths[0].x === 4 && st7.lamps[0] === true);
  check('budgetOf adds bonus', budgetOf(lv7, { budgetBonus: 2 }) === lv7.budget + 2);
  check('colours cover moth palette',
    ['cream', 'rose', 'lilac', 'aqua'].every((c2) => COLOURS[c2].hex));
  check('levelById finds gardens, rejects strangers',
    levelById(2).name === 'The Hedge Bays' && levelById(77) === null);
}

// --- depth-system mechanics on synthetic gardens ---
{
  const lv = synth({
    systems: {
      breeze: { rows: [{ y: 2, dx: 1, turns: [1] }] },
      bat: { patrol: [[4, 2], [0, 0]] },
      pollen: true,
    },
    moths: [{ colour: 'cream', name: 'Pale', x: 2, y: 2 }],
    flowers: [{ colour: 'cream', x: 6, y: 4 }],
    lamps: [{ id: 'east', name: 'East lamp', x: 6, y: 2 }],
  });
  check('batAt follows patrol by turn',
    batAt(lv, 1).x === 4 && batAt(lv, 2).x === 0 && batAt(lv, 3).x === 4);
  check('breezeOn names its turns',
    breezeOn(lv, 1).length === 1 && breezeOn(lv, 2).length === 0);
  check('batAt/breezeOn empty when sealed',
    batAt(LEVELS[0], 1) === null && breezeOn(LEVELS[0], 1).length === 0);
  // INTERACTION: breeze pushes the moth into the bat's cell ->
  // scared back to where it began the turn.
  const st = createState(lv);
  applyToggle(lv, st, 'east');
  const ev = applyFlutter(lv, st).events;
  // step east to (3,2), breeze east to (4,2) = bat, scare to (2,2)
  check('breeze into bat: scared back to turn start',
    ev.some((e) => e.type === 'breeze') && ev.some((e) => e.type === 'bat-scare')
    && st.moths[0].x === 2 && st.moths[0].y === 2,
    ev.map((e) => e.type).join(',') + ` at ${st.moths[0].x},${st.moths[0].y}`);
  // hushed bat lets the moth pass
  const st2 = createState(lv, { pollen: 5 });
  const spend = spendPollen(lv, st2, 'hush');
  check('pollen hush spends and arms',
    spend.ok && st2.pollen === 5 - POLLEN_COSTS.hush && st2.hushed);
  applyToggle(lv, st2, 'east');
  const ev2 = applyFlutter(lv, st2).events;
  check('hushed bat: moth keeps the breeze-blown cell',
    ev2.some((e) => e.type === 'bat-hushed') && st2.moths[0].x === 4 && !st2.hushed);
  // extra turn rescue
  const st3 = createState(lv, { pollen: 3 });
  const spend3 = spendPollen(lv, st3, 'turn');
  check('pollen extra turn spends and extends budget',
    spend3.ok && st3.pollen === 0 && budgetOf(lv, st3) === lv.budget + 1);
  // pollen denials
  const st4 = createState(lv, { pollen: 1 });
  check('pollen-short denied by name',
    spendPollen(lv, st4, 'hush').reason === 'pollen-short');
  check('unknown rescue denied by name',
    spendPollen(lv, st4, 'bribe').reason === 'unknown-rescue');
  check('sealed pollen denied by name',
    spendPollen(LEVELS[0], createState(LEVELS[0], { pollen: 9 }), 'hush').reason
    === 'pollen-sealed');
  // breeze blocked by hedge / wrong flower; breeze delivery
  const lvB = synth({
    systems: { breeze: { rows: [{ y: 2, dx: 1, turns: [1] }] } },
    hedges: [[4, 2]],
    moths: [{ colour: 'cream', name: 'Pale', x: 2, y: 2 }],
    flowers: [{ colour: 'cream', x: 6, y: 4 }],
    lamps: [{ id: 'east', name: 'East lamp', x: 6, y: 2 }],
  });
  const stB = createState(lvB);
  applyToggle(lvB, stB, 'east');
  const evB = applyFlutter(lvB, stB).events;
  check('breeze against hedge: pressed, named, stays',
    evB.some((e) => e.type === 'breeze-blocked') && stB.moths[0].x === 3);
  const lvC = synth({
    systems: { breeze: { rows: [{ y: 2, dx: 1, turns: [1] }], }, pollen: true },
    moths: [{ colour: 'cream', name: 'Pale', x: 2, y: 2 }],
    flowers: [{ colour: 'cream', x: 4, y: 2 }],
    lamps: [{ id: 'east', name: 'East lamp', x: 6, y: 2 }],
  });
  const stC = createState(lvC);
  applyToggle(lvC, stC, 'east');
  const evC = applyFlutter(lvC, stC).events;
  check('breeze sets moth on its flower; spare turns bank pollen',
    evC.some((e) => e.type === 'delivered' && e.via === 'breeze')
    && stC.status === 'won' && stC.pollenBanked === lvC.budget - 1
    && stC.pollen === lvC.budget - 1);
  // solver still certifies with depth bound (turn-aware state)
  const lvD = synth({
    systems: { breeze: { rows: [{ y: 2, dx: 1, turns: [1] }] },
      bat: { patrol: [[0, 0], [0, 4]] }, pollen: true },
    moths: [{ colour: 'cream', name: 'Pale', x: 2, y: 2 }],
    flowers: [{ colour: 'cream', x: 4, y: 2 }],
    lamps: [{ id: 'east', name: 'East lamp', x: 6, y: 2 }],
  });
  const line = solve(lvD);
  check('solver searches through breeze+bat rules',
    Array.isArray(line) && line.length >= 1, line && line.length);
}

console.log(`smoke: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
