// Fails when players would have to download more than is reasonable: npm run budget, after
// npm run build and npm run build:single.
import { readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const dist = join(dirname(fileURLToPath(import.meta.url)), '../dist');
const read = (f) => readFileSync(join(dist, f));
/** What travels: servers pack text, everything else is packed already. */
const sent = (f) => (/\.(html|js|css|wasm|svg|webmanifest)$/.test(f) ? gzipSync(read(f)).length : read(f).length);
const sum = (files) => files.reduce((n, f) => n + sent(f), 0);

const page = String(read('index.html'));
const linked = [...new Set([...page.matchAll(/(?:href|src)="\.\/(assets\/[^"]+)"/g)].map((m) => m[1]))];
// "./" is the page itself.
const kept = JSON.parse(/FILES=(\[.*?\])/.exec(String(read('sw.js')))[1]).map((f) => (f === './' ? 'index.html' : f));
const fonts = kept.filter((f) => f.endsWith('.woff2'));

const rows = [
  ['web page, until the first picture', sum(['index.html', ...linked]), 650],
  ['web page, with its fonts', sum(['index.html', ...linked, ...fonts]), 1200],
  ['web page, with everything for offline play', sum(kept), 6000],
  ['single file', statSync(join(dist, 'diufang.html')).size, 7500],
];
let over = false;
for (const [name, bytes, limit] of rows) {
  const kb = bytes / 1024;
  over ||= kb > limit;
  console.log(`${kb > limit ? 'TOO BIG' : '     ok'}  ${kb.toFixed(0).padStart(5)} of ${String(limit).padStart(4)} KB  ${name}`);
}
if (over) {
  console.error('\nWhat has grown? If it is worth the wait on a slow phone, raise the limit in scripts/budget.mjs.');
  process.exit(1);
}
