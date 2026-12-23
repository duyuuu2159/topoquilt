/* TopoQuilt | MIT | Two original synthetic fields, not surveyed geography. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./grid.js'));
  else root.QuiltSamples = factory(root.QuiltGrid);
})(globalThis, function (Grid) {
  'use strict';
  const NAMES = {
    ember: { en: 'Ember Isles', zh: '烬火群岛' },
    fold: { en: 'Copper Fold', zh: '赤铜山脊' }
  };

  function preferredLanguage(browserLanguage) {
    return /^zh(?:-|$)/i.test(String(browserLanguage || '')) ? 'zh' : 'en';
  }

  // Smooth value noise with an integer lattice hash. No global random state.
  function lattice(x, y, seed) {
    let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1597334677);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 2147483648 - 1;
  }
  const smooth = v => v * v * (3 - 2 * v);
  const lerp = (a, b, t) => a + (b - a) * t;
  function noise(x, y, scale, seed) {
    const u = x * scale * 16 / 9, v = y * scale;
    const i = Math.floor(u), j = Math.floor(v), tx = smooth(u - i), ty = smooth(v - j);
    return lerp(
      lerp(lattice(i, j, seed), lattice(i + 1, j, seed), tx),
      lerp(lattice(i, j + 1, seed), lattice(i + 1, j + 1, seed), tx), ty
    );
  }

  // x, y, radii and uplift of volcanic centres, from SW to NE.
  const vents = [
    [.240, .650, .140, .200, 588], [.420, .480, .180, .220, 846],
    [.386, .410, .060, .100, 490], [.600, .240, .115, .280, 745],
    [.740, .200, .090, .180, 741], [.860, .090, .080, .130, 440],
    [.150, .880, .100, .180, 548], [.160, .140, .060, .090, 700],
    [.068, .080, .040, .070, 310], [.740, .800, .120, .130, 725],
    [.860, .690, .072, .130, 421], [.910, .540, .034, .067, 330],
    [.551, .580, .044, .140, 230], [.480, .874, .039, .050, 372]
  ];

  function height(kind, x, y) {
    const warp = seed => noise(x, y, 5, seed) * .053 + noise(x, y, 11, seed + 1) * .023 +
      noise(x, y, 23, seed + 2) * .010 + noise(x, y, 43, seed + 3) * .004;
    const u = x + warp(479) * .5625, v = y + warp(138);
    const rough = 50 * noise(x, y, 6, 3) + 34 * noise(x, y, 12, 8) +
      18 * noise(x, y, 25, 1) + 8 * noise(x, y, 49, 4);
    if (kind === 'fold') {
      const f = 1.6 * u - .52 * v + .075 * Math.sin(12 * v + 5 * u);
      const ridge = 1 - Math.abs(Math.sin(f * 6 + .48));
      return 820 + 570 * ridge + 285 * Math.cos(f * 3 - 1.4) +
        120 * Math.cos(10 * (u + v)) + rough * 2.4;
    }
    return vents.reduce((value, [cx, cy, rx, ry, lift]) =>
      value + lift * Math.exp(-(((u - cx) / rx) ** 2 + ((v - cy) / ry) ** 2)),
    -282 + rough);
  }

  function example(kind = 'ember', lang = 'en') {
    if (!Object.hasOwn(NAMES, kind)) Grid.fail('project');
    const rows = Array.from({ length: 109 }, (_, y) =>
      Array.from({ length: 193 }, (_, x) => Math.round(height(kind, x / 192, y / 108))));
    const g = Grid.grid(rows);
    return { kind, lang, g, options: { ...Grid.defaults(g), title: NAMES[kind][lang], step: 50,
      unit: 'm', palette: kind === 'ember' ? 'landfall' : 'mesa' } };
  }

  return { NAMES, example, preferredLanguage };
});
