// Builds the website into site/dist: the pages, the game under play/, and what can be taken home.
//
//   npm run site                      everything, from the beginning
//   node site/build.mjs               the same with the game that is in dist/
//   node site/build.mjs --pages       the pages alone, for a quick look
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { load } from './load.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'site/dist');
const quick = process.argv.includes('--pages');
process.chdir(root);

const { assets, boards, downloads, lists, pages, size } = await load('/site/make.tsx');
const { html, apk } = downloads();
if (!existsSync(html) || !existsSync('dist/index.html')) {
  console.error('dist/ does not hold the whole game. `npm run site` builds it first.');
  process.exit(1);
}
const { files, names } = await assets();
for (const [name, page] of pages(names, { html: size(html), apk: apk && size(apk) })) files.set(name, page.html);
for (const [name, text] of Object.entries(lists())) files.set(name, text);
for (const [name, file] of boards()) files.set(name, readFileSync(file));

rmSync(out, { recursive: true, force: true });
for (const [name, data] of files) {
  mkdirSync(dirname(join(out, name)), { recursive: true });
  writeFileSync(join(out, name), data);
}
if (!quick) {
  cpSync('dist', join(out, 'play'), { recursive: true, filter: (f) => !f.endsWith('diufang.html') });
  cpSync(html, join(out, 'diufang.html'));
  if (apk) cpSync(apk, join(out, 'diufang.apk'));
}
console.log(`site/dist: ${files.size} files${quick ? '' : ', the game'}${apk ? ', the Android app' : ''}`);
process.exit(0);
