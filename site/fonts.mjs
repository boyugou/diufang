// Cuts the fonts of the site down to the characters that stand on its pages, and writes down which those are:
//
//   npm run site:fonts                needs Python with fonttools; $PYTHON says which
//
// Run it after changing a text. The files are committed; tests/site.test.ts tells if one is missing a character.
import { spawnSync } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { load } from './load.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(root);
const list = 'site/fonts/fonts.json';
if (!existsSync(list)) writeFileSync(list, '{}');

const { pages, sheets } = await load('/site/make.tsx');
const names = new Proxy({}, { get: (_, name) => String(name) });
// With the Android app and without it: the pages say different things.
const all = [...[1, null].flatMap((apk) => [...pages(names, { html: 1, apk })]), ...sheets(names)];
const front = all.filter(([name]) => /^(\w+\/)?index\.html$/.test(name) && name.split('/').length <= 2 && !/^(how|rules|story|yours)\//.test(name));
const gather = (some, face) => new Set(some.flatMap(([, page]) => [...page[face]]).filter((c) => c > ' '));
const want = { earth: '丢方' };
for (const face of ['display', 'sans']) {
  const first = gather(front, face);
  for (let c = 0x20; c < 0x7f; c++) first.add(String.fromCharCode(c));
  for (const c of '·—–…“”‘’、。，：；？（）《》') first.add(c);
  want[`${face}-front`] = [...first].sort().join('');
  const rest = [...gather(all, face)].filter((c) => !first.has(c)).sort().join('');
  if (rest) want[`${face}-rest`] = rest;
}
writeFileSync(list, `${JSON.stringify(want, null, 1)}\n`);
const { status } = spawnSync(process.env.PYTHON ?? 'python3', ['site/fonts.py'], { stdio: 'inherit' });
process.exit(status ?? 1);
