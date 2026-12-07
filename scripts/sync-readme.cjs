'use strict';
// README is the single authored source for the offline starting document.
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const normalize = text => text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
const readme = normalize(fs.readFileSync(path.join(root, 'README.md'), 'utf8'));
const appPath = path.join(root, 'assets/app.js');
const app = fs.readFileSync(appPath, 'utf8');
const beginLabel = '  // BEGIN GENERATED README';
const endLabel = '  // END GENERATED README';
const begins = [], ends = [];
// Inspect physical CR/LF lines only. Unicode separators inside the generated
// JSON string are document data and must never be mistaken for marker lines.
for (const match of app.matchAll(/([^\r\n]*)(\r\n|\n|\r|$)/g)) {
  const bom = match.index === 0 && match[1].startsWith('\uFEFF') ? 1 : 0;
  const label = match[1].slice(bom);
  const markers = label === beginLabel ? begins : label === endLabel ? ends : null;
  if (markers) markers.push({index:match.index + bom, text:match[0].slice(bom), eol:match[2]});
}
if (begins.length !== 1 || ends.length !== 1 || !begins[0].eol ||
    ends[0].index < begins[0].index + begins[0].text.length) {
  throw new Error('Missing or ambiguous generated README markers in assets/app.js');
}
const begin = begins[0], end = ends[0];
const generated = begin.text + '  const DEFAULT_DOCUMENT = ' + JSON.stringify(readme) + ';' + begin.eol + end.text;
const updated = app.slice(0, begin.index) + generated + app.slice(end.index + end.text.length);
if (process.argv.includes('--check')) {
  if (updated !== app) {
    console.error('README.md changed. Run npm run sync:readme before testing or publishing.');
    process.exitCode = 1;
  } else console.log('Offline README is up to date.');
} else {
  if (updated !== app) fs.writeFileSync(appPath, updated, 'utf8');
  console.log('Synced README.md into the offline starting document.');
}
