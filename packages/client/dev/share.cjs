/**
 * Draws public/share.jpg, the picture chat apps show next to a link: the live title scene with the logo over it.
 * Run `npm run dev:all`, then `node packages/client/dev/share.cjs [url]`. Apps cache the picture for days, so bump `?v=`
 * in index.html whenever it changes.
 */
const path = require('node:path');

const { chromium } = require('playwright');

const url = process.argv[2] ?? 'http://localhost:5173/';

(async () => {
  const browser = await chromium.launch({
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
  });
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  await page.goto(url);
  await page.waitForSelector('.title-menu:not([hidden])', { timeout: 60000 });
  await page.evaluate(() => {
    const ui = document.querySelector('.ui');
    const logo = document.querySelector('.logo');
    const line = document.createElement('p');
    line.innerHTML = 'The meteor hit the farm.<br>The animals have opinions now.';
    line.style.cssText = 'position:absolute;left:52px;top:232px;font:400 33px/1.2 var(--display);color:#f2e3c2;text-shadow:0 3px 0 #14101f,0 0 14px #14101f';
    logo.style.cssText = 'position:absolute;left:36px;top:38px;width:620px;margin:0';
    ui.replaceChildren(logo, line);
    window.dispatchEvent(new Event('resize'));
  });
  await page.waitForTimeout(4000);
  await page.screenshot({ path: path.join(__dirname, '../public/share.jpg'), type: 'jpeg', quality: 88 });
  await browser.close();
})();
