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
const { LANGUAGES } = await load('/site/languages.ts');
const names = new Proxy({}, { get: (_, name) => String(name) });
// With the Android app and without it: the pages say different things.
const all = [...[1, null].flatMap((apk) => [...pages(names, { html: 1, apk })]), ...sheets(names)];
const front = all.filter(([name]) => /^(\w+\/)?index\.html$/.test(name) && name.split('/').length <= 2 && !/^(how|rules|story|yours)\//.test(name));
/** What is Chinese comes from the first fonts, on the pages of every language. */
const CHINESE = /[\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef]/;
const gather = (some, face, which = () => true) => some.flatMap(([, page]) => [...(page.faces[face] ?? [])]).filter((c) => c > ' ' && which(c));
const sorted = (chars) => [...new Set(chars)].sort().join('');
const scripts = [...new Set(LANGUAGES.flatMap((l) => l.script ?? []))];
/** Every page has the names of all languages, and the first of the two fonts does not have all their letters. */
const name = (script) => sorted(LANGUAGES.flatMap((l) => (l.script === script ? [...l.name] : [])).filter((c) => c > '~' && !CHINESE.test(c)));
const from = (first, last) => Array.from({ length: last - first + 1 }, (_, i) => String.fromCharCode(first + i));
const ascii = from(0x20, 0x7e);
/** A small alphabet is there as a whole, so that no other word ever needs new fonts. */
const ALPHABET = { cyrillic: [...'Ёё«»„“—…', ...from(0x410, 0x44f)] };
const want = { earth: '丢方' };
for (const face of ['display', 'sans']) {
  const others = face === 'display' ? scripts.map(name).join('') : '';
  const of = (some) => [...gather(some, face, (c) => !others.includes(c)), ...scripts.flatMap((s) => gather(some, `${s}-${face}`, (c) => CHINESE.test(c)))];
  want[`${face}-front`] = sorted([...of(front), ...ascii, ...'·—–…“”‘’、。，：；？（）《》']);
  const rest = sorted(of(all).filter((c) => !want[`${face}-front`].includes(c)));
  if (rest) want[`${face}-rest`] = rest;
  for (const s of scripts) want[`${s}-${face}`] = sorted([...gather(all, `${s}-${face}`, (c) => !CHINESE.test(c)), ...ascii, ...(ALPHABET[s] ?? [])]);
}
for (const s of scripts) want[`${s}-name`] = name(s);
writeFileSync(list, `${JSON.stringify(want, null, 1)}\n`);
const { status } = spawnSync(process.env.PYTHON ?? 'python3', ['site/fonts.py'], { stdio: 'inherit' });
process.exit(status ?? 1);
