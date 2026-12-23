'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
const G = require('../src/grid.js');
const C = require('../src/contours.js');
const P = require('../src/poster.js');
const samples = require('../src/samples.js');
const inline = require('../tools/inline.cjs');
const render = require('../tools/render.cjs');
const root = path.resolve(__dirname, '..');
const example = name => fs.readFileSync(path.join(root, 'examples', name), 'utf8');
const copper = example('copper-fold.topoquilt.json');

test('first-run language follows the browser locale for both built-in samples', () => {
  assert.equal(samples.preferredLanguage('zh-CN'), 'zh');
  assert.equal(samples.preferredLanguage('zh-Hant-TW'), 'zh');
  assert.equal(samples.preferredLanguage('en-US'), 'en');
  assert.equal(samples.preferredLanguage(undefined), 'en');
  const zh = samples.example('ember', samples.preferredLanguage('zh-CN'));
  const fold = samples.example('fold', samples.preferredLanguage('zh-CN'));
  assert.equal(zh.lang, 'zh');
  assert.equal(zh.options.title, '烬火群岛');
  assert.equal(fold.options.title, '赤铜山脊');
});

function poster(rows, options = {}, lang = 'en') {
  const g = G.grid(rows);
  return render(G.save({ g, kind: 'csv', lang, options: { ...G.defaults(g), ...options } }));
}

test('default poster groups preserve editable bands, levels and independent annotations', () => {
  const state = samples.example();
  const { svg, box } = P.render(state, C.build(state.g, state.options.step));
  assert.equal(box.width, 1008);
  assert.equal(box.height, 739);
  assert.equal((svg.match(/ data-min=/g) || []).length, 30);
  assert.equal((svg.match(/ data-level=/g) || []).length, 29);
  for (const id of ['caption', 'height-profile', 'line-labels', 'grid-marks', 'legend']) {
    assert.ok(svg.includes('id="' + id + '"'));
  }
  assert.match(svg, /fill-rule="evenodd"/);
  assert.doesNotMatch(svg, /NaN|Infinity|undefined/);
});

test('synthetic terrain generation is deterministic and rejects unknown samples', () => {
  const a = samples.example('ember');
  const b = samples.example('ember', 'zh');
  assert.deepEqual(a.g.rows, b.g.rows);
  assert.notEqual(a.options.title, b.options.title);
  assert.throws(() => samples.example('unknown'), { code: 'project' });
});

test('Chinese copper project round-trips and renders the expected caption', () => {
  assert.equal(G.save(G.open(copper)), copper);
  const svg = render(copper);
  assert.match(svg, /赤铜山脊/);
  assert.match(svg, /虚构地形/);
  assert.match(svg, /横向剖面/);
});

test('estuary example has the expected missing values and square-cell aspect', () => {
  const g = G.readCSV(example('estuary.csv'));
  assert.deepEqual([g.w, g.h, g.w * g.h - g.count], [17, 11, 4]);
  const frame = P.frame(g, true);
  assert.equal(frame.sx, frame.sy);
  assert.equal(frame.height, 798);
  assert.match(poster(g.rows), /4 BLANKS/);
});

test('flat field produces a single band, legend and no paths with invalid numbers', () => {
  const svg = poster([[3,3],[3,3]]);
  assert.equal((svg.match(/ data-min=/g) || []).length, 1);
  assert.doesNotMatch(svg, /data-level=|NaN|Infinity/);
  assert.match(svg, /id="legend"/);
});

test('hidden layers do not leave stray shapes in exported SVG', () => {
  const svg = poster([[0,2],[1,3]], { labels: false, marks: false, profile: false });
  assert.doesNotMatch(svg, /id="(?:grid-marks|line-labels|height-profile)"/);
  assert.match(svg, /id="contours"/);
});

test('profile marks isolated points and never bridges missing samples', () => {
  const svg = poster([[1,null,1], [1,2,3], [2,3,4]], { row: 0 });
  assert.equal((svg.match(/<circle /g) || []).length, 2);
  assert.match(poster([[null,null],[1,1],[2,2]], { row: 0 }), /No samples/);
});

test('XML-sensitive title and unit are only emitted as escaped text', () => {
  const svg = poster([[1,2],[3,4]], { title: '山 <tag> "a" & \'b\'', unit: '<&>' });
  assert.match(svg, /山 &lt;tag&gt; &quot;a&quot; &amp; &apos;b&apos;/);
  assert.match(svg, /&lt;&amp;&gt;/);
  assert.doesNotMatch(svg, /<tag>|<&>/);
});

test('whitespace-only titles fall back to the project language', () => {
  const rows = [[1,2],[1,2]];
  assert.match(poster(rows, { title: ' ' }), /Untitled/);
  assert.match(poster(rows, { title: ' ' }, 'zh'), /未命名/);
});

test('all color ramps include endpoints, clamp outliers and support flat grids', () => {
  for (const name of G.PALETTES) {
    assert.equal(P.ramp(name, -1), P.RAMPS[name][0]);
    assert.equal(P.ramp(name, 2), P.RAMPS[name].at(-1));
    assert.equal(P.bandColor(name, 12, 12, 12), P.ramp(name, .5));
    assert.match(P.ramp(name, .5), /^#[a-f0-9]{6}$/);
  }
});

test('landfall maps sea level to a fixed beach color on mixed-sign fields', () => {
  assert.equal(P.bandColor('landfall', 0, -1, 9), P.bandColor('landfall', 0, -9, 1));
  assert.notEqual(P.bandColor('landfall', 0, -1, 9), P.bandColor('landfall', 0, 0, 9));
});

test('single-file build embeds license, styles and all five scripts without network assets', () => {
  const html = inline();
  assert.match(html, /Permission is hereby granted/);
  assert.match(html, /<style>/);
  assert.equal((html.match(/<script>/g) || []).length, 5);
  assert.doesNotMatch(html, /<(script|link)[^>]*(src|href)="(?:https?:|src\/)/i);
  assert.equal(inline(), html);
});

function temp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'topoquilt-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
function cli(cwd, name, ...args) {
  return spawnSync(process.execPath, [path.join(root, 'tools', name + '.cjs'), ...args],
    { cwd, encoding: 'utf8' });
}

test('portable CLI creates nested output outside the source tree', t => {
  const dir = temp(t);
  const dest = path.join(dir, 'new folder', '离线.html');
  const result = cli(dir, 'inline', dest);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(fs.readFileSync(dest, 'utf8'), inline());
});

test('render CLI matches the in-process SVG exactly, including a UTF-8 BOM on input', t => {
  const dir = temp(t);
  fs.writeFileSync(path.join(dir, 'sample.json'), '\uFEFF' + copper);
  const result = cli(dir, 'render', 'sample.json', 'out.svg');
  assert.equal(result.status, 0, result.stderr);
  assert.equal(fs.readFileSync(path.join(dir, 'out.svg'), 'utf8'), render(copper));
});

test('render CLI refuses non-SVG destinations and incomplete argument lists', t => {
  const dir = temp(t);
  for (const args of [[], ['a.json'], ['a.json', 'b.png']]) {
    const result = cli(dir, 'render', ...args);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Usage:/);
  }
  assert.deepEqual(fs.readdirSync(dir), []);
});

test('invalid JSON, invalid UTF-8 and excessive files never overwrite an existing poster', t => {
  const dir = temp(t);
  const output = path.join(dir, 'out.svg');
  fs.writeFileSync(output, 'keep');
  for (const data of ['{}', Buffer.from([0xff]), Buffer.alloc(G.MAX_BYTES + 1)]) {
    fs.writeFileSync(path.join(dir, 'bad.json'), data);
    const result = cli(dir, 'render', 'bad.json', 'out.svg');
    assert.equal(result.status, 1);
    assert.match(result.stderr, /TopoQuilt:/);
    assert.equal(fs.readFileSync(output, 'utf8'), 'keep');
  }
});
