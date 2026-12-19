'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('../src/grid.js');
const C = require('../src/contours.js');
const trace = (rows, level) => C.trace(G.grid(rows), level);
const xy = path => path.map(p => [p.x, p.y]);

function area(ring) {
  return ring.slice(1).reduce((s, p, i) => s + ring[i].x * p.y - p.x * ring[i].y, 0) / 2;
}
function checkRings(rings, g) {
  for (const r of rings) {
    assert.ok(r.length >= 4);
    assert.deepEqual(xy(r)[0], xy(r).at(-1));
    for (const p of r) {
      assert.ok(p.x >= 0 && p.x <= g.w - 1 && p.y >= 0 && p.y <= g.h - 1);
    }
  }
}

test('all 16 binary marching-squares cases: expected cuts, area and closed fills', () => {
  for (let code = 0; code < 16; code++) {
    const high = [1, 2, 4, 8].map(bit => Number(Boolean(code & bit)));
    const [a,b,c,d] = high;
    const g = G.grid([[a,b],[d,c]]);
    const { lines, rings } = C.trace(g, .5);
    const edges = high.filter((n,i) => high[(i + 1) % 4] !== n);
    assert.equal(lines.length * 2, edges.length, 'case ' + code);
    const count = high.reduce((s, n) => s + n);
    assert.equal(rings.reduce((s, r) => s + area(r), 0), [0, .125, .5, .875, 1][count]);
    checkRings(rings, g);
  }
});

test('a shared edge stitches one open isoline; border closure belongs only to the fill', () => {
  const { lines, rings } = trace([[0, 4], [0, 4], [0, 4]], 1);
  assert.equal(lines.length, 1);
  assert.deepEqual(xy(lines[0]), [[.25, 2], [.25, 1], [.25, 0]]);
  assert.equal(area(rings[0]), 1.5);
});

test('isolated summit produces a closed diamond rather than four disconnected edges', () => {
  const { lines, rings } = trace([[0,0,0], [0,2,0], [0,0,0]], 1);
  assert.equal(lines.length, 1);
  assert.equal(lines[0].length, 5);
  assert.equal(lines[0][0].id, lines[0].at(-1).id);
  assert.equal(area(rings[0]), .5);
});

test('depression produces oppositely wound inner ring; the outer frame is not a contour', () => {
  const { lines, rings } = trace([[2,2,2], [2,0,2], [2,2,2]], 1);
  assert.equal(lines.length, 1);
  assert.deepEqual(rings.map(area).sort((a,b) => a - b), [-.5, 4]);
});

test('a blank sample cuts out all four neighboring cells', () => {
  const rows = Array.from({ length: 5 }, () => Array(5).fill(3));
  rows[2][2] = null;
  const g = G.grid(rows);
  const { base, layers } = C.build(g, 1);
  assert.equal(g.cells, 12);
  assert.deepEqual(layers, []);
  assert.deepEqual(base.map(area).sort((a,b) => a - b), [-4, 16]);
});

test('disconnected regions stay separate across a missing column', () => {
  const { rings, lines } = trace([[0,0,null,0,0], [2,2,null,2,2]], 1);
  assert.equal(lines.length, 2);
  assert.deepEqual(rings.map(area), [.5, .5]);
});

test('diagonally touching valid cells do not fill the gap between them', () => {
  const g = G.grid([[1,1,null], [1,1,1], [null,1,1]]);
  const { base } = C.build(g, 1);
  checkRings(base, g);
  assert.equal(base.reduce((s, r) => s + area(r), 0), 2);
});

test('a single exact-level vertex is not a polygon or a zero-length isoline', () => {
  const { lines, rings } = trace([[1,0], [0,0]], 1);
  assert.deepEqual(lines, []);
  assert.deepEqual(rings, []);
});

test('stronger positive saddle diagonal connects high regions; weaker leaves two', () => {
  for (const [high, low, n] of [[2,-1,1], [1,-2,2]]) {
    for (const rows of [[[high, low], [low, high]], [[low, high], [high, low]]]) {
      const { lines, rings } = trace(rows, 0);
      assert.equal(rings.length, n);
      assert.deepEqual(lines.map(p => p.length), [2,2]);
    }
  }
});

for (const [desc, a, b, level] of [
  ['symmetric integer', 1, -1, 0],
  ['fractional', .4, .2, .3],
  ['reversed fractional', .1, .3, .2],
  ['large offset', 99999999.999998, 1e8, 99999999.999999]
]) {
  test(desc + ' saddle tie has distinct touching branches, not a diagonal shortcut', () => {
    const { lines, rings } = trace([[a,b], [b,a]], level);
    assert.equal(rings.length, 2);
    assert.deepEqual(lines.map(p => p.length), [3,3]);
    const [left, right] = lines.map(p => p[1]);
    assert.notEqual(left.id, right.id);
    assert.equal(left.x, right.x);
    assert.equal(left.y, right.y);
    assert.ok(Math.abs(left.x - .5) < .005 && Math.abs(left.y - .5) < .005);
  });
}

test('near tie with large products is still resolved to the correct side', () => {
  // N² - (N-1)(N+1) = 1 in millionths, despite identical rounded double products.
  const { rings, lines } = trace([[90000000, -89999999.999999], [-90000000.000001, 90000000]], 0);
  assert.equal(rings.length, 1);
  assert.deepEqual(lines.map(p => p.length), [2,2]);
});

test('noncentral bilinear tie touches at the intersection of opposite edge cuts', () => {
  const { lines } = trace([[2,-1],[-4,2]], 0);
  assert.deepEqual(xy(lines[0])[1], [2/3, 1/3]);
  assert.deepEqual(xy(lines[1])[1], [2/3, 1/3]);
});

test('seeded fields with ties and holes retain closed bounds and correct base cell area', () => {
  let seed = 42;
  const value = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) % 7);
  for (let i = 0; i < 60; i++) {
    const rows = Array.from({ length: 8 }, () => Array.from({ length: 9 }, () => {
      const v = value();
      return v === 6 ? null : v - 3;
    }));
    const g = G.grid(rows);
    const { base, layers } = C.build(g, 1);
    let prev = base.reduce((s, r) => s + area(r), 0);
    assert.equal(prev, g.cells);
    for (const { rings } of layers) {
      checkRings(rings, g);
      const current = rings.reduce((s, r) => s + area(r), 0);
      assert.ok(current >= -1e-8 && current <= prev + 1e-8);
      prev = current;
    }
  }
});

test('link budget counts both contour segments and exposed face closures', () => {
  const g = G.grid([[0,2], [0,2]]);
  const budget = { links: C.MAX_LINKS - 4 };
  C.trace(g, 1, budget);
  assert.equal(budget.links, C.MAX_LINKS);
  assert.throws(() => C.trace(g, 1, budget), { code: 'complexity' });
});
