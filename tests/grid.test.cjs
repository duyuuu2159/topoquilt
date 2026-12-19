'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('../src/grid.js');

const plane = G.grid([[0, 2, 4], [4, 6, 8]]);
const state = () => ({ kind: 'csv', lang: 'en', g: plane, options: G.defaults(plane) });
const encode = patch => JSON.stringify({ ...JSON.parse(G.save(state())), ...patch });

test('CSV accepts BOM, CRLF, spaces, signed decimals and scientific notation', () => {
  const g = G.readCSV('\uFEFF .5 , +10e-1 , 4.\r\n 2, -0.00, -3 \r\n\r\n');
  assert.deepEqual(g.rows, [[.5, 1, 4], [2, 0, -3]]);
  assert.deepEqual([g.w, g.h, g.min, g.max, g.count, g.cells], [3, 2, -3, 4, 6, 2]);
});

test('blank and NA are gaps, not zero; mask requires four valid corners', () => {
  const g = G.readCSV('na,0,1,2\r,3,4,NA');
  assert.deepEqual(g.values, [null, 0, 1, 2, null, 3, 4, null]);
  assert.deepEqual([...g.mask], [0, 1, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual([g.count, g.cells, g.min, g.max], [5, 1, 0, 4]);
});

test('maximum square field fits; all interior cells are valid', () => {
  const n = G.MAX_EDGE;
  const g = G.grid(Array.from({ length: n }, () => Array(n).fill(1)));
  assert.equal(g.count, n * n);
  assert.equal(g.cells, (n - 1) ** 2);
});

for (const [desc, source, code, args] of [
  ['one row', '1,2', 'dimensions', []],
  ['too many rows', '1,2\n'.repeat(257), 'dimensions', []],
  ['too many columns', '1,'.repeat(256) + '0\n1,2', 'width', [1]],
  ['ragged row', '1,2\n1,2,3', 'width', [2]],
  ['internal blank line', '1,2\n\n2,3', 'width', [2]],
  ['no full cell', 'NA,1,NA\n2,3,4', 'empty', []],
  ['header', 'x,y\n1,2', 'numeric', [1, 1]],
  ['quoted number', '1,2\n"3",4', 'numeric', [2, 1]],
  ['hexadecimal', '1,2\n3,0x10', 'numeric', [2, 2]],
  ['non-finite', '1,Infinity\n3,4', 'numeric', [1, 2]],
  ['underflow', '1,2\n3,1e-999', 'numeric', [2, 2]],
  ['excess precision', '1,2\n3,0.0000001', 'numeric', [2, 2]],
  ['out of range', '1,2\n3,-100000001', 'numeric', [2, 2]],
  ['oversized input', 'x'.repeat(G.MAX_BYTES + 1), 'size', []]
]) {
  test('CSV rejects ' + desc + ' with location when applicable', () => {
    assert.throws(() => G.readCSV(source), { name: 'RangeError', code, args });
  });
}

test('bilinear samples agree with an affine plane, including last row and column', () => {
  for (let y = 0; y <= 1; y += .125) {
    for (let x = 0; x <= 2; x += .25) assert.equal(G.sample(plane, x, y), 2*x + 4*y);
  }
});

test('zero-weight gaps do not poison exact samples; interpolation never spans a gap', () => {
  const g = G.grid([[1, 2, null], [2, 3, 4]]);
  assert.equal(G.sample(g, 1, .5), 2.5);
  assert.equal(G.sample(g, 1.5, 1), 3.5);
  assert.equal(G.sample(g, 1.5, .5), null);
  for (const x of [-.1, 3, Infinity, NaN]) assert.equal(G.sample(g, x, .5), null);
});

test('contours are strictly interior multiples, not accumulated float steps', () => {
  assert.deepEqual(G.levels({ min: -.3, max: .3 }, .1), [-.2, -.1, 0, .1, .2]);
  assert.deepEqual(G.levels({ min: -3, max: -1 }, 1), [-2]);
  assert.deepEqual(G.levels({ min: 0, max: .000003 }, .000001), [.000001, .000002]);
  assert.deepEqual(G.levels({ min: 99999999.999998, max: 1e8 }, .000001), [99999999.999999]);
});

test('flat fields have no interior contours and still get a usable default interval', () => {
  const g = G.grid([[3,3], [3,3]]);
  assert.deepEqual(G.levels(g, G.suggest(g)), []);
});

test('52 contours fit, 53 fail without constructing an unbounded array', () => {
  assert.equal(G.levels({ min: 0, max: 53 }, 1).length, 52);
  assert.throws(() => G.levels({ min: 0, max: 54 }, 1), { code: 'dense', args: [52] });
  assert.throws(() => G.levels({ min: -1e8, max: 1e8 }, .000001), { code: 'dense' });
});

test('intervals must be positive, numeric, bounded and representable in millionths', () => {
  for (const step of [0, -1, '1', NaN, Infinity, .0000005, 1e9 + 1]) {
    assert.throws(() => G.levels(plane, step), { code: 'interval' });
  }
  assert.deepEqual(G.levels(plane, 1e9), []);
});

test('default intervals work over the supported range', () => {
  for (const max of [.000001, .000051, .009, .105, 1, 243.12, 1e8]) {
    const g = { min: -max, max };
    const levels = G.levels(g, G.suggest(g));
    assert.ok(levels.length > 0 && levels.length <= G.MAX_LEVELS);
  }
});

test('canonical project round trip keeps Unicode text and drops unknown options', () => {
  const doc = state();
  Object.assign(doc.options, { title: '河口 🌊', unit: '米', row: 1, profile: false });
  const source = G.save(doc);
  assert.equal(G.save(G.open('\uFEFF' + source)), source);
  const withExtra = encode({ options: { ...doc.options, extension: 42 } });
  assert.equal(G.save(G.open(withExtra)), source);
});

for (const [desc, patch, code] of [
  ['newer format', { version: 2 }, 'project'],
  ['other file type', { format: 'image' }, 'project'],
  ['unsupported language', { lang: 'fr' }, 'project'],
  ['unknown data kind', { kind: 'other' }, 'project'],
  ['non-numeric samples', { rows: [[1, '2'], [3, 4]] }, 'numeric'],
  ['ragged arrays', { rows: [[1, 2], [3]] }, 'width']
]) {
  test('project opening rejects ' + desc, () => assert.throws(() => G.open(encode(patch)), { code }));
}

test('project parse errors and byte limits have separate error codes', () => {
  assert.throws(() => G.open('{not json}'), { code: 'project' });
  assert.throws(() => G.open(' '.repeat(G.MAX_BYTES + 1)), { code: 'size' });
});

test('validate text, palette, booleans and row index on load and on save', () => {
  for (const patch of [{ title: 'a'.repeat(55) }, { title: 'a\tb' }, { title: '\ud800' },
    { unit: 'x'.repeat(9) }, { palette: 'unknown' }, { row: -1 }, { row: 2 }, { row: .5 },
    ...G.FLAGS.map(k => ({ [k]: 1 }))]) {
    const options = { ...G.defaults(plane), ...patch };
    assert.throws(() => G.open(encode({ options })), { code: 'project' });
    assert.throws(() => G.save({ ...state(), options }), { code: 'project' });
  }
});

test('square cells use sample intervals, not the number of samples, for aspect bounds', () => {
  for (const [w, h, valid] of [[4, 2, true], [2, 3, true], [5, 2, false], [2, 4, false]]) {
    const g = G.grid(Array.from({ length: h }, () => Array(w).fill(0)));
    const edit = () => G.settings(g, { ...G.defaults(g), square: true });
    if (valid) assert.equal(edit().square, true);
    else assert.throws(edit, { code: 'aspect' });
  }
});
