// Moth & Moonflower v0.3.0 — headless render check: menu renders
// v0.3.0 over the live garden, denial names itself, the solver line
// wins Garden 1 through public inputs (lamp buttons + Flutter),
// all-lamps-on spam loses, pause/settings/how screens open, and no
// console errors anywhere. Run: node tests/render-check.js
import { launchGame, makeChecker } from './browser-harness.js';
import { LEVELS, solve } from '../physics.js';

const { check, summary } = makeChecker('render-check');
const game = await launchGame({ width: 1280, height: 720 });
const { page } = game;

async function waitIdle() {
  await page.waitForFunction(() => window.__moth && !window.__moth.animating(),
    null, { timeout: 15000 });
}

try {
  await game.goto();
  check('menu renders', await page.locator('#screen-menu.open').count() === 1);
  check('title is Moth & Moonflower',
    (await page.locator('#screen-menu h1').innerText()).includes('Moonflower'));
  check('hook reports v0.3.0',
    await page.evaluate(() => window.__moth.version) === '0.3.0');
  check('twelve garden cards in four acts',
    await page.locator('.level-card').count() === 12
    && await page.locator('.act-head').count() === 4);
  check('canvas present', await page.locator('#canvas-wrap canvas').count() === 1);

  // How + settings screens (JS click: swiftshader here runs ~1fps,
  // so Playwright actionability clicks take tens of seconds each;
  // keyboard inputs below are the public-input path under test)
  const jsClick = (sel) => page.evaluate((q) => document.querySelector(q).click(), sel);
  await jsClick('#btn-how');
  check('how screen opens', await page.locator('#screen-how.open').count() === 1);
  await jsClick('#btn-how-back');
  await jsClick('#btn-settings');
  check('settings screen opens', await page.locator('#screen-settings.open').count() === 1);
  check('accessibility toggles present',
    await page.locator('#set-shake').count() === 1
    && await page.locator('#set-flash').count() === 1
    && await page.locator('#set-volume').count() === 1);
  await jsClick('#btn-settings-back');

  // Start Garden 1 from the menu
  await jsClick('#btn-play');
  await page.waitForTimeout(400);
  check('play screen: HUD + lamp bar visible',
    await page.locator('#hud:not(.hidden)').count() === 1
    && await page.locator('#lampbar:not(.hidden)').count() === 1);
  check('garden 1 loaded', await page.evaluate(() => window.__moth.level()) === 1);
  check('lamp buttons match garden', await page.locator('.lamp-btn').count() === 3);
  check('sealed depth chips present',
    await page.locator('#chip-breeze').count() === 1
    && await page.locator('#chip-bat').count() === 1
    && await page.locator('#chip-pollen').count() === 1);

  // Denial: Flutter with no lamp lit names itself, costs nothing
  await page.keyboard.press(' ');
  await page.waitForTimeout(250);
  const toastText = await page.locator('#toast-text').innerText();
  check('no-lamp denial named in toast', /No lamp is lit/.test(toastText), toastText);
  check('denial spent no turn',
    await page.evaluate(() => window.__moth.state().turns) === 0);
  check('denial toast carries denial kind',
    (await page.locator('#toast').getAttribute('class')).includes('toast-denial'));
  check('projected score shown before any win',
    (await page.locator('#hud-score').innerText()).startsWith('~'));
  // Key 4 in a 3-lamp garden is a named denial, never silence
  await page.keyboard.press('4');
  await page.waitForTimeout(250);
  check('unknown lamp key named',
    /no lamp 4/.test(await page.locator('#toast-text').innerText()));

  // Solver line wins through public inputs: lamp buttons + Flutter
  const line = solve(LEVELS[0]);
  for (const step of line) {
    for (const id of step.toggles) {
      const idx = LEVELS[0].lamps.findIndex((l) => l.id === id);
      await page.keyboard.press(String(idx + 1));
    }
    await page.keyboard.press(' ');
    await waitIdle();
    await page.waitForTimeout(120);
  }
  const endState = await page.evaluate(() => window.__moth.state());
  check('solver line wins garden 1 at par in browser',
    endState.status === 'won' && endState.turns === LEVELS[0].par,
    `${endState.status} in ${endState.turns}`);
  await page.waitForTimeout(1700);
  check('complete screen opens with rank S',
    await page.locator('#screen-complete.open').count() === 1
    && (await page.locator('#complete-rank').innerText()) === 'S');

  // Next garden, then lose it with all-lamps-on spam
  await jsClick('#btn-next');
  await page.waitForTimeout(400);
  check('garden 2 loaded', await page.evaluate(() => window.__moth.level()) === 2);
  for (let i = 0; i < LEVELS[1].lamps.length; i++) await page.keyboard.press(String(i + 1));
  for (let i = 0; i < LEVELS[1].budget; i++) {
    await page.keyboard.press(' ');
    await waitIdle();
    await page.waitForTimeout(60);
  }
  const lostState = await page.evaluate(() => window.__moth.state());
  check('all-lamps-on spam loses garden 2', lostState.status === 'lost', lostState.status);
  await page.waitForTimeout(1500);
  check('gameover screen opens', await page.locator('#screen-gameover.open').count() === 1);

  // Retry + pause + keyboard toggle/flutter
  await jsClick('#btn-retry');
  await page.waitForTimeout(400);
  await page.keyboard.press('p');
  check('pause opens on P', await page.locator('#screen-pause.open').count() === 1);
  await page.keyboard.press('p');
  await page.waitForTimeout(200);
  await page.keyboard.press('2'); // east lamp
  await page.waitForTimeout(200);
  check('key 2 lights the east lamp',
    await page.evaluate(() => window.__moth.state().lamps[1]) === true);
  await page.keyboard.press(' ');
  await waitIdle();
  check('space flutters one turn',
    await page.evaluate(() => window.__moth.state().turns) === 1);
  await page.keyboard.press('r');
  await page.waitForTimeout(300);
  check('R restages', await page.evaluate(() => window.__moth.state().turns) === 0);

  // Input buffering: a toggle pressed mid-flight fires on landing
  await page.evaluate(() => {
    window.__moth.toggle('east');
    window.__moth.flutter();
    window.__moth.toggle('east'); // buffered while animating
  });
  await waitIdle();
  await page.waitForTimeout(300);
  const bufState = await page.evaluate(() => window.__moth.state());
  check('buffered toggle fires after flight',
    bufState.turns === 1 && bufState.lamps[1] === false,
    JSON.stringify({ turns: bufState.turns, lamps: bufState.lamps }));
  check('moon shadow grows as turns spend',
    await page.evaluate(() => getComputedStyle(document.documentElement)
      .getPropertyValue('--moon-shadow').trim()) !== '0px');
  // Wrong-colour brake (Garden 5, solver turn 1) reads as denial kind
  await page.evaluate(() => window.__moth.startLevel(5));
  await page.waitForTimeout(300);
  const brake = solve(LEVELS[4])[0];
  for (const id of brake.toggles) {
    const idx = LEVELS[4].lamps.findIndex((l) => l.id === id);
    await page.keyboard.press(String(idx + 1));
  }
  await page.keyboard.press(' ');
  await waitIdle();
  await page.waitForTimeout(200);
  check('wrong-flower toast carries denial kind',
    (await page.locator('#toast').getAttribute('class')).includes('toast-denial'),
    await page.locator('#toast-text').innerText());

  check('no console errors', game.errors.length === 0, game.errors.join(' | '));
} finally {
  await game.close();
}
process.exit(summary() > 0 ? 1 : 0);
