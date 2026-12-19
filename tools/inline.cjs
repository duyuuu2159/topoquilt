#!/usr/bin/env node
// Build directly from the checked-in files; no transpiler or asset fetching.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8').replace(/\r\n/g, '\n');
function inline() {
  const page = read('index.html')
    .replace(/<link rel="stylesheet" href="(src\/[\w-]+\.css)">/g, (_, f) => '<style>\n' + read(f) + '</style>')
    .replace(/<script src="(src\/[\w-]+\.js)"><\/script>/g, (_, f) => '<script>\n' + read(f) + '</script>')
    .replace('<!doctype html>', () => '<!doctype html>\n<!--\n' + read('LICENSE') + '-->');
  if (/\b(?:src|href)="src\//.test(page)) throw Error('Unbundled local asset');
  return page;
}
if (require.main === module) {
  const output = path.resolve(process.argv[2] || 'dist/topoquilt.html');
  if (output === path.join(root, 'index.html')) throw Error('Use a separate output file.');
  fs.mkdirSync(path.dirname(output), { recursive: true });
  fs.writeFileSync(output, inline());
}
module.exports = inline;
