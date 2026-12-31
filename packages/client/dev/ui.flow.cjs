/**
 * Plays the whole UI flow with the keyboard only, then measures update().
 * Needs the harness served (npx vite --port 7815 in packages/client) and playwright:  node dev/ui.flow.cjs
 */
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const BASE = process.env.UI_URL ?? 'http://localhost:7815/dev/ui.html';

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const open = async (scene) => {
    await page.goto(`${BASE}?s=${scene}`);
    await page.waitForFunction('window.ready');
  };
  // The input module learns that a menu opened on the next frame, as in the game.
  const press = async (...keys) => {
    for (const key of keys) {
      await page.keyboard.press(key);
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    }
  };
  const focused = () => page.evaluate(() => document.activeElement?.textContent ?? '');
  const view = () => page.evaluate(() => document.querySelector('.ui').dataset.view);
  const sent = (type) => page.evaluate((t) => window.log.filter((m) => m.type === t), type);
  const captures = () => page.evaluate(() => window.harness.state().captures);
  const visible = (selector) => page.locator(selector).isVisible();
  const cards = () => page.waitForSelector('.draft-solo .card').then(() => page.waitForTimeout(500));

  await open('flow');
  assert.match(await focused(), /Play solo/);

  // Typing a name must not walk the menu or fire shortcuts.
  await press('ArrowUp');
  await page.keyboard.type('wasd 123r');
  assert.equal(await page.inputValue('.name-field input'), 'wasd 123r');
  await press('ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown');
  assert.match(await focused(), /Settings/);

  await press('Enter');
  assert.ok(await visible('.modal.settings'));
  await press('ArrowLeft', 'ArrowLeft');
  assert.equal(await page.evaluate(() => window.harness.state().settings.master), 0.6);
  await press('ArrowDown', 'ArrowDown', 'ArrowDown', 'Enter');
  assert.equal(await page.evaluate(() => window.harness.state().settings.autoFire), true);
  await page.waitForTimeout(80);
  await press('Escape');
  assert.ok(!(await visible('.modal.settings')));
  assert.match(await focused(), /Settings/);

  // Two presses from the title to playing.
  await press('ArrowUp', 'ArrowUp', 'ArrowUp', 'ArrowUp');
  assert.match(await focused(), /Play solo/);
  await press('Enter');
  assert.equal(await view(), 'lobby');
  assert.match(await focused(), /Head out/);

  await press('ArrowUp');
  assert.match(await focused(), /Silo/);
  await press('Enter', 'Enter');
  assert.equal((await sent('buy-meta')).length, 1);
  await page.waitForTimeout(80);
  await press('Escape', 'ArrowUp', 'ArrowRight');
  assert.equal((await sent('set-night')).at(-1)?.night, 3);
  await press('ArrowUp');
  for (let i = 0; i < 5; i += 1) await press('ArrowDown', 'ArrowDown', 'ArrowDown');
  assert.match(await focused(), /Head out/);
  await press('ArrowLeft');
  assert.match(await focused(), /Marrow/, `left of Start reaches the classes, got ${await focused()}`);
  await press('ArrowLeft', 'Enter');
  assert.equal((await sent('pick-class')).at(-1)?.classId, 'bat');
  await press('ArrowRight', 'ArrowDown', 'ArrowDown', 'ArrowDown');
  assert.match(await focused(), /Head out/);
  await press('Enter');
  assert.equal(await view(), 'playing');
  assert.equal(await captures(), false);

  // First draft by number, second by arrows, with a reroll between.
  await cards();
  assert.equal(await captures(), true);
  await press('2');
  await page.waitForTimeout(260);
  await cards();
  await press('f');
  assert.equal((await sent('draft-reroll')).length, 1);
  await page.waitForTimeout(500);
  await press('ArrowRight', 'Enter');
  assert.deepEqual((await sent('draft-pick')).map((m) => m.index), [1, 1]);
  await page.waitForTimeout(300);
  assert.equal(await captures(), false);

  await press('Tab');
  assert.ok(await visible('.modal.build'));
  await press('Tab');
  assert.equal(await captures(), false);
  assert.deepEqual((await sent('pause')).map((m) => m.paused), [true, false]);

  await page.waitForTimeout(80);
  await press('Escape');
  assert.match(await focused(), /Resume/);
  await press('ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'Enter');
  assert.match(await focused(), /Stay/);
  await press('ArrowRight', 'Enter');
  assert.equal(await view(), 'summary');
  assert.match(await focused(), /Play again/);
  await press('Enter');
  assert.equal(await view(), 'playing', 'play again goes straight into a new run');

  const early = await page.evaluate(() => {
    window.show('draft.skill');
    const before = window.log.length;
    window.ui.handleAction('card1');
    return window.log.length - before;
  });
  assert.equal(early, 0, 'a pick the moment cards appear is a leftover from the fight');

  await open('error');
  await press('ArrowDown', 'ArrowDown', 'Enter');
  await page.keyboard.type('mo-th');
  await press('Enter');
  assert.equal(await page.evaluate(() => window.harness.state().room?.code), 'MOTH');
  assert.deepEqual(errors, []);
  console.log('keyboard flow: ok');

  await open('hud-coop');
  await page.waitForTimeout(500);
  const cost = await page.evaluate(() => window.measure(3000));
  console.log(`update(): avg ${cost.avg.toFixed(4)} ms, p99 ${cost.p99.toFixed(3)} ms, ${cost.writes.toFixed(2)} DOM writes per frame in a busy fight`);
  assert.ok(cost.avg < 0.3);
  await browser.close();
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
