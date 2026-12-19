#!/usr/bin/env node
// Render a saved project using the same geometry and SVG engine as the studio.
'use strict';
const fs = require('node:fs');
const Grid = require('../src/grid.js');
const Contours = require('../src/contours.js');
const Poster = require('../src/poster.js');

function render(source) {
  const state = Grid.open(source);
  return Poster.render(state, Contours.build(state.g, state.options.step)).svg;
}
if (require.main === module) {
  try {
    const [, , input, output] = process.argv;
    if (!input || !output || !/\.svg$/i.test(output)) {
      throw Error('Usage: node tools/render.cjs <project.json> <poster.svg>');
    }
    if (fs.statSync(input).size > Grid.MAX_BYTES) Grid.fail('size');
    const svg = render(new TextDecoder('utf-8', { fatal: true }).decode(fs.readFileSync(input)));
    fs.writeFileSync(output, svg);
  } catch (error) {
    console.error('TopoQuilt:', error.message);
    process.exitCode = 1;
  }
}
module.exports = render;
