> **Development has moved.** [Open the maintained project](https://github.com/duyuuu2159/duyu-offline/tree/main/apps/topoquilt). This repository preserves the original versions and history.

﻿# TopoQuilt

[简体中文](README.zh-CN.md) · [Mobile preview](docs/mobile.png) · [MIT](LICENSE)

Turn a rectangular grid of numbers into an editable contour poster. Click any ridge to see its horizontal profile, then export the same drawing as SVG or a double-resolution PNG. The editor runs from disk; no account, server, upload or runtime package is required.

![TopoQuilt with the fictional Ember Isles, editable contour layers and elevation profile](docs/studio.png)

**Language links.** Open `topoquilt.html?lang=zh-CN` or append `?lang=en` to the editor URL to choose the initial UI language. Without a recognised value the usual default applies. The language switch stays available.

## Make a first poster

1. Open [index.html](index.html) in a modern desktop browser, keeping the `src/` folder beside it. Or use the self-contained HTML built below.
2. Select **Import CSV** and choose [estuary.csv](examples/estuary.csv). Four missing samples form a hole. Toggle **Square grid cells** to remove the default 16:9 stretch.
3. First visit follows the browser's preferred language. Try **Lagoon**, set the interval to `2` and pick a profile row on the map. Zoom changes only the view; the toolbar can switch between English and Chinese.
4. **Save** downloads a `.topoquilt.json` file with samples, language and styling. Use **Open project** to resume, or try [Copper Fold](examples/copper-fold.topoquilt.json). Save before reloading: history and zoom are not persisted.
5. **Export** offers grouped SVG, 2× PNG (2016 × 1478 by default) or the numeric CSV. CSV preserves sampled values and gaps, not the original text formatting or style.

Focus the poster and use the arrow keys to inspect heights; **Enter** selects the profile row. **Ctrl/Cmd+S** saves, **Ctrl/Cmd+Z** undoes, **Ctrl/Cmd+Shift+Z** redoes and **Esc** dismisses a menu. The editor keeps up to 36 undo steps.

## Data conventions

Paste this into **Import CSV** to try a small two-peak field:

```csv
0,1,0,1,0
1,6,2,5,1
0,1,0,1,0
```

- UTF-8, comma-separated, no header or quotes. Use 2–256 rows and columns, equal row lengths and at most 2 MiB per file. Each number must be within ±100,000,000, with up to six fractional digits. Empty fields and `NA` mean missing.
- Coordinates begin at the upper left, with X increasing right and Y down, starting at 0. The inspector interpolates bilinearly. A cell is drawn only when all four corners exist; at least one such cell is required. The profile uses actual samples and breaks across gaps.
- Square cells require `(columns − 1) / (rows − 1)` between 0.5 and 3 inclusive. Other ratios use the fitted 16:9 terrain frame.
- Positive intervals up to 10⁹ produce at most 52 interior levels. A shared 260,000-edge budget bounds geometry. The importer tries coarser intervals on dense fields; simplify the grid if necessary.
- These are illustrative maps without projections, coordinates in physical space or surveying accuracy. The two built-in terrains are synthetic.

## Reproduce a drawing

Node.js 20+ is needed only for development and command-line rendering. No dependency installation is required for these commands:

```sh
npm test
npm run portable
node tools/render.cjs examples/copper-fold.topoquilt.json copper.svg
npm pack --offline
```

The portable build is `dist/topoquilt.html`. To choose another output, run `node tools/inline.cjs path/to/studio.html`. The CLI and browser share the same SVG renderer; fonts and PNG rasterization can still differ by device.

[Grid](src/grid.js) computes contour multiples in millionths. [Contours](src/contours.js) stitches marching-squares intersections by shared edge ID. A signed determinant resolves ambiguous cells; exact ties touch at a common saddle without joining opposite high regions. Fills close against the frame or missing-data boundaries, while editable isolines do not inherit those borders. [Poster](src/poster.js) assembles named SVG groups and sparse labels.

### Optional browser regression suite

To run [the offline checks](tests/browser.cjs), provide Playwright Core and a local Chromium-family browser. The example uses a POSIX shell; in PowerShell set the same variables via `$env:BROWSER_EXE` and `$env:STUDIO_PATH`.

```sh
npm install --no-save --ignore-scripts --no-package-lock playwright-core@1.66.1
npm run portable
BROWSER_EXE=/path/to/chrome STUDIO_PATH=dist/topoquilt.html npm run test:browser
```

Omit `STUDIO_PATH` to test the source editor. `QA_OUT` defaults to `.qa/browser` and holds the report, screenshots and downloaded files. The suite checks offline requests, export/reopen fidelity, invalid edits, keyboard and pointer interactions, and layouts from 320 to 1440 px.

## License

[MIT](LICENSE). The examples and terrain generators are included in this repository.
