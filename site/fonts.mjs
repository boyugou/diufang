// Cuts the fonts of the site down to the characters that stand on its pages, and writes down which those are:
//
//   npm run site:fonts                needs Python with fonttools; $PYTHON says which
//
// Run it after changing a text or adding a language. The files are committed, and site/faces.ts says what each of them
// is for; tests/site.test.ts tells if one is missing a character.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { load } from './load.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(root);
const list = 'site/fonts/fonts.json';
if (!existsSync(list)) writeFileSync(list, '{}');

const { drawn, pages } = await load('/site/make.tsx');
const names = new Proxy({}, { get: (_, name) => String(name) });
// With the Android app and without it: the pages say different things.
const all = [...[1, null].flatMap((apk) => [...pages(names, { html: 1, apk })]), ...drawn(names)];
const [chinese, others] = [true, false].map((is) => all.filter(([, page]) => (page.language === 'zh') === is));

/** What stands in one of the faces, see `render`. */
const gather = (some, face) => new Set(some.flatMap(([, page]) => [...(page.faces[face] ?? [])]).filter((c) => c > ' '));
const front = (some) => some.filter(([, page]) => page.path === '');
const sorted = (...sets) => [...new Set(sets.flatMap((s) => [...s]))].sort().join('');
const without = (chars, ...sets) => new Set([...chars].filter((c) => !sets.some((s) => s.has(c))));
/** Everything that is not one of thousands. */
const LETTER = /^[^\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef]$/;
const ascii = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i));

const want = { earth: '丢方' };
for (const kind of ['display', 'sans']) {
  const letters = new Set([...ascii, ...[...gather(all, kind)].filter((c) => LETTER.test(c) && !/[、。《》「」『』【】]/.test(c))]);
  const quoted = without(gather(others, kind), letters);
  const first = without(gather(front(chinese), kind), letters, quoted);
  const parts = { letters, quoted, front: first, rest: without(gather(chinese, kind), letters, quoted, first) };
  for (const [part, chars] of Object.entries(parts)) if (chars.size) want[`${kind}-${part}`] = sorted(chars);
}
const scripts = new Set(all.flatMap(([, page]) => Object.keys(page.faces)).flatMap((face) => /^(\w+)-/.exec(face)?.[1] ?? []));
for (const script of [...scripts].sort()) {
  for (const kind of ['display', 'sans']) {
    const face = `${script}-${kind}`;
    const chars = gather(all, face);
    // An alphabet comes in one piece, and fonts.py adds the letters of it that nobody has written yet.
    if ([...chars].filter((c) => !LETTER.test(c)).length < 200) want[face] = sorted(ascii, chars);
    else {
      const first = new Set([...ascii, ...gather(front(all), face)]);
      want[`${face}-front`] = sorted(first);
      want[`${face}-rest`] = sorted(without(chars, first));
    }
  }
}
writeFileSync(list, `${JSON.stringify(want, null, 1)}\n`);
for (const f of readdirSync('site/fonts')) if (f.endsWith('.woff2') && !(f.slice(0, -6) in want)) rmSync(join('site/fonts', f));
const { status } = spawnSync(process.env.PYTHON ?? 'python3', ['site/fonts.py'], { stdio: 'inherit' });
process.exit(status ?? 1);
