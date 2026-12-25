// The languages in src/texts and site/texts: their files, the order to translate in, what a text looks like once it is
// filled, and how much room it has. notes.ts has what a translator should know about each text, check.ts whether a translation
// will do. `npm run texts` is the tool around all this, and src/texts/README.md says how to use it.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fill, lang, learn, parse, type Lang, type Values, type Words } from '../src/i18n';
import { languageOf } from '../src/languages';
import { valueOf, withArticle } from './notes';
import { isOfSite, KINDS, names, seen, type Entry, type Kind } from './pairs';

// ---- the files ----

/** One text of a language. */
export interface Own {
  zh: string;
  en: string;
  text: string;
  /** What the Chinese or the English was when this was translated, if that has changed since. It is used all the same, and somebody has to look at it. */
  was?: string;
  /** For a word of the glossary: how its other forms begin, where one could not tell that they are the same word. */
  also?: string;
}
export type Owns = Map<string, Own>;

/** What the game says, and what the website says besides. */
const fileOf = (root: string, l: string, site = false) => join(root, site ? 'site/texts' : 'src/texts', `${l}.json`);
/** Whether there is a file for the website, too. */
export const onSite = (root: string, l: string) => existsSync(fileOf(root, l, true));
/** Every language that has a file for the game. */
export const written = (root: string): string[] =>
  !existsSync(join(root, 'src/texts'))
    ? []
    : readdirSync(join(root, 'src/texts'))
        .filter((f) => f.endsWith('.json'))
        .map((f) => f.slice(0, -5));

export function read(root: string, l: Lang): Owns {
  const own: Owns = new Map();
  // Where both have a text, it is one of the game.
  for (const file of [fileOf(root, l, true), fileOf(root, l)]) {
    if (!existsSync(file)) continue;
    const words = JSON.parse(readFileSync(file, 'utf8')) as Words;
    for (const texts of Object.values(words)) for (const [key, { zh = '', en = '', was, also, [l]: text = '' }] of Object.entries(texts)) if (text || !own.get(key)?.text) own.set(key, { zh, en, text, ...(was && { was }), ...(also && { also }) });
  }
  return own;
}

/**
 * Writes a language down in the order of `entries`, every text on a line of its own. What nobody has translated yet
 * stays empty, and what is gone from the game goes. The website has pages in every language with a file for it, so there
 * is none before somebody has begun with its texts.
 */
export function write(root: string, l: Lang, entries: Entry[], own: Owns) {
  writeTo(fileOf(root, l), l, entries.filter((e) => !isOfSite(e)), own);
  const site = entries.filter(isOfSite);
  if (onSite(root, l) || site.some((e) => own.get(e.key)?.text)) writeTo(fileOf(root, l, true), l, site, own);
}
function writeTo(path: string, l: Lang, entries: Entry[], own: Owns) {
  const files = new Map<string, string[]>();
  for (const { key, zh, en, at } of entries) {
    const file = at[0].replace(/:[^:]*$/, '');
    const { text = '', was, also } = own.get(key) ?? {};
    const parts = Object.entries({ zh, en, [l]: text, ...(was && { was }), ...(also && { also }) }).map(([name, s]) => `${JSON.stringify(name)}: ${JSON.stringify(s)}`);
    if (!files.has(file)) files.set(file, []);
    files.get(file)!.push(`    ${JSON.stringify(key)}: { ${parts.join(', ')} }`);
  }
  writeFileSync(path, `{\n${[...files].map(([file, texts]) => `  ${JSON.stringify(file)}: {\n${texts.join(',\n')}\n  }`).join(',\n')}\n}\n`);
}

/** The order to translate in: first the words that all other texts are made with, and the website after the game. */
const FIRST = ['src/content/glossary.ts', 'src/content/say.ts', 'src/ui/words.ts', 'src/content/lessons.ts'];
export function inOrder(entries: Entry[]): Entry[] {
  const rank = ({ at }: Entry) => {
    const i = FIRST.findIndex((f) => at[0].startsWith(f));
    return i < 0 ? FIRST.length : i;
  };
  return entries.map((e, i) => [rank(e), i, e] as const).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((x) => x[2]);
}

// ---- what a text looks like ----

/** Lets `samples` put the words of a language into its sentences. */
export const teach = (l: Lang, own: Owns) => learn(l, { '': Object.fromEntries([...own].map(([key, o]) => [key, { [l]: o.text }])) });

/** Where an English sentence has the article of a shape itself. */
const ARTICLE = /\b(?:a|the|each|first|same|even) \{(?:shapes?|where)\b/i;
/** What a text looks like once there is something in the place of each name. */
export function samples(e: Entry, text: string, l: Lang): string[] {
  if (!e.values) return [text];
  const before = lang.value;
  lang.value = l;
  try {
    const all = [...names(parse(text)).keys()];
    const bare = l !== 'en' || ARTICLE.test(e.en);
    const like = (name: string) => (valueOf(e, name)?.like ?? ['…']).map((v) => (bare ? v : withArticle(v)));
    const first: Values = Object.fromEntries([...names(parse(e.zh)), ...names(parse(e.en)), ...names(parse(text))].map(([name]) => [name, like(name)[0]]));
    const out = new Set([fill(text, first, l)]);
    for (const name of all) for (const v of like(name).slice(1)) out.add(fill(text, { ...first, [name]: v }, l));
    return [...out];
  } finally {
    lang.value = before;
  }
}

/** Whether what is counted are characters or syllables, beside which a Latin letter takes half the room. */
export const wide = (l: Lang) => !!languageOf(l).dense || languageOf(l).script === 'korean';
/** How long a text is on the screen at most. Marks above and below a letter take no room of their own. */
export const long = (texts: string[], l: Lang) => Math.max(...texts.map((s) => [...seen(s).replace(/[\u00ad\u200b\u2060\p{Mn}]/gu, '')].reduce((n, c) => n + (wide(l) && c < '\u1100' ? 0.5 : 1), 0)));
/** Thai has no spaces between its words, and a browser finds them by itself. */
const thai = new Intl.Segmenter('th', { granularity: 'word' });
const parted = (s: string) => (/[\u0e00-\u0e7f]/.test(s) ? [...thai.segment(s)].map((x) => x.segment) : [s]);
/** The longest word, because words do not break. A soft hyphen says where one may be divided, and a word joiner that a hyphen is no such place. */
export const longest = (texts: string[]) => texts.flatMap((s) => seen(s).split(/[\s\u00ad]|-(?!\u2060)/)).flatMap(parted).map((word) => word.replace(/[\u2060\p{Mn}]/gu, '')).reduce((a, b) => (b.length > a.length ? b : a), '');

/** These are several texts in one, and each has the room there is. */
const LISTS: Kind[] = ['answers', 'marks', 'things', 'lines'];
export const isList = (e: Entry) => e.kinds.some((k) => LISTS.includes(k));
export const eachOf = (e: Entry, texts: string[]) => (isList(e) ? texts.flatMap((s) => s.split(' | ')) : texts);

type Narrow = { [K in Kind]: (typeof KINDS)[K] extends { room: unknown } ? K : never }[Kind];
/** There is no more room in these than that, however long the English is. */
const FULL: Kind[] = ['menu', 'icon', 'three', 'title', 'top', 'strip', 'field'];
/** The narrowest place that a text stands in, if any is narrow, and how many letters it has room for there: in all, and in one word. */
export function room(e: Entry, l: Lang): { kind: Kind; all: number; word: number } | null {
  const dense = !!languageOf(l).dense;
  const least = (e.kinds.filter((k) => 'room' in KINDS[k]) as Narrow[]).sort((a, b) => KINDS[a].room[+dense] - KINDS[b].room[+dense])[0];
  if (!least) return null;
  // Korean has words with spaces between them, and each of its syllables takes the room of two letters.
  const part = !dense && wide(l) ? 0.5 : 1;
  const most = KINDS[least].room[+dense] * part;
  // Paper has an end, and so has the tab of a browser. A page goes on.
  const more = least === 'paper' || least === 'tab' ? [1.2, 1.5] : [1.35, 1.6];
  const all = dense ? long(eachOf(e, samples(e, e.zh, 'zh')), 'zh') * more[1] : long(eachOf(e, samples(e, e.en, 'en')), 'en') * more[0] * part;
  return {
    kind: least,
    all: Math.ceil(FULL.includes(least) ? most : Math.max(most, all)),
    word: Math.ceil(Math.max(KINDS[least].word, longest(samples(e, e.en, 'en')).length) * part),
  };
}
