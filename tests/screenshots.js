// Moth & Moonflower v0.5.0 — screenshot set for eye inspection:
// menu + active play at 1280x720 / 2560x1080 / 1080x2340, gardens
// 2 and 3, a denial, a flutter motion sequence (anticipation →
// flight → settle), complete and gameover states. Saved to
// docs/screenshots/. Run: node tests/screenshots.js
import path from 'node:path';
import { launchGame, makeChecker, GAME_DIR } from './browser-harness.js';
import { LEVELS, solve } from '../physics.js';

const { check, summary } = makeChecker('screenshots');
const OUT = path.join(GAME_DIR, 'docs', 'screenshots');

async function waitIdle(page) {
  await page.waitForFunction(() => window.__moth && !window.__moth.animating(),
    null, { timeout: 15000 });
}

for (const [w, h, tag] of [[1280, 720, '1280x720'], [2560, 1080, '2560x1080'],
  [1080, 2340, '1080x2340']]) {
  const game = await launchGame({ width: w, height: h });
  try {
    await game.goto('?unlock=1');
    await game.page.waitForTimeout(700);
    check(`menu-${tag}`, await game.shot(path.join(OUT, `menu-${tag}.png`)));
    await game.page.evaluate(() => document.getElementById('btn-play').click());
    await game.page.waitForTimeout(600);
    // light the east lamp and flutter twice for an active-play frame
    await game.page.keyboard.press('2');
    await game.page.keyboard.press(' ');
    await waitIdle(game.page);
    await game.page.keyboard.press(' ');
    await waitIdle(game.page);
    await game.page.waitForTimeout(350);
    check(`gameplay-${tag}`, await game.shot(path.join(OUT, `gameplay-${tag}.png`)));
    check(`${tag}: no console errors`, game.errors.length === 0,
      game.errors.join(' | '));
  } finally {
    await game.close();
  }
}

const game = await launchGame({ width: 1280, height: 720 });
try {
  const { page } = game;
  // Gardens 2, 6, 7 (breeze), 8 (bat), 9 (both), 10 (tall court), 12 (finale)
  for (const id of [2, 6, 7, 8, 9, 10, 12]) {
    await game.goto(`?level=${id}&unlock=1`);
    await page.waitForTimeout(500);
    const line = solve(LEVELS[id - 1]);
    for (const step of line.slice(0, 3)) {
      for (const t of step.toggles) {
        const idx = LEVELS[id - 1].lamps.findIndex((l) => l.id === t);
        await page.keyboard.press(String(idx + 1));
      }
      await page.keyboard.press(' ');
      await waitIdle(page);
    }
    await page.waitForTimeout(350);
    check(`garden${id}-1280x720`,
      await game.shot(path.join(OUT, `garden${id}-1280x720.png`)));
  }
  // Denial frame
  await game.goto('?level=1&unlock=1');
  await page.waitForTimeout(450);
  await page.keyboard.press(' ');
  await page.waitForTimeout(300);
  check('denial-1280x720', await game.shot(path.join(OUT, 'denial-1280x720.png')));
  // Motion sequence: lamp flare → mid-flight → settled moth
  await page.keyboard.press('2');
  await page.waitForTimeout(140);
  check('motion-a-flare-1280x720',
    await game.shot(path.join(OUT, 'motion-a-flare-1280x720.png')));
  await page.keyboard.press(' ');
  await page.waitForTimeout(300);
  check('motion-b-flight-1280x720',
    await game.shot(path.join(OUT, 'motion-b-flight-1280x720.png')));
  await waitIdle(page);
  await page.waitForTimeout(200);
  check('motion-c-settle-1280x720',
    await game.shot(path.join(OUT, 'motion-c-settle-1280x720.png')));
  // finish garden 1 for the complete frame
  const line = solve(LEVELS[0]);
  // already spent turn 1 (east); replay remaining solver steps from turn 2
  for (const step of line.slice(1)) {
    for (const t of step.toggles) {
      const idx = LEVELS[0].lamps.findIndex((l) => l.id === t);
      await page.keyboard.press(String(idx + 1));
    }
    await page.keyboard.press(' ');
    await waitIdle(page);
    await page.waitForTimeout(80);
  }
  await page.waitForTimeout(2800);
  check('complete-1280x720', await game.shot(path.join(OUT, 'complete-1280x720.png')));
  // Gameover frame on garden 2
  await game.goto('?level=2&unlock=1');
  await page.waitForTimeout(450);
  for (let i = 0; i < LEVELS[1].lamps.length; i++) await page.keyboard.press(String(i + 1));
  for (let i = 0; i < LEVELS[1].budget; i++) {
    await page.keyboard.press(' ');
    await waitIdle(page);
    await page.waitForTimeout(40);
  }
  await page.waitForTimeout(2800);
  check('gameover-1280x720', await game.shot(path.join(OUT, 'gameover-1280x720.png')));
  // Wrong-colour shy: Garden 5's brake fires on solver turn 1
  await game.goto('?level=5&unlock=1');
  await page.waitForTimeout(500);
  const brake = solve(LEVELS[4])[0];
  for (const t of brake.toggles) {
    const idx = LEVELS[4].lamps.findIndex((l) => l.id === t);
    await page.keyboard.press(String(idx + 1));
  }
  await page.keyboard.press(' ');
  await page.waitForTimeout(420);
  check('wrong-flower-1280x720',
    await game.shot(path.join(OUT, 'wrong-flower-1280x720.png')));
  await waitIdle(page);
  // Moonset pressure: burn Garden 1 down to two turns left
  await game.goto('?level=1&unlock=1');
  await page.waitForTimeout(500);
  await page.keyboard.press('2');
  for (let i = 0; i < LEVELS[0].budget - 2; i++) {
    await page.keyboard.press(' ');
    await waitIdle(page);
    await page.waitForTimeout(40);
  }
  await page.waitForTimeout(300);
  check('moonset-near-1280x720',
    await game.shot(path.join(OUT, 'moonset-near-1280x720.png')));
  check('sequence: no console errors', game.errors.length === 0,
    game.errors.join(' | '));
} finally {
  await game.close();
}
process.exit(summary() > 0 ? 1 : 0);
