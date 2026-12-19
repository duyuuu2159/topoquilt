/* TopoQuilt | MIT | Shared numeric model. Coordinates are zero-based samples. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.QuiltGrid = api;
})(globalThis, function () {
  'use strict';

  const SCALE = 1e6;
  const MAX_EDGE = 256;
  const MAX_LEVELS = 52;
  const MAX_BYTES = 2 * 1024 * 1024;
  const PALETTES = ['landfall', 'mesa', 'lagoon', 'ink'];
  const FLAGS = ['labels', 'marks', 'profile', 'square'];
  const DECIMAL = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;

  function fail(code, ...args) {
    const err = new RangeError([code, ...args].join(' '));
    err.code = code;
    err.args = args;
    throw err;
  }

  function validNumber(value, cap = 1e8) {
    return typeof value === 'number' && Number.isFinite(value) &&
      Math.abs(value) <= cap && Number(value.toFixed(6)) === value;
  }

  function readCSV(source) {
    // Deliberately a numeric matrix, not a general spreadsheet reader.
    if (typeof source !== 'string' || source.length > MAX_BYTES) fail('size');
    const lines = source.replace(/^\uFEFF/, '').split(/\r\n?|\n/);
    while (lines.length && !lines.at(-1).trim()) lines.pop();
    if (lines.length < 2 || lines.length > MAX_EDGE) fail('dimensions');
    return grid(lines.map((line, row) => {
      if (line.length > 64 * MAX_EDGE) fail('width', row + 1);
      const cells = line.split(',');
      if (cells.length < 2 || cells.length > MAX_EDGE) fail('width', row + 1);
      return cells.map((field, col) => {
        const text = field.trim();
        if (text === '' || /^NA$/i.test(text)) return null;
        const n = Number(text);
        if (text.length > 48 || !DECIMAL.test(text) || !validNumber(n) ||
            (n === 0 && /[1-9]/.test(text.split(/[Ee]/)[0]))) {
          fail('numeric', row + 1, col + 1);
        }
        return n === 0 ? 0 : n;
      });
    }));
  }

  function grid(rows) {
    if (!Array.isArray(rows) || rows.length < 2 || rows.length > MAX_EDGE ||
        !Array.isArray(rows[0]) || rows[0].length < 2 || rows[0].length > MAX_EDGE) {
      fail('dimensions');
    }
    const w = rows[0].length, h = rows.length;
    let min = Infinity, max = -Infinity, count = 0, cells = 0;
    const mask = new Uint8Array(w * h);
    const values = [];
    for (let y = 0; y < h; y++) {
      const line = rows[y];
      if (!Array.isArray(line) || line.length !== w) fail('width', y + 1);
      for (let x = 0; x < w; x++) {
        const n = line[x];
        values.push(n);
        if (n === null) continue;
        if (!validNumber(n)) fail('numeric', y + 1, x + 1);
        min = Math.min(min, n);
        max = Math.max(max, n);
        count++;
        if (x && y && line[x - 1] !== null && rows[y - 1][x] !== null &&
            rows[y - 1][x - 1] !== null) {
          mask[(y - 1) * w + x - 1] = 1;
          cells++;
        }
      }
    }
    if (!cells) fail('empty');
    return { w, h, min, max, count, cells, values, mask, rows };
  }

  // Multiples of the interval, strictly inside the range. Quantizing to
  // integer millionths avoids phantom contours at 0.1 + 0.2 and at zero.
  function levels(g, step) {
    if (!validNumber(step, 1e9) || step <= 0) fail('interval');
    const unit = Math.round(step * SCALE);
    const low = Math.floor(Math.round(g.min * SCALE) / unit) + 1;
    const high = Math.ceil(Math.round(g.max * SCALE) / unit) - 1;
    if (high - low + 1 > MAX_LEVELS) fail('dense', MAX_LEVELS);
    const result = [];
    for (let i = low; i <= high; i++) result.push(i * unit / SCALE || 0);
    return result;
  }

  function suggest(g, target = 25) {
    const span = Math.round((g.max - g.min) * SCALE);
    if (!span) return 1;
    const desired = Math.max(1, span / target);
    const decade = 10 ** Math.floor(Math.log10(desired));
    const factor = [1, 2, 2.5, 5, 10].reduce((best, v) =>
      Math.abs(v * decade - desired) < Math.abs(best * decade - desired) ? v : best);
    return Math.round(factor * decade) / SCALE;
  }

  function sample(g, x, y) {
    if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0 ||
        x > g.w - 1 || y > g.h - 1) return null;
    const x0 = Math.min(g.w - 2, Math.floor(x)), y0 = Math.min(g.h - 2, Math.floor(y));
    const dx = x - x0, dy = y - y0;
    const p = y0 * g.w + x0;
    const weights = [(1 - dx) * (1 - dy), dx * (1 - dy), (1 - dx) * dy, dx * dy];
    const indices = [p, p + 1, p + g.w, p + g.w + 1];
    let sum = 0;
    for (let i = 0; i < 4; i++) {
      if (!weights[i]) continue;
      const v = g.values[indices[i]];
      if (v === null) return null;
      sum += weights[i] * v;
    }
    return sum;
  }

  function defaults(g) {
    return {
      title: 'Untitled', unit: '', step: suggest(g), palette: 'landfall',
      labels: true, marks: true, profile: true, square: false,
      row: Math.floor((g.h - 1) / 2)
    };
  }

  function cleanText(value, max) {
    return typeof value === 'string' && value.length <= max &&
      !/[\u0000-\u001f\u007f\ud800-\udfff\ufffe\uffff]/u.test(value);
  }

  function settings(g, input) {
    if (!input || !cleanText(input.title, 54) || !cleanText(input.unit, 8) ||
        !PALETTES.includes(input.palette) ||
        !Number.isInteger(input.row) || input.row < 0 || input.row >= g.h ||
        FLAGS.some(k => typeof input[k] !== 'boolean')) fail('project');
    if (input.square && ((g.h - 1) / (g.w - 1) > 2 || (g.h - 1) / (g.w - 1) < 1 / 3)) {
      fail('aspect');
    }
    levels(g, input.step);
    const out = {};
    for (const key of Object.keys(defaults(g))) out[key] = input[key];
    return out;
  }

  function save(state) {
    const { g, options, kind, lang } = state;
    return JSON.stringify({ format: 'topoquilt', version: 1, lang, kind,
      options: settings(g, options), rows: g.rows });
  }

  function open(source) {
    if (typeof source !== 'string' || source.length > MAX_BYTES) fail('size');
    let doc;
    try { doc = JSON.parse(source.replace(/^\uFEFF/, '')); }
    catch { fail('project'); }
    if (!doc || doc.format !== 'topoquilt' || doc.version !== 1 ||
        !['en', 'zh'].includes(doc.lang) ||
        !['ember', 'fold', 'csv'].includes(doc.kind)) fail('project');
    const g = grid(doc.rows);
    return { g, options: settings(g, doc.options), kind: doc.kind, lang: doc.lang };
  }

  return { MAX_EDGE, MAX_LEVELS, MAX_BYTES, PALETTES, FLAGS,
    fail, readCSV, grid, levels, suggest, sample, defaults, settings, save, open };
});
