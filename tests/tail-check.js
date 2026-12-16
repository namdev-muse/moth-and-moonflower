// Moth & Moonflower v0.5.0 — tail check: deep links (?level=N,
// ?unlock=1) reach every garden, and the size sweep (1280x720,
// 2560x1080, 1080x2340 portrait) has no clipped or overflowing UI
// in menu or play. Run: node tests/tail-check.js
import { launchGame, makeChecker } from './browser-harness.js';

const { check, summary } = makeChecker('tail-check');

async function overflowReport(page) {
  return page.evaluate(() => {
    const bad = [];
    if (document.documentElement.scrollWidth > innerWidth + 1) {
      bad.push(`page scrollWidth ${document.documentElement.scrollWidth} > ${innerWidth}`);
    }
    for (const sel of ['#hud', '#lampbar', '#gardencard', '#controls-line',
      '.panel-menu', '#toast']) {
      const el = document.querySelector(sel);
      if (!el || el.classList.contains('hidden') || el.offsetParent === null
        && getComputedStyle(el).position !== 'fixed') continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0) continue;
      if (r.left < -2 || r.right > innerWidth + 2) {
        bad.push(`${sel} x ${Math.round(r.left)}..${Math.round(r.right)} vs ${innerWidth}`);
      }
      if (r.top < -2 || r.bottom > innerHeight + 2) {
        bad.push(`${sel} y ${Math.round(r.top)}..${Math.round(r.bottom)} vs ${innerHeight}`);
      }
    }
    return bad;
  });
}

for (const [w, h, label] of [[1280, 720, '1280x720'], [2560, 1080, '2560x1080'],
  [1080, 2340, '1080x2340 portrait']]) {
  const game = await launchGame({ width: w, height: h });
  try {
    await game.goto('?unlock=1');
    const menuBad = await overflowReport(game.page);
    check(`${label}: menu no overflow`, menuBad.length === 0, menuBad.join('; '));
    await game.page.evaluate(() => document.getElementById('btn-play').click());
    await game.page.waitForTimeout(500);
    const playBad = await overflowReport(game.page);
    check(`${label}: play no overflow`, playBad.length === 0, playBad.join('; '));
    check(`${label}: no console errors`, game.errors.length === 0,
      game.errors.join(' | '));
  } finally {
    await game.close();
  }
}

// Deep links reach every garden without player-facing unlock UI.
{
  const game = await launchGame({ width: 1280, height: 720 });
  try {
    for (const id of [1, 6, 12]) {
      await game.goto(`?level=${id}&unlock=1`);
      await game.page.waitForTimeout(350);
      const got = await game.page.evaluate(() => ({
        level: window.__moth.level(), screen: window.__moth.screen(),
      }));
      check(`deep link ?level=${id} opens garden ${id} in play`,
        got.level === id && got.screen === 'play', JSON.stringify(got));
    }
    await game.goto('?unlock=1');
    const cards = await game.page.evaluate(() =>
      [...document.querySelectorAll('.level-card')].filter((c) => !c.disabled).length);
    check('?unlock=1 enables all garden cards', cards === 12, cards);
    check('deep-link run: no console errors', game.errors.length === 0,
      game.errors.join(' | '));
  } finally {
    await game.close();
  }
}
process.exit(summary() > 0 ? 1 : 0);
