/* TopoQuilt | MIT | Marching squares + closed superlevel sets. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./grid.js'));
  else root.QuiltContours = factory(root.QuiltGrid);
})(globalThis, function (Grid) {
  'use strict';

  const MAX_LINKS = 260000;

  // Walk open isolines before cycles. Each directed edge is used exactly once.
  // A corner shared by two diagonally touching valid cells may have two exits:
  // either Euler tour gives the same even-odd fill, with no diagonal bridge.
  function stitch(edges, point, rings) {
    const outgoing = new Map();
    const inbound = new Set();
    for (const [a, b] of edges) {
      if (!outgoing.has(a)) outgoing.set(a, []);
      outgoing.get(a).push(b);
      inbound.add(b);
    }

    const paths = [];
    function walk(start) {
      let id = start;
      const coords = [point(id)];
      do {
        const list = outgoing.get(id);
        if (!list) break;
        id = list.pop();
        if (!list.length) outgoing.delete(coords.at(-1).id);
        coords.push(point(id));
      } while (id !== start);
      if (rings && id !== start) throw new Error('Unclosed superlevel boundary');
      // Equality can collapse two edge crossings onto the same vertex.
      // Distinct edge IDs control topology; remove coincident geometry only now.
      const points = [];
      for (const p of coords) {
        const last = points.at(-1);
        if (last && p.x === last.x && p.y === last.y) continue;
        if (rings && points.length > 1) {
          const prev = points.at(-2);
          if ((prev.x === last.x && last.x === p.x && (p.y - last.y) * (last.y - prev.y) > 0) ||
              (prev.y === last.y && last.y === p.y && (p.x - last.x) * (last.x - prev.x) > 0)) {
            points.pop();
          }
        }
        points.push(p);
      }
      if (points.length >= (rings ? 4 : 2)) paths.push(points);
    }

    if (!rings) {
      for (const [id] of edges) if (!inbound.has(id) && outgoing.has(id)) walk(id);
    }
    for (const [id] of edges) while (outgoing.has(id)) walk(id);
    return paths;
  }

  function trace(g, level, budget = { links: 0 }) {
    const { w, h, mask, values: v } = g, n = w * h;
    const cuts = [], borders = [], cache = new Map();
    // Vertices [0,n), horizontal edges [n,2n), vertical edges [2n,3n).
    // Neighbouring cells share IDs even at subpixel / exact-value crossings.
    function point(id) {
      if (!cache.has(id)) {
        const p = id % n;
        let x = p % w, y = Math.floor(p / w);
        if (id >= 2 * n) y += (level - v[p]) / (v[p + w] - v[p]);
        else if (id >= n) x += (level - v[p]) / (v[p + 1] - v[p]);
        cache.set(id, { id, x, y });
      }
      return cache.get(id);
    }
    function link(list, a, b) {
      if (++budget.links > MAX_LINKS) Grid.fail('complexity');
      list.push([a, b]);
    }

    for (let y = 0; y < h - 1; y++) {
      for (let x = 0; x < w - 1; x++) {
        const p = y * w + x;
        if (!mask[p]) continue;
        const a = v[p], b = v[p + 1], c = v[p + w + 1], d = v[p + w];
        const code = (a >= level ? 1 : 0) | (b >= level ? 2 : 0) |
          (c >= level ? 4 : 0) | (d >= level ? 8 : 0);
        if (!code) continue;
        const boundary = !mask[p - w] || !mask[p + 1] || !mask[p + w] || !mask[p - 1];
        if (code === 15 && !boundary) continue;
        const verts = [p, p + 1, p + w + 1, p + w];
        const edges = [n + p, 2 * n + p + 1, n + p + w, 2 * n + p];
        const high = [a >= level, b >= level, c >= level, d >= level];
        const crossings = [];
        const neighbors = [p - w, p + 1, p + w, p - 1];
        for (let i = 0; i < 4; i++) {
          const j = (i + 1) % 4;
          if (high[i] !== high[j]) crossings.push(i);
          // Only the part of the exposed face at or above this level closes
          // the fill. Exposed faces are NOT part of the editable isolines.
          if (!mask[neighbors[i]] && (high[i] || high[j])) {
            link(borders, high[i] ? verts[i] : edges[i], high[j] ? verts[j] : edges[i]);
          }
        }

        function cut(i, j, saddle = false) {
          if (!high[i]) [i, j] = [j, i];
          if (saddle) {
            // Exact bilinear tie: draw two branches touching at the saddle,
            // with separate IDs so the positive quadrants remain distinct.
            const id = 3 * n + 2 * p + (i < 2 ? 0 : 1);
            cache.set(id, { id, x: point(edges[0]).x, y: point(edges[1]).y });
            link(cuts, edges[i], id);
            link(cuts, id, edges[j]);
          } else link(cuts, edges[i], edges[j]);
        }
        if (crossings.length === 2) cut(crossings[0], crossings[1]);
        if (crossings.length === 4) {
          // Input and generated levels are multiples of 1e-6. Subtract
          // in integer space: decimal ties can look like tiny signed values
          // in floats, and the cross-products may exceed 53 bits.
          const scaled = v => BigInt(Math.round(v * 1e6));
          const t = scaled(level);
          const det = (scaled(a) - t) * (scaled(c) - t) - (scaled(b) - t) * (scaled(d) - t);
          const q = det === 0n ? 0 : det > 0n ? 1 : -1;
          // Asymptotic decider: the sign chooses which diagonal is connected.
          if (q > 0 || (q === 0 && code === 10)) {
            cut(0, 1, q === 0);
            cut(2, 3, q === 0);
          } else {
            cut(0, 3, q === 0);
            cut(1, 2, q === 0);
          }
        }
      }
    }
    return { level, lines: stitch(cuts, point, false),
      rings: stitch(cuts.concat(borders), point, true) };
  }

  function build(g, step) {
    const levels = Grid.levels(g, step);
    const budget = { links: 0 };
    const base = trace(g, g.min, budget).rings;
    const layers = levels.map(value => trace(g, value, budget));
    return { base, layers, links: budget.links };
  }

  return { trace, build, MAX_LINKS };
});
