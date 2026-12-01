const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const root = path.resolve(__dirname, '../dist');
const types = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/style.css': ['style.css', 'text/css; charset=utf-8'],
  '/app.mjs': ['app.mjs', 'text/javascript; charset=utf-8'],
  '/model.mjs': ['model.mjs', 'text/javascript; charset=utf-8'],
};
const server = http.createServer((request, response) => {
  const known = types[request.url];
  if (!known) { response.writeHead(404).end(); return; }
  response.setHeader('Content-Type', known[1]);
  response.end(fs.readFileSync(path.join(root, known[0])));
});

(async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN });
    const host = 'http://127.0.0.1:' + server.address().port + '/';
    for (const width of [320, 390, 768, 769, 896, 897, 1024]) {
      const context = await browser.newContext({ viewport: { width, height: 850 }, colorScheme: width === 390 ? 'dark' : 'light' });
      const page = await context.newPage();
      const errors = [], external = [];
      page.on('pageerror', (error) => errors.push(String(error)));
      page.on('request', (request) => { if (!request.url().startsWith(host)) external.push(request.url()); });
      await page.goto(host);
      await page.locator('.curve').waitFor();
      assert.match(await page.title(), /一次系のステップ応答/);
      assert.equal(await page.locator('#steady-value').innerText(), '6');
      assert.equal(await page.locator('#tau-value').innerText(), '3.79272335');
      assert.match(await page.locator('#position-value').innerText(), /1\.5 秒.+63\.2%/);
      assert.match(await page.getByRole('slider').getAttribute('aria-valuetext'), /1\.5 秒/);
      assert.equal(await page.locator('svg text.legend-accent').allTextContents().then((labels) => labels.includes('y∞') && labels.includes('τ')), true);
      const curveInitial = await page.locator('.curve').getAttribute('d');
      assert.ok(curveInitial?.startsWith('M') && !/NaN|Infinity/.test(curveInitial));
      const initialViewBoxes = await page.locator('.math-line').evaluateAll((nodes) => nodes.map((n) => ({
        width: n.clientWidth, scroll: n.scrollWidth, height: n.clientHeight, mathWidth: n.firstElementChild.clientWidth,
      })));
      for (const formula of initialViewBoxes) {
        assert.ok(formula.mathWidth > 60 && formula.height > 20);
        assert.ok(formula.scroll <= formula.width + 1, JSON.stringify({ width, formula }));
      }
      await page.getByRole('slider').focus();
      await page.keyboard.press('ArrowRight');
      assert.equal(await page.getByRole('slider').inputValue(), '1.01');
      assert.match(await page.locator('#position-value').innerText(), /1\.515 秒/);
      await page.getByRole('button', { name: '5τ', exact: true }).click();
      assert.match(await page.locator('#position-value').innerText(), /7\.5 秒.+99\.3%/);
      const markerRight = await page.locator('.cursor-marker').getAttribute('cx');
      await page.getByRole('button', { name: '0', exact: true }).click();
      assert.ok(Number(await page.locator('.cursor-marker').getAttribute('cx')) < Number(markerRight));
      assert.match(await page.locator('#position-value').innerText(), /t = 0 秒.*y\(t\) = 0/);
      await page.getByRole('button', { name: '自由減衰' }).click();
      assert.equal(await page.locator('#steady-value').innerText(), '0');
      assert.equal(await page.locator('#initial-value').innerText(), '4');
      assert.equal(await page.locator('#tau-value').innerText(), '1.47151776');
      assert.equal(await page.locator('#behavior').innerText(), '減少');
      await page.getByRole('button', { name: '符号反転' }).click();
      assert.equal(await page.locator('#steady-value').innerText(), '−4');
      assert.ok((await page.locator('svg text').allTextContents()).filter((label) => label === '0').length >= 2);
      await page.locator('#tau').fill('0');
      assert.equal(await page.locator('#tau').getAttribute('aria-invalid'), 'true');
      assert.equal(await page.locator('#valid').isVisible(), false);
      assert.equal(await page.locator('#tau-error').isVisible(), true);
      await page.locator('#initial').fill('0');
      await page.locator('#step').fill('0');
      await page.locator('#tau').fill('０.０００００１');
      assert.equal(await page.locator('#tau').getAttribute('aria-invalid'), 'false');
      assert.equal(await page.locator('#valid').isVisible(), true);
      assert.match(await page.locator('#chart-note').innerText(), /出力は変化しません/);
      assert.doesNotMatch(await page.locator('#position-value').innerText(), /63\.2%/);
      await page.locator('#gain').fill('1.2345678912345678e11');
      await page.locator('#step').fill('−1.23456789e11');
      await page.locator('#initial').fill('1000000000000');
      await page.locator('#tau').fill('1000000');
      assert.match(await page.locator('#steady-value').innerText(), /−1\.52415788e22/);
      assert.doesNotMatch(await page.locator('.curve').getAttribute('d'), /NaN|Infinity/);
      const dimensions = await page.evaluate(() => ({ page: document.documentElement.scrollWidth, view: window.innerWidth }));
      assert.deepEqual(dimensions, { page: width, view: width });
      assert.deepEqual(errors, []);
      assert.deepEqual(external, []);
      if (process.env.EVIDENCE_DIR && [320, 390, 1024].includes(width)) {
        await page.getByRole('button', { name: width === 1024 ? '符号反転' : '増加' }).click();
        await page.screenshot({ path: path.join(process.env.EVIDENCE_DIR, 'first-order-' + width + '.png'), fullPage: true });
      }
      await context.close();
      console.log(width + 'px passed: MathML, render, keyboard, presets, constant/invalid/extreme, no viewport overflow or external requests');
    }
  } finally {
    if (browser) await browser.close();
    server.close();
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
