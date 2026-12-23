/* TopoQuilt | MIT | Local editor. Geometry is shared between purely visual edits. */
((Grid, Contours, Samples, Poster) => {
  'use strict';
  const $ = id => document.getElementById(id);
  const all = selector => [...document.querySelectorAll(selector)];
  const text = (id, value) => { $(id).textContent = value; };
  const copy = {
    undo: ['Undo (Ctrl+Z)', '撤销 (Ctrl+Z)'],
    redo: ['Redo (Ctrl+Shift+Z)', '重做 (Ctrl+Shift+Z)'],
    language: ['切换到中文', 'Switch to English'], switchLang: ['中文', 'EN'],
    open: ['Open project', '打开项目'], save: ['Save', '保存'],
    openProject: ['Open a TopoQuilt JSON project', '打开 TopoQuilt JSON 项目'],
    saveProject: ['Save project (Ctrl+S)', '保存项目 (Ctrl+S)'],
    export: ['Export', '导出'], svg: ['Editable vector', '可编辑矢量图'], csv: ['Source grid', '原始网格'],
    inspect: ['Inspect height with the pointer or arrow keys. Enter sets the profile row.', '用指针或方向键查看高度，回车键选取剖面行。'],
    zoomIn: ['Zoom in', '放大'], zoomOut: ['Zoom out', '缩小'],
    resetZoom: ['Reset to 100% of fit', '恢复至适应大小的 100%'], fit: ['Fit poster', '适应窗口'],
    terrain: ['Terrain', '地形'], import: ['Import CSV', '导入 CSV'],
    csvKind: ['Imported grid', '导入网格'], sampleKind: ['Fictional terrain', '虚构地形'],
    grid: ['grid', '网格'], ramp: ['Color ramp', '分层配色'], contours: ['Contours', '等高线'],
    landfall: ['Landfall', '海岸'], mesa: ['Desert', '赤漠'], lagoon: ['Lagoon', '潟湖'], ink: ['Night ink', '夜墨'],
    interval: ['Interval', '等值间距'], labels: ['Contour labels', '等高线标注'],
    marks: ['Grid marks', '网格刻度'], profile: ['Elevation profile', '高程剖面'],
    poster: ['Poster', '海报'], title: ['Title', '标题'], unit: ['Unit', '单位'],
    square: ['Square grid cells', '等比例网格'], row: ['Profile row', '剖面行'],
    probeHelp: ['Click the map to move the profile. X and Y start at 0 in the upper left.',
      '点击地图调整剖面行。X、Y 坐标从左上角的 0 开始。'],
    aspect: ['Square cells need a width-to-height ratio between 1:2 and 3:1. Using a 16:9 frame.',
      '等比例网格的宽高比须介于 1:2 与 3:1 之间。当前采用 16:9 画幅。'],
    close: ['Close', '关闭'],
    format: ['Paste a numeric matrix or load a UTF-8 CSV (up to 2 MiB). Use 2–256 rows and columns, no headers. Leave gaps empty or use NA.',
      '粘贴数字矩阵或读取不超过 2 MiB 的 UTF-8 CSV 文件。行、列各 2–256，不含表头。缺失值请留空或填写 NA。'],
    browse: ['Choose file', '选择文件'], paste: ['Grid data', '网格数据'], apply: ['Use this grid', '使用此网格'],
    invalid: ['Could not read the file.', '无法读取文件。'], project: ['Invalid TopoQuilt project or unsupported version.', 'TopoQuilt 项目无效或版本不支持。'],
    dimensions: ['Use 2–256 rows and 2–256 columns.', '行数和列数均须介于 2 至 256 之间。'],
    size: ['Maximum file size is 2 MiB.', '文件不得超过 2 MiB。'],
    width: ['Row {0}: check the column count or row length.', '第 {0} 行：请检查列数或行长度。'],
    numeric: ['Row {0}, column {1}: use a number within ±100000000 with up to 6 decimal places, or NA.',
      '第 {0} 行第 {1} 列：请填写 ±100000000 以内、至多 6 位小数的数值或 NA。'],
    intervalError: ['Use a positive interval up to 10⁹ with at most 6 decimals.', '间距须为正数，不超过 10⁹，最多 6 位小数。'],
    dense: ['More than {0} contours. Increase the interval.', '等高线层数超过 {0}，请增大间距。'],
    empty: ['At least one 2 × 2 block must contain four numbers.', '至少需要一组完整的 2 × 2 数值。'],
    complexity: ['Too many edges. Increase the interval or use a smaller grid.', '边线过多，请增大间距或缩小网格。'],
    raster: ['PNG rendering failed. Try SVG instead.', 'PNG 渲染失败，请改用 SVG。'],
    opened: ['Project opened', '已打开项目'], imported: ['CSV imported', '已导入 CSV'],
    untitled: ['Untitled', '未命名'], download: ['Download started', '已开始下载']
  };

  const linkedLocale = new URLSearchParams(location.search).get('lang')?.toLowerCase();
  const linkedLanguage = ['zh', 'zh-cn', 'zh-hans'].includes(linkedLocale) ? 'zh'
    : linkedLocale === 'en' ? 'en' : null;
  const language = linkedLanguage ?? Samples.preferredLanguage(navigator.language);
  const samples = { ember: Samples.example('ember', language), fold: Samples.example('fold', language) };
  let state = samples.ember;
  let geom, artwork, toastTimer, editKey;
  let cursor = { x: 96, y: 54 }, zoom = 1;
  const undo = [], redo = [];
  const t = key => copy[key][state.lang === 'zh' ? 1 : 0];
  function notice(message, error = false) {
    clearTimeout(toastTimer);
    text('toast', message);
    $('toast').classList.toggle('error', error);
    $('toast').hidden = false;
    toastTimer = setTimeout(() => { $('toast').hidden = true; }, error ? 4800 : 1800);
  }
  function errorText(e) {
    const key = e.code === 'interval' ? 'intervalError' : e.code;
    return t(Object.hasOwn(copy, key) ? key : 'invalid').replace(/\{(\d+)\}/g, (_, i) => e.args[i]);
  }
  function thumbnail(canvas, { g, options }) {
    const ctx = canvas.getContext('2d');
    const { width, height } = canvas;
    const pixels = ctx.createImageData(width, height);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const v = Grid.sample(g, x / (width - 1) * (g.w - 1), y / (height - 1) * (g.h - 1));
        const color = v === null ? '#fffcf1' : Poster.bandColor(options.palette, v, g.min, g.max);
        const i = (y * width + x) * 4;
        for (let c = 0; c < 3; c++) pixels.data[i + c] = parseInt(color.slice(2 * c + 1, 2 * c + 3), 16);
        pixels.data[i + 3] = 255;
      }
    }
    ctx.putImageData(pixels, 0, 0);
  }

  function localize() {
    document.documentElement.lang = state.lang === 'zh' ? 'zh-CN' : 'en';
    document.title = 'TopoQuilt — ' + (state.lang === 'zh' ? '等高线海报工作室' : 'Contour poster studio');
    for (const el of all('[data-t]')) el.textContent = t(el.dataset.t);
    for (const el of all('[data-tip]')) {
      el.setAttribute('aria-label', t(el.dataset.tip));
      if (!el.matches('.workspace, #paper')) el.title = t(el.dataset.tip);
    }
    $('export').setAttribute('aria-label', t('export'));
    for (const b of all('[data-kind]')) b.querySelector('b').textContent = Samples.NAMES[b.dataset.kind][state.lang];
  }

  // Slider: map the useful range (about 48 to 2 levels) to a log scale.
  function bounds(g) {
    const low = Math.max(.000001, (g.max - g.min) / 48);
    return [low, Math.max(low, (g.max - g.min) / 2)];
  }
  function slider(id, max, value, label) {
    const input = $(id);
    input.max = max;
    input.value = value;
    input.style.setProperty('--pos', input.value / max * 100 + '%');
    input.setAttribute('aria-valuetext', label);
  }
  function sync() {
    const { options: o, kind, g, lang } = state;
    const unit = o.unit ? ' ' + o.unit : '';
    const name = kind === 'csv' ? o.title.trim() || t('untitled') : Samples.NAMES[kind][lang];
    text('source-name', name);
    text('source-kind', t(kind === 'csv' ? 'csvKind' : 'sampleKind'));
    text('grid', g.w + ' × ' + g.h + ' ' + t('grid'));
    text('range', Poster.pretty(g.min) + ' … ' + Poster.pretty(g.max) + unit);
    text('step-unit', o.unit);
    text('row-number', 'Y ' + o.row);
    const { width, height } = artwork.box;
    text('png-size', width * 2 + ' × ' + height * 2 + ' px');
    for (const key of ['title', 'unit']) if ($(key).value !== o[key]) $(key).value = o[key];
    for (const key of Grid.FLAGS) $(key).checked = o[key];
    for (const b of all('[data-ramp]')) b.setAttribute('aria-pressed', String(b.dataset.ramp === o.palette));
    $('interval').value = o.step;
    $('interval').style.width = Math.max(6, String(o.step).length + 1) + 'ch';
    const [low, high] = bounds(g);
    slider('step', 100, low === high ? 0 : Math.round(Math.log(o.step / low) / Math.log(high / low) * 100), o.step + unit);
    $('step').disabled = low === high;
    slider('row', g.h - 1, o.row, 'Y ' + o.row);
    $('row-controls').hidden = !o.profile;
    const ratio = (g.w - 1) / (g.h - 1);
    $('square').disabled = ratio < .5 || ratio > 3;
    text('aspect-note', $('square').disabled ? t('aspect') : '');
    $('undo').disabled = !undo.length;
    $('redo').disabled = !redo.length;
    probe(cursor.x, cursor.y, false);
  }
  function fit() {
    const el = $('viewport'), style = getComputedStyle(el);
    const { width, height } = artwork.box;
    const availW = el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const availH = el.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
    const scale = Math.max(.01, Math.min(availW / width, availH / height));
    $('paper').style.width = Math.floor(width * scale * zoom) + 'px';
    text('percent', Math.round(zoom * 100) + '%');
    $('minus').disabled = zoom <= .5;
    $('plus').disabled = zoom >= 4;
  }
  function setZoom(next) {
    const el = $('viewport'), ratio = next / zoom;
    zoom = next;
    fit();
    el.scrollLeft = (el.scrollLeft + el.clientWidth / 2) * ratio - el.clientWidth / 2;
    el.scrollTop = (el.scrollTop + el.clientHeight / 2) * ratio - el.clientHeight / 2;
  }
  function probe(x, y, show = true) {
    const { g, options } = state;
    if (x < 0 || y < 0 || x > g.w - 1 || y > g.h - 1) { $('probe').hidden = true; return; }
    cursor = { x, y };
    const v = Grid.sample(g, x, y);
    const digits = Math.min(6, Math.max(1, 2 - Math.floor(Math.log10(options.step))));
    const z = v === null ? 'NA' : Poster.pretty(+v.toFixed(digits)) + (options.unit ? ' ' + options.unit : '');
    const sep = window.innerWidth < 880 ? '  ' : '     ';
    text('readout', 'X ' + +x.toFixed(1) + sep + 'Y ' + +y.toFixed(1) + sep + 'Z ' + z);
    const box = artwork.box;
    $('probe').style.left = (box.x + x * box.sx) / box.width * 100 + '%';
    $('probe').style.top = (box.y + y * box.sy) / box.height * 100 + '%';
    $('probe').hidden = !show;
  }
  function pointer(e) {
    const r = $('paper').getBoundingClientRect(), b = artwork.box;
    probe(((e.clientX - r.x) * b.width / r.width - b.x) / b.sx,
      ((e.clientY - r.y) * b.height / r.height - b.y) / b.sy);
  }
  function selectRow() {
    if (state.options.profile) change({ row: Math.round(cursor.y) });
  }

  // Validate and render first: a rejected edit never replaces a good document.
  function display(next, key = '', mode = 'push') {
    const prev = state;
    const fresh = !geom || state.g !== next.g;
    const options = Grid.settings(next.g, next.options);
    const shape = fresh || options.step !== state.options.step ? Contours.build(next.g, options.step) : geom;
    const picture = Poster.render(next, shape);
    if (mode === 'push') {
      if (!key || key !== editKey) undo.push(prev);
      if (undo.length > 36) undo.shift();
      redo.length = 0;
    }
    editKey = key;
    state = next;
    geom = shape;
    artwork = picture;
    $('art').innerHTML = picture.svg;
    if (fresh) {
      zoom = 1;
      cursor = { x: (state.g.w - 1) / 2, y: options.row };
    }
    if (fresh || prev.lang !== state.lang) localize();
    if (fresh || prev.options.palette !== options.palette) thumbnail($('preview'), state);
    sync();
    fit();
  }
  function change(patch, key = '') {
    if (Object.keys(patch).every(k => state.options[k] === patch[k])) { sync(); return; }
    try { display({ ...state, options: { ...state.options, ...patch } }, key); }
    catch (e) { sync(); notice(errorText(e), true); }
  }
  function restore(from, to) {
    if (!from.length) return;
    to.push(state);
    display(from.pop(), '', 'restore');
  }

  const menus = { exports: 'export', samples: 'source-select' };
  function closeMenus(focus = false) {
    for (const [id, btn] of Object.entries(menus)) {
      if (focus && !$(id).hidden) $(btn).focus();
      $(id).hidden = true;
      $(btn).setAttribute('aria-expanded', 'false');
    }
  }
  for (const [id, btn] of Object.entries(menus)) {
    $(btn).onclick = () => {
      const show = $(id).hidden;
      closeMenus();
      if (show) {
        $(id).hidden = false;
        $(btn).setAttribute('aria-expanded', 'true');
        $(id).querySelector('button').focus({ preventScroll: true });
      }
    };
  }
  document.addEventListener('click', e => {
    if (!e.target.closest('#export, #source-select')) closeMenus(Boolean(e.target.closest('.menu')));
  });
  document.addEventListener('focusin', e => { if (!e.target.closest('.anchor')) closeMenus(); });
  for (const b of all('[data-kind]')) {
    const sample = samples[b.dataset.kind];
    thumbnail(b.querySelector('canvas'), sample);
    b.onclick = () => display({ ...sample, lang: state.lang, options: {
      ...sample.options, title: Samples.NAMES[sample.kind][state.lang] } });
  }
  for (const name of Grid.PALETTES) {
    const b = document.createElement('button');
    b.dataset.ramp = name;
    b.innerHTML = '<i></i><span></span><svg aria-hidden="true"><use href="#i-check"/></svg>';
    b.querySelector('span').dataset.t = name;
    const colors = Poster.RAMPS[name];
    const stops = colors.map((c, i) => c + ' ' + i / colors.length * 100 + '% ' + (i + 1) / colors.length * 100 + '%');
    b.firstChild.style.background = 'linear-gradient(90deg,' + stops.join(',') + ')';
    b.onclick = () => change({ palette: name });
    $('ramps').append(b);
  }
  $('lang').onclick = () => {
    const lang = state.lang === 'en' ? 'zh' : 'en';
    const names = Samples.NAMES[state.kind];
    const options = { ...state.options };
    if (names && options.title === names[state.lang]) options.title = names[lang];
    display({ ...state, lang, options });
  };
  for (const key of ['title', 'unit']) {
    $(key).oninput = e => { if (!e.isComposing) change({ [key]: e.target.value }, key); };
    $(key).oncompositionend = e => change({ [key]: e.target.value }, key);
    $(key).onblur = () => { editKey = ''; };
  }
  for (const key of Grid.FLAGS) $(key).onchange = e => change({ [key]: e.target.checked });
  $('interval').onchange = e => {
    const s = e.target.value.trim();
    change({ step: /^[+]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(s) ? Number(s) : NaN });
  };
  $('interval').onkeydown = e => {
    if (e.key === 'Escape') $('interval').value = state.options.step;
    if (['Enter', 'Escape'].includes(e.key)) $('interval').blur();
  };
  $('step').oninput = e => {
    const [lo, hi] = bounds(state.g);
    const step = lo * (hi / lo) ** (Number(e.target.value) / 100);
    change({ step: Math.ceil(step * 1e6) / 1e6 }, 'step');
  };
  $('row').oninput = e => change({ row: Number(e.target.value) }, 'row');
  for (const key of ['step', 'row']) $(key).onchange = () => { editKey = ''; };

  $('paper').onpointermove = pointer;
  $('paper').onclick = e => { pointer(e); if (!$('probe').hidden) selectRow(); };
  $('paper').onpointerleave = $('paper').onblur = () => { $('probe').hidden = true; };
  $('paper').onkeydown = e => {
    if (e.key === 'Enter') { selectRow(); return; }
    if (!e.key.startsWith('Arrow')) return;
    e.preventDefault();
    const dx = (e.key === 'ArrowRight') - (e.key === 'ArrowLeft');
    const dy = (e.key === 'ArrowDown') - (e.key === 'ArrowUp');
    probe(Math.min(state.g.w - 1, Math.max(0, Math.round(cursor.x) + dx)),
      Math.min(state.g.h - 1, Math.max(0, Math.round(cursor.y) + dy)));
    $('probe').scrollIntoView({ block: 'nearest', inline: 'nearest' });
  };
  $('minus').onclick = () => setZoom(Math.max(.5, zoom - .25));
  $('plus').onclick = () => setZoom(Math.min(4, zoom + .25));
  $('percent').onclick = $('fit').onclick = () => setZoom(1);
  $('undo').onclick = () => restore(undo, redo);
  $('redo').onclick = () => restore(redo, undo);

  async function read(input) {
    const file = input.files[0];
    input.value = '';
    if (file.size > Grid.MAX_BYTES) Grid.fail('size');
    return new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
  }
  $('open').onclick = () => $('open-file').click();
  $('open-file').onchange = async e => {
    if (!e.target.files.length) return;
    try {
      display(Grid.open(await read(e.target)));
      notice(t('opened'));
    } catch (err) { notice(errorText(err), true); }
  };
  let csvName;
  $('import').onclick = () => {
    csvName = '';
    $('paste').value = '';
    text('csv-error', '');
    $('csv-dialog').showModal();
    $('paste').focus();
  };
  $('cancel').onclick = () => $('csv-dialog').close();
  $('browse').onclick = () => $('csv-file').click();
  $('csv-file').onchange = async e => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const body = await read(e.target);
      $('paste').value = body;
      csvName = file.name.replace(/\.csv$/i, '').slice(0, 54).replace(/[\ud800-\udfff]$/u, '');
      text('csv-error', '');
    } catch (err) { text('csv-error', errorText(err)); }
  };
  $('apply-csv').onclick = () => {
    try {
      const raw = $('paste').value;
      if (new Blob([raw]).size > Grid.MAX_BYTES) Grid.fail('size');
      const g = Grid.readCSV(raw);
      const options = { ...Grid.defaults(g), title: csvName || t('untitled') };
      // High frequency fields can exceed the path budget even at 25 levels.
      for (;;) {
        try { display({ kind: 'csv', lang: state.lang, g, options }); break; }
        catch (e) {
          if (e.code !== 'complexity' || options.step > 2e8) throw e;
          options.step = Math.round(options.step * 2e6) / 1e6;
        }
      }
      $('csv-dialog').close();
      notice(t('imported'));
    } catch (err) { text('csv-error', errorText(err)); }
  };

  function filename(ext) {
    return (state.options.title.trim().toLowerCase().replace(/[^\p{L}\p{N}_-]+/gu, '-').replace(/^-+|-+$/g, '') || 'topoquilt') + ext;
  }
  function download(name, blob) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    notice(t('download'));
  }
  $('save').onclick = () => download(filename('.topoquilt.json'), new Blob([Grid.save(state)], { type: 'application/json' }));
  $('export-csv').onclick = () => {
    const csv = state.g.rows.map(row => row.map(v => v ?? 'NA').join(',')).join('\r\n') + '\r\n';
    download(filename('.csv'), new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  };
  const vector = () => new Blob([artwork.svg], { type: 'image/svg+xml;charset=utf-8' });
  $('export-svg').onclick = () => download(filename('.svg'), vector());
  $('export-png').onclick = async () => {
    const name = filename('.png'), image = new Image(), canvas = document.createElement('canvas');
    const url = URL.createObjectURL(vector());
    canvas.width = artwork.box.width * 2;
    canvas.height = artwork.box.height * 2;
    try {
      image.src = url;
      await image.decode();
      canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
      const png = await new Promise(resolve => canvas.toBlob(resolve));
      if (!png) Grid.fail('raster');
      download(name, png);
    } catch { notice(t('raster'), true); }
    finally { URL.revokeObjectURL(url); }
  };
  document.addEventListener('keydown', e => {
    if ($('csv-dialog').open) return;
    if (e.key === 'Escape') { closeMenus(true); return; }
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const key = e.key.toLowerCase();
    if (key === 's') {
      e.preventDefault();
      $('interval').blur();
      $('save').click();
    } else if (!e.target.matches('input:not([type]),textarea') && (key === 'z' || key === 'y')) {
      e.preventDefault();
      $(key === 'y' || e.shiftKey ? 'redo' : 'undo').click();
    }
  });

  display(state, '', 'init');
  new ResizeObserver(fit).observe($('viewport'));
})(QuiltGrid, QuiltContours, QuiltSamples, QuiltPoster);
