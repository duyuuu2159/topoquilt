'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright-core');
const Grid = require('../src/grid.js');
const render = require('../tools/render.cjs');
const root = path.resolve(__dirname, '..');
const studio = path.resolve(process.env.STUDIO_PATH || path.join(root, 'index.html'));
const qa = path.resolve(process.env.QA_OUT || path.join(root, '.qa', 'browser'));
const file = name => path.join(qa, name);
const example = name => path.join(root, 'examples', name);
fs.mkdirSync(qa, { recursive: true });

async function main() {
  const browser = await chromium.launch({ executablePath: process.env.BROWSER_EXE || undefined });
  const checks = [], errors = [], external = [], widths = [];
  try {
    const page = await browser.newPage({ offline: true, acceptDownloads: true,
      viewport: { width: 1440, height: 940 } });
    page.setDefaultTimeout(10000);
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (['error', 'warning'].includes(m.type())) errors.push(m.text()); });
    page.on('request', req => { if (/^https?:/.test(req.url())) external.push(req.url()); });
    const $ = s => page.locator(s);
    const click = s => $(s).click();
    const value = s => $(s).inputValue();
    const content = s => $(s).textContent();
    const shot = name => page.screenshot({ path: file(name), animations: 'disabled' });
    async function download(button, expected, destination = expected) {
      if (button.startsWith('#export-')) await click('#export');
      const [d] = await Promise.all([page.waitForEvent('download'), click(button)]);
      assert.equal(d.suggestedFilename(), expected);
      await d.saveAs(file(destination));
      return fs.readFileSync(file(destination));
    }
    const url = pathToFileURL(studio).href;
    await page.goto(url);
    assert.equal(page.url(), url);
    assert.match(await page.title(), /TopoQuilt/);
    assert.match(await content('#map-name'), /Ember Isles/);
    assert.equal(await $('#bands path').count(), 30);
    assert.equal(await $('#contours path').count(), 29);
    assert.ok(await $('#line-labels text').count() > 0);
    assert.equal(await page.evaluate(() => navigator.onLine), false);
    assert.equal(await page.evaluate(() => {
      const ids = Array.from(document.querySelectorAll('[id]'), e => e.id);
      return ids.length - new Set(ids).size;
    }), 0);
    await shot('studio.png');
    checks.push('offline poster');
    const name = 'ember-isles.topoquilt.json';
    const saved = await download('#save', name);
    const project = Grid.open(saved.toString());
    const svg = await download('#export-svg', 'ember-isles.svg');
    assert.equal(svg.toString(), render(saved.toString()));
    const png = await download('#export-png', 'ember-isles.png');
    assert.deepEqual([...png.subarray(0, 8)], [137,80,78,71,13,10,26,10]);
    assert.equal(png.readUInt32BE(16), 2016);
    assert.equal(png.readUInt32BE(20), 1478);
    assert.ok(png.length > 100000);
    const csv = await download('#export-csv', 'ember-isles.csv');
    assert.deepEqual(Grid.readCSV(csv.toString()).rows, project.g.rows);
    checks.push('JSON, SVG, PNG and CSV downloads');

    await click('#source-select');
    await click('[data-kind=fold]');
    assert.equal(await content('#map-name'), 'Copper Fold');
    await click('[data-ramp=lagoon]');
    assert.equal(await $('[data-ramp=lagoon]').getAttribute('aria-pressed'), 'true');
    await click('#undo');
    assert.equal(await $('[data-ramp=mesa]').getAttribute('aria-pressed'), 'true');
    await click('#redo');
    assert.equal(await $('[data-ramp=lagoon]').getAttribute('aria-pressed'), 'true');
    await $('#open-file').setInputFiles(file(name));
    await page.waitForFunction(() => document.getElementById('map-name').textContent === 'Ember Isles');
    assert.deepEqual(await download('#save', name, 'reopened.json'), saved);
    checks.push('sample, palette, undo/redo and exact reopen');

    await $('#paper').press('ArrowDown');
    await $('#paper').press('Enter');
    assert.equal(await value('#row'), '55');
    assert.match(await content('#height-profile'), /Y 55/);
    const area = await $('#paper').boundingBox();
    await page.mouse.click(area.x + area.width / 2, area.y + area.height * (128 + 528.75 / 4) / 739);
    assert.equal(await value('#row'), '27');
    await click('#plus');
    assert.equal(await content('#percent'), '125%');
    await click('#fit');
    assert.equal(await content('#percent'), '100%');
    for (const [control, layer] of [['labels','line-labels'], ['marks','grid-marks'], ['profile','height-profile']]) {
      await click('#' + control);
      assert.equal(await $('#' + layer).count(), 0);
    }
    checks.push('pointer, keyboard transect, zoom and layers');

    await $('#interval').fill('0.0001');
    await $('#interval').press('Enter');
    assert.equal(await value('#interval'), '50');
    assert.match(await content('#toast'), /52/);
    await $('#interval').fill('100');
    await $('#interval').press('Enter');
    assert.equal(await $('#contours path').count(), 14);
    await $('#step').press('ArrowRight');
    assert.notEqual(await value('#interval'), '100');
    await $('#title').fill('山 & <water>');
    await $('#unit').fill('米');
    assert.equal(await content('#map-name'), '山 & <water>');
    assert.equal(await $('#art water').count(), 0);
    checks.push('interval guard, slider and escaped text');

    await click('#import');
    await $('#paste').fill('1,3\n2,wrong');
    await click('#apply-csv');
    assert.match(await content('#csv-error'), /Row 2, column 2/);
    assert.equal(await content('#map-name'), '山 & <water>');
    await $('#csv-file').setInputFiles(example('estuary.csv'));
    await page.waitForFunction(() => document.getElementById('paste').value.startsWith('-8,'));
    await click('#apply-csv');
    assert.equal(await content('#map-name'), 'estuary');
    assert.match(await content('#legend'), /4 BLANKS/);
    await click('#square');
    assert.equal(await $('#art svg[role=img]').getAttribute('height'), '798');
    await $('#open-file').setInputFiles({ name: 'broken.json', mimeType: 'application/json', buffer: Buffer.from('{}') });
    await page.waitForFunction(() => document.getElementById('toast').textContent.startsWith('Invalid'));
    assert.equal(await content('#map-name'), 'estuary');
    checks.push('CSV file import, missing data, aspect and rejected files');

    await click('#import');
    await $('#paste').fill('3,3,3\n3,3,3');
    await click('#apply-csv');
    assert.equal(await $('#bands path').count(), 1);
    assert.equal(await $('#contours path').count(), 0);
    assert.equal(await $('#step').isDisabled(), true);
    await $('#open-file').setInputFiles(example('copper-fold.topoquilt.json'));
    await page.waitForFunction(() => document.documentElement.lang === 'zh-CN');
    assert.equal(await content('#map-name'), '赤铜山脊');
    checks.push('flat grid and Chinese project');

    await page.reload();
    await click('#lang');
    assert.equal(await content('#map-name'), '烬火群岛');
    await page.mouse.move(0, 0);
    await page.evaluate(() => document.activeElement.blur());
    for (const [width, height] of [[1440,940], [1366,768], [1024,768], [881,720], [768,1024],
        [741,600], [740,800], [500,700], [390,844], [360,740], [320,568]]) {
      await page.setViewportSize({ width, height });
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
      const overflow = await page.evaluate(() => ['html','header','aside','#viewport'].filter(sel => {
        const el = document.querySelector(sel);
        return el.scrollWidth > el.clientWidth + 1;
      }));
      assert.deepEqual(overflow, [], 'Horizontal overflow at ' + width + ': ' + overflow);
      widths.push(width);
      if (width === 390) await shot('mobile.png');
    }
    await click('#import');
    await $('#paste').fill('1,2\n3,4');
    await click('#apply-csv');
    assert.equal(await content('#map-name'), '未命名');
    checks.push('Chinese mobile import and responsive layouts');
    assert.deepEqual(errors, []);
    assert.deepEqual(external, []);
    const report = JSON.stringify({ checks, offline: true, widths, errors, external });
    fs.writeFileSync(file('browser-report.json'), report);
    console.log(report);
  } finally {
    await browser.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
