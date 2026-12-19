/* TopoQuilt | MIT | The SVG shown in the studio is the exported artwork. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./grid.js'));
  else root.QuiltPoster = factory(root.QuiltGrid);
})(globalThis, function (Grid) {
  'use strict';
  const RAMPS = {
    landfall: ['#104766', '#196787', '#24899f', '#56aeb6', '#8bcdcb', '#cae5d7',
      '#faedba', '#a9ce8e', '#4f9b7e', '#337b66', '#b3ba62', '#f1bf5f',
      '#f0984e', '#df6a3e', '#ba4e36', '#94373b', '#e99461', '#ffedbd'],
    mesa: ['#ffefc7', '#f7cf8d', '#edac63', '#e0894c', '#cb5f3b', '#a0443c',
      '#76394b', '#4f3048', '#282436'],
    lagoon: ['#07304e', '#065780', '#007c94', '#1f9ea0', '#5ebea4', '#98d2b1',
      '#c1e5ba', '#e7efbb', '#fff4d4'],
    ink: ['#1d1936', '#30345f', '#4a5594', '#7471ae', '#9d88b7', '#c399b1',
      '#e7ad99', '#fad193', '#ffedb5']
  };

  const num = v => String(+v.toFixed(3));
  const pretty = n => n === 0 ? '0' : String(n).replace('-', '−');
  const escapeXML = s => String(s).replace(/[&<>"']/g,
    c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]);

  function ramp(name, t) {
    const colors = RAMPS[name];
    const x = Math.max(0, Math.min(1, t)) * (colors.length - 1);
    const i = Math.min(colors.length - 2, Math.floor(x));
    let result = '#';
    for (const j of [1, 3, 5]) {
      const a = parseInt(colors[i].slice(j, j + 2), 16);
      const b = parseInt(colors[i + 1].slice(j, j + 2), 16);
      result += Math.round(a + (b - a) * (x - i)).toString(16).padStart(2, '0');
    }
    return result;
  }

  function bandColor(name, value, min, max) {
    let t = min === max ? .5 : (value - min) / (max - min);
    // Landfall breaks at zero only when both signs occur in the data.
    if (name === 'landfall' && min < 0 && max > 0) {
      t = value < 0 ? 5.6 / 17 * (1 - value / min) : (6 + 11 * value / max) / 17;
    }
    return ramp(name, t);
  }

  function frame(g, square) {
    const width = 1008, x = 34, y = 128, w = 940;
    const h = square ? w * (g.h - 1) / (g.w - 1) : 528.75;
    return { width, height: Math.ceil(y + h + 82), x, y, w, h,
      sx: w / (g.w - 1), sy: h / (g.h - 1) };
  }

  function vector(paths, box, close = false) {
    return paths.map(path => {
      const closed = close || path[0].id === path.at(-1).id;
      const end = path.length - (closed ? 1 : 0);
      let data = 'M';
      for (let i = 0; i < end; i++) {
        const p = path[i];
        data += (i ? ' ' : '') + num(p.x * box.sx) + ',' + num(p.y * box.sy);
      }
      return data + (closed ? 'Z' : '');
    }).join('');
  }

  function profile(state) {
    const { options: o, g, lang } = state;
    if (!o.profile) return '';
    const zh = lang === 'zh';
    const row = g.rows[o.row];
    const baseline = 68;
    let area = '', path = '', start = 0, last = 0, single = '';
    function flush() {
      if (path) {
        if (last === start) single += `<circle cx="${last}" cy="${path.split(',')[1]}" r="2.2"/>`;
        else area += path + `L${last},${baseline}H${start}Z`;
      }
      path = '';
    }
    row.forEach((value, i) => {
      if (value === null) { flush(); return; }
      const x = num(i / (g.w - 1) * 302);
      const t = g.max === g.min ? .5 : (value - g.min) / (g.max - g.min);
      const y = num(baseline - (4 + t * 44));
      if (!path) start = x;
      path += (path ? 'L' : 'M') + x + ',' + y;
      last = x;
    });
    flush();
    return `<g id="height-profile" transform="translate(672,33)">
      <text text-anchor="end" x="302" y="9" font-size="11.5" font-weight="700" letter-spacing="2.2">${zh ? '横向剖面' : 'TRANSECT'}  /  Y ${o.row}</text>
      <path stroke="#8e9d87" stroke-width=".8" d="M0,68H302"/>
      <g fill="#216b58">${area ? `<path d="${area}"/>` : ''}${single}</g>
      ${!single && !area ? `<text x="302" y="49" text-anchor="end" font-size="15">${zh ? '无样本' : 'No samples'}</text>` : ''}
    </g>`;
  }

  // Sparse labels on long paths. Use local tangents and conservative circular
  // clearance so labels remain legible after rotation and never hit the frame.
  function labelLayer(layers, step, box) {
    const occupied = [];
    let output = '';
    for (const layer of layers) {
      if (Math.round(layer.level / step) % 5 !== 0) continue;
      const value = pretty(layer.level);
      const radius = 11 + value.length * 4;
      let count = 0;
      for (const path of layer.lines) {
        const points = path.map(p => [p.x * box.sx, p.y * box.sy]);
        let length = 0;
        const lengths = points.map(([x, y], i) => {
          if (i) length += Math.hypot(x - points[i - 1][0], y - points[i - 1][1]);
          return length;
        });
        if (length < radius * 4) continue;
        function at(t) {
          const i = Math.max(1, lengths.findIndex(v => v >= t));
          const fraction = (t - lengths[i - 1]) / (lengths[i] - lengths[i - 1]);
          return points[i].map((v, j) => v * fraction + points[i - 1][j] * (1 - fraction));
        }
        for (const fraction of [.39, .66, .22, .57, .79]) {
          const s = length * fraction;
          const [x, y] = at(s);
          if (Math.min(x, box.w - x, y, box.h - y) < radius ||
              occupied.some(([u, v, r]) => Math.hypot(x - u, y - v) < radius + r + 66)) continue;
          const a = at(s - radius * .8), b = at(s + radius * .8);
          if (Math.hypot(a[0] - b[0], a[1] - b[1]) < radius * 1.35) continue;
          let angle = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI;
          if (angle > 90) angle -= 180;
          if (angle < -90) angle += 180;
          occupied.push([x, y, radius]);
          output += `<text transform="translate(${num(x)},${num(y)}) rotate(${num(angle)})" y="4.5">${value}</text>`;
          count++;
          break;
        }
        if (count >= 3 || occupied.length >= 17) break;
      }
      if (occupied.length >= 17) break;
    }
    return `<g id="line-labels" fill="#193432" stroke="#fff9e5" stroke-width="3.6" stroke-linejoin="round" paint-order="stroke" font-size="14" font-weight="bold" text-anchor="middle">${output}</g>`;
  }

  function marks(box) {
    let crosses = '', ticks = '';
    for (let i = 1; i < 10; i++) {
      const x = num(box.w * i / 10);
      ticks += `M${x},0v-5M${x},${num(box.h)}v5`;
      for (let j = 1; j < 6; j++) {
        const y = num(box.h * j / 6);
        crosses += `M${x},${y}m-3.7,0h7.4m-3.7,-3.7v7.4`;
        if (i === 1) ticks += `M0,${y}h-5M${box.w},${y}h5`;
      }
    }
    return `<g id="grid-marks" stroke="#193c35" fill="none"><path opacity=".68" d="${ticks}"/><path opacity=".58" stroke-width="1.25" d="${crosses}"/></g>`;
  }

  function legend(state, colors, values, box) {
    const { g, options: o, lang } = state;
    const zh = lang === 'zh';
    const width = 517;
    const span = g.max - g.min;
    const pos = v => span ? width * (v - g.min) / span : 0;
    const bars = colors.map((color, i) => {
      const x = pos(values[i]), end = i === colors.length - 1 ? width : pos(values[i + 1]);
      return `<rect x="${num(x)}" width="${num(end - x + .15)}" height="14" fill="${color}"/>`;
    }).join('');
    const ticks = [g.min];
    if (span) ticks.push(g.max);
    if (span) {
      const candidates = values.slice(1).sort((a, b) => (a === 0 ? -1 : b === 0 ? 1 :
        (Math.abs(Math.round(a / o.step)) % 5) - (Math.abs(Math.round(b / o.step)) % 5)));
      for (const v of candidates) {
        if (ticks.every(t => Math.abs(pos(v) - pos(t)) > Math.max(99, (pretty(t).length + pretty(v).length) * 6 + 28))) ticks.push(v);
      }
    }
    const text = ticks.map((t, i) =>
      `<text x="${num(pos(t))}" y="35" text-anchor="${i === 0 ? 'start' : i === 1 ? 'end' : 'middle'}">${pretty(t)}</text>`).join('');
    const blanks = g.w * g.h - g.count;
    const line1 = zh ? `样本网格  /  ${g.w} × ${g.h}` : `${g.w} × ${g.h}  /  SAMPLE GRID`;
    const line2 = zh ? `${g.count} 个数值   ·   ${blanks} 个空值` :
      `${g.count.toLocaleString('en-US')} VALUES   ·   ${blanks.toLocaleString('en-US')} BLANKS`;
    return `<g id="legend" transform="translate(34,${num(box.y + box.h + 23)})">
      ${bars}<g font-family="Consolas, monospace" font-size="13.5">${text}</g>
      <text x="535" y="13" font-size="15" font-weight="bold">${escapeXML(o.unit)}</text>
      <g text-anchor="end"><text x="940" y="12" font-size="14" font-weight="bold" letter-spacing="1.6">${line1}</text>
      <text x="940" y="34" font-size="12.5" letter-spacing="1.1">${line2}</text></g>
    </g>`;
  }

  function render(state, geometry) {
    const { g, options: o, lang, kind } = state;
    const zh = lang === 'zh';
    const box = frame(g, o.square);
    const { layers, base } = geometry;
    const values = [g.min, ...layers.map(l => l.level)];
    const colors = values.map(v => bandColor(o.palette, v, g.min, g.max));
    const title = escapeXML(o.title.trim() || (zh ? '未命名' : 'Untitled'));
    const unit = escapeXML(o.unit);
    const source = kind === 'csv' ? (zh ? '导入网格' : 'IMPORTED GRID') :
      (zh ? '虚构地形' : 'FICTIONAL TERRAIN');
    const textWidth = [...o.title].reduce((w, c) => w + (/[^\x00-\x7f]|[MW@%]/.test(c) ? 1.08 : .68), 0);
    const titleSize = Math.min(57, (o.profile ? 594 : 913) / Math.max(textWidth, 1));
    const fills = [base, ...layers.map(l => l.rings)].map((rings, i) => {
      if (!rings.length) return '';
      return `<path id="band-${i}" data-min="${values[i]}" fill="${colors[i]}" d="${vector(rings, box, true)}"/>`;
    }).join('\n');
    const lines = layers.map((l, i) => {
      if (!l.lines.length) return '';
      const major = Math.round(l.level / o.step) % 5 === 0;
      return `<path id="level-${i + 1}" data-level="${l.level}" stroke-width="${major ? 1.18 : .68}" stroke-opacity="${major ? .71 : .49}" d="${vector(l.lines, box)}"/>`;
    }).join('\n');
    const desc = `${source} / ${g.w} × ${g.h} / ${g.min} … ${g.max} ${unit}`;
    const interval = zh ? `等值间距 ${o.step} ${unit}` : `${o.step} ${unit} INTERVALS`;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${box.width}" height="${box.height}" viewBox="0 0 ${box.width} ${box.height}" role="img" aria-labelledby="map-name map-description" font-family="Arial, Microsoft YaHei, sans-serif" fill="#16312f">
  <title id="map-name">${title}</title><desc id="map-description">${desc}</desc>
  <rect width="100%" height="100%" fill="#fffcf1"/>
  <g id="caption"><text x="32" y="79" font-family="Georgia, SimSun, serif" font-size="${num(titleSize)}">${title}</text>
    <text x="35" y="105" font-size="12.5" font-weight="bold" letter-spacing="2.25">${source}   /   ${interval}</text>
  </g>
  ${profile(state)}
  <g id="terrain" transform="translate(${box.x},${box.y})">
    <g id="bands" fill-rule="evenodd">${fills}</g>
    <g id="contours" fill="none" stroke="#173835" stroke-linejoin="round" stroke-linecap="round">${lines}</g>
    ${o.marks ? marks(box) : ''}
    ${o.labels ? labelLayer(layers, o.step, box) : ''}
  </g>
  ${legend(state, colors, values, box)}
</svg>`;
    return { svg, box };
  }

  return { RAMPS, num, pretty, escapeXML, ramp, bandColor, frame, render };
});
