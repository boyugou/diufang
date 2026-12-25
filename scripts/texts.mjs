// `npm run texts`: the texts of the game and of its website in all languages. src/texts/README.md is about translating them.
//
//   npm run texts                          how far every language is, and what is wrong in the source
//   npm run texts update                   after texts have changed in the source: brings the files of all languages in line,
//                                          and those of the apps for iPhone, Mac and Android
//   npm run texts es                       what is missing, wrong or odd in one language
//   npm run texts es next [40] [lessons]   the next texts to translate, from files with this in their name. Those of the
//                                          website come last, and have the name site
//   npm run texts es take file.json        takes in translations, { "key": "text" }, and says what is wrong with them
//   npm run texts es read [lessons]        what is there already, with something in the place of every value
//   npm run texts es read key …            single texts that are there, with all that `next` says about a missing one
//   npm run texts es words [key]           every word of the game, or one: what it is, in which forms, and which texts do without
//   npm run texts es words key muev …      says how other forms of a word begin: mover, mueve, mueven. A - forgets what was said before
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { load } from '../site/load.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const { collect, isOfSite, KINDS, names } = await load('/scripts/pairs.ts');
const { notesOn, PAGES, valueOf } = await load('/scripts/notes.ts');
const { inOrder, onSite, read, room, samples, teach, written } = await load('/scripts/translations.ts');
const { palladius } = await load('/scripts/palladius.ts');
const { check, lacking, review, save, tidy } = await load('/scripts/check.ts');
const { glossary, termsIn } = await load('/scripts/words.ts');
const { writeApps } = await load('/scripts/apps.ts');
const { isLang, languageOf, LANGUAGES } = await load('/src/languages.ts');
const { keyOf, parse } = await load('/src/i18n.ts');
const { TERMS } = await load('/src/content/glossary.ts');

const { entries, wrong } = collect(root);
const site = entries.filter(isOfSite);
const game = entries.length - site.length;
const [first, what, ...rest] = process.argv.slice(2);
const say = (...lines) => console.log(lines.join('\n'));
const fail = (why) => {
  console.error(why);
  process.exit(1);
};
const fileOf = (e) => e.at[0].replace(/:[^:]*$/, '');
const show = (s) => s.replace(/\n/g, '\\n');
const problems = (list, own) => list.map(([e, why]) => `${e.key}  ${show(e.en)}\n   =    ${show(own.get(e.key).text)}\n${why.map((w) => `        ${w}`).join('\n')}`);

if (!first) {
  say(...wrong, `${game} texts of the game and ${site.length} of the website in Chinese and English${wrong.length ? `, ${wrong.length} to be repaired` : ''}`);
  for (const { id, name } of LANGUAGES) {
    if (id === 'zh' || id === 'en') continue;
    if (!written(root).includes(id)) {
      say(`${id}  ${name}: no file yet, so it is not offered`);
      continue;
    }
    const own = read(root, id);
    const { missing, wrong: bad, odd, gone } = review(entries, own, id);
    const without = lacking(root, id, entries, own);
    const more = missing.filter(isOfSite).length;
    // A language without a file for the website has no pages there, and that is no news.
    const pages = onSite(root, id);
    say(
      `${id}  ${name}: ${game - missing.length + more} of ${game}, ${pages ? `${site.length - more} of ${site.length} on the website` : 'none on the website yet'}` +
        [[missing.length - (pages ? 0 : more), 'missing'], [bad.length, 'wrong'], [odd.length, 'to be looked at'], [gone, 'no longer there']].map(([n, is]) => (n ? `, ${n} ${is}` : '')).join('') +
        (without ? `. The fonts lack ${without}: npm run fonts` : ''),
    );
    if (bad.length) wrong.push(id);
  }
  process.exit(wrong.length ? 1 : 0);
}

if (first === 'update') {
  for (const l of ['zh', 'en']) writeApps(root, l, null);
  for (const l of written(root).filter(isLang)) {
    save(root, l, entries, read(root, l));
    writeApps(root, l, read(root, l));
  }
  process.exit(0);
}

if (!isLang(first) || first === 'zh' || first === 'en') fail(`There is no language “${first}” to translate into. src/languages.ts lists them: ${LANGUAGES.slice(2).map((l) => l.id).join(', ')}.`);
const l = first;
const { name, dense, script } = languageOf(l);
const letters = dense ? 'characters' : script === 'korean' ? 'syllables' : 'letters';
const own = read(root, l);

if (!what) {
  const { missing, wrong: bad, odd, gone } = review(entries, own, l);
  if (odd.length) say(`To be looked at. These may be right as they are:`, '', ...problems(odd, own), '');
  if (bad.length) say(`Wrong. npm test fails until they are right:`, '', ...problems(bad, own), '');
  say(`${name}: ${entries.length - missing.length} of ${entries.length}, ${missing.length} missing, ${bad.length} wrong, ${odd.length} to be looked at${gone ? `, ${gone} no longer there (npm run texts update)` : ''}`);
  process.exit(bad.length ? 1 : 0);
}

/** What the game says in almost the same words as a text of the website, and how it writes the names in it: whoever comes from one to the other knows them again. */
function alike(e) {
  const known = entries.filter((x) => !isOfSite(x) && fileOf(x) !== 'src/content/glossary.ts' && own.get(x.key)?.text);
  const same = known.filter((x) => x.zh === e.zh || (e.zh.length > 8 && x.zh.includes(e.zh))).slice(0, 3);
  const pinyin = !script || script === 'latin' || script === 'vietnamese' || l === 'ru';
  const named = (pinyin ? [] : e.names).flatMap((n) => known.filter((x) => x.names.includes(n) && x.en.length <= 60).sort((a, b) => a.en.length - b.en.length).slice(0, 1));
  return [...new Set([...same, ...named])].slice(0, 6);
}

/** Texts to translate or to look at again, each with all that one has to know about it. */
function explain(some) {
  say(
    `Write a JSON file { "key": "translation", … } and hand it in: npm run texts ${l} take <file>`,
    `(18${dense ? '' : ', 14'}) is the room there is: for 18 ${letters}${dense ? '' : ', and 14 in one word'}.`,
  );
  const terms = new Map(some.flatMap((e) => termsIn(e)).map((t) => [t.key, t]));
  const chosen = [...terms.values()].filter((t) => own.get(t.key)?.text);
  if (chosen.length) say('', 'Your words for what is in here:', ...chosen.map((t) => `  ${t.zh} ${t.en} = ${own.get(t.key).text}`));
  let file = '';
  let last = '';
  const values = new Map();
  for (const e of some) {
    if (fileOf(e) !== file) say('', `=== ${(file = fileOf(e))}: ${PAGES[file]} ===`);
    const most = room(e, l);
    say('', `${e.key}  ${e.kinds.map((k) => KINDS[k].what).join('; ')}${most ? ` (${most.all}${dense ? '' : `, ${most.word}`})` : ''}`, `   zh  ${show(e.zh)}`, `   en  ${show(e.en)}`);
    const is = own.get(e.key)?.text;
    if (is) say(`   is  ${show(is)}`, ...(e.values ? samples(e, is, l).map((s) => `       ${show(s)}`) : []));
    const term = file.endsWith('glossary.ts') && Object.values(TERMS).find((t) => t.zh === e.zh);
    if (term) say(`   !   ${term.gloss.zh}`, `       ${term.gloss.en}`);
    else {
      const notes = notesOn(e).join('\n       ');
      if (notes) say(`   !   ${notes === last ? 'as above' : notes}`);
      last = notes;
      for (const near of e.beside.slice(0, 3)) say(`   by  ${show(near)}`);
    }
    if (l === 'ru' && e.names.length) say(`   ru  ${e.names.map((n) => `${n} ${palladius(n)}`).join(' · ')}`);
    for (const key of e.calls) {
      const other = entries.find((x) => x.key === key);
      say(`   =   ${other.en} is ${own.get(key)?.text ? `“${own.get(key).text}” in your language` : `a text of its own, ${key}: write the same there`}`);
    }
    if (isOfSite(e)) for (const x of alike(e)) say(`   ~   in the game: ${show(x.en)} = ${show(own.get(x.key).text)}`);
    if (e.values) {
      say(`   so  ${samples(e, e.en, 'en').slice(0, e.en.length > 120 ? 2 : 5).map(show).join(' | ')}`);
      for (const v of names(parse(e.en)).keys()) values.set(`{${v}}  ${valueOf(e, v)?.what ?? 'a value'}`, true);
    }
  }
  if (values.size) say('', 'What the names in { } stand for:', ...[...values.keys()].map((v) => `  ${v}`));
}

if (what === 'next') {
  const n = Number(rest.find((x) => /^\d+$/.test(x)) ?? 40);
  const part = rest.find((x) => !/^\d+$/.test(x)) ?? '';
  const missing = inOrder(entries).filter((e) => !own.get(e.key)?.text && fileOf(e).includes(part));
  const some = missing.slice(0, n);
  if (!some.length) fail(`${name}: nothing is missing${part ? ` in ${part}` : ''}.`);
  say(`${name}: ${some.length} of ${missing.length} that are missing${part ? ` in ${part}` : ''}.`);
  explain(some);
} else if (what === 'take') {
  let given;
  try {
    given = JSON.parse(readFileSync(rest[0], 'utf8'));
  } catch (e) {
    fail(`${rest[0] ?? 'No file'}: ${e.message}`);
  }
  const byKey = new Map(entries.map((e) => [e.key, e]));
  const offered = [];
  for (const [key, text] of Object.entries(given)) {
    const e = byKey.get(key);
    if (e && typeof text === 'string' && text) offered.push([e, tidy(text, l)]);
    else say(`${key}: ${e ? 'there is no text' : 'there is no such key'}`);
  }
  // Those of this file may be put into each other.
  teach(l, new Map([...own, ...offered.map(([e, text]) => [e.key, { zh: e.zh, en: e.en, text }])]));
  const taken = new Set();
  const keys = new Set();
  for (const [e, text] of offered) {
    const { wrong: bad } = check(e, text, l);
    if (bad.length) say('', `NOT TAKEN  ${e.key}  ${show(text)}`, ...bad.map((w) => `        ${w}`));
    else {
      const { also } = own.get(e.key) ?? {};
      own.set(e.key, { zh: e.zh, en: e.en, text, ...(also && { also }) });
      taken.add(e);
      keys.add(e.key);
    }
  }
  save(root, l, entries, own);
  writeApps(root, l, own);
  // What was right may be so no longer, because a button now has a name that it does not call it by.
  const odd = review(entries, own, l).odd.filter(([e]) => taken.has(e) || e.calls.some((key) => keys.has(key)));
  if (odd.length) say('', 'Taken, but look at these again:', '', ...problems(odd, own));
  const filled = [...taken].filter((e) => e.values);
  if (filled.length) say('', 'With something in the place of every value they read like this. Is the grammar right in all of them?', ...filled.flatMap((e) => [`  ${e.key}`, ...samples(e, own.get(e.key).text, l).map((s) => `      ${show(s)}`)]));
  say('', `${taken.size} of ${Object.keys(given).length} taken. ${name} has ${entries.filter((e) => own.get(e.key)?.text).length} of ${entries.length}.`);
  process.exitCode = taken.size < Object.keys(given).length ? 1 : 0;
} else if (what === 'read') {
  teach(l, own);
  const keyed = entries.filter((e) => rest.includes(e.key));
  const some = inOrder(entries).filter((e) => fileOf(e).includes(rest[0] ?? '') && own.get(e.key)?.text);
  if (keyed.length) explain(keyed);
  else if (!some.length) fail(`${name}: there is nothing in ${rest[0]}. It takes a part of the name of a file, or the keys of texts.`);
  let file = '';
  for (const e of keyed.length ? [] : some) {
    if (fileOf(e) !== file) say('', `=== ${(file = fileOf(e))}: ${PAGES[file]} ===`);
    const { text } = own.get(e.key);
    say(`${e.key}  ${show(e.en)}`, `   =    ${show(text)}`, ...(e.values ? samples(e, text, l).map((s) => `        ${show(s)}`) : []));
  }
} else if (what === 'words') {
  const [key, ...also] = rest;
  if (key) {
    const term = Object.values(TERMS).find((t) => keyOf(t.zh, t.en) === key);
    if (!term || !own.get(key)?.text) fail(`${key} is no word of the game that has a translation. npm run texts ${l} words shows them all.`);
    if (also.length) {
      const before = also.includes('-') ? [] : (own.get(key).also?.split(' ') ?? []);
      own.set(key, { ...own.get(key), also: [...new Set([...before, ...also.filter((w) => w !== '-')])].join(' ') || undefined });
      save(root, l, entries, own);
    }
  }
  for (const { term, word, also: more, forms, without, instead } of glossary(entries, own, l)) {
    if (key && key !== term.key) continue;
    const all = new Set([...forms.values()].flat()).size + without.length;
    if (!all) continue;
    say('', `${term.key}  ${term.zh} ${term.en} = ${word}${more ? `, also ${more} …` : ''}: in ${all - without.length} of ${all} texts`);
    const some = [...forms].sort((a, b) => b[1].length - a[1].length);
    if (some.length) say(`   ${some.map(([form, es]) => `${form} ${es.length > 2 ? es.length : `(${es.map((e) => e.key).join(', ')})`}`).join(' · ')}`);
    if (instead.length) say(`   The other ${without.length} often have ${instead.map((x) => `${x.word} ${x.texts.length}`).join(' · ')}. If some of these are the same word, say how they begin: npm run texts ${l} words ${term.key} …`);
    for (const e of without.slice(0, key ? 200 : 3)) say(`   without  ${e.key}  ${show(e.en).slice(0, 70)}`, `            ${show(own.get(e.key).text).slice(0, 110)}`);
    if (!key && without.length > 3) say(`   and ${without.length - 3} more: npm run texts ${l} words ${term.key}`);
  }
} else fail(`What is “${what}”? next, take, read or words.`);
