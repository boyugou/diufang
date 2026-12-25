// Everything that people read comes through here.
//
// Chinese and English stand side by side in the source, at the place where they are used. Every other
// language is a file in src/texts that gives its own words for each such pair; speak.ts fetches it.
//
// A text with values in it is written as a message, in all languages alike. The format is a small part of
// ICU MessageFormat, which people and programs that translate know already:
//
//   {who} resigned                                          the value as it is
//   {Who} resigned                                          with a capital letter, at the beginning of a sentence
//   {n, plural, one {# stone} other {# stones}}             by the plural rules of the language, or =0 {…} for one number alone
//   {who, select, you {You resign} other {{Who} resigns}}   by what the value is, see `is` below
//   {shapes, and}   {shapes, or}   {shapes, " or "}         a list and how it is joined; the words for each may follow as in a select
import { signal } from '@preact/signals';
import { beforeLast, byHand } from './calendar';
import { isLang, isSource, languageOf, type Lang } from './languages';

export type { Lang };

/** Something to say, kept in data. `zh` and `en` are complete as they stand. */
export interface Text {
  zh: string;
  en: string;
  /** the number, if this is one in words: other languages write digits, and choose their forms by it */
  n?: number;
  /** which one of a few this is, so that a message can say something else for each */
  is?: string;
  /** what languages beside these two have instead: another pair, or something that is put together */
  other?: Text | (() => string);
}

/** What may stand in the place of a {name}. */
type One = string | number | Text;
export type Value = One | One[];
export type Values = Record<string, Value>;

/** What the visitor has chosen, if anything. */
export const chosenLang = (): Lang | null => {
  try {
    const l = localStorage.getItem('diufang.lang');
    return isLang(l) ? l : null;
  } catch {
    return null;
  }
};
export function choose(l: Lang) {
  try {
    localStorage.setItem('diufang.lang', l);
  } catch {
    // private browsing: the choice lasts until the page closes
  }
}

const chosen = chosenLang() ?? 'zh';
/** The language that is on. Chinese until the visitor chooses otherwise, whatever the browser speaks; any but these two is English until its words are there. */
export const lang = signal<Lang>(isSource(chosen) ? chosen : 'en');
/** What there is in Chinese and in English only is in Chinese for whoever reads it in traditional characters, too. */
export const chinese = (): boolean => lang.value === 'zh' || lang.value === 'hant';

/**
 * Every visible string goes through here, with both languages side by side, so a missing translation is a
 * type error. Reads a signal: call it while rendering, never at module level. Both texts are written out
 * as they are, never put together, because the pair is what other languages find their own words by.
 * Whatever changes in them is a value: `L('还有{n}步', '{n} to go', { n: num(left) })`.
 */
export const L = (zh: string, en: string, values?: Values): string => {
  const l = lang.value;
  if (l === 'zh') return values ? fill(zh, values, l) : zh;
  if (l === 'en') return values ? fill(en, values, l) : en;
  return translated(zh, en, values);
};

/** The same for text that is kept in data, at module level too. `tr` says it. */
export const T = (zh: string, en: string, values?: Values): Text =>
  values ? { zh: fill(zh, values, 'zh'), en: fill(en, values, 'en'), other: () => translated(zh, en, values) } : { zh, en };

export const tr = (t: Text): string => {
  const l = lang.value;
  if (l === 'zh') return t.zh;
  if (l === 'en') return t.en;
  const { other } = t;
  return !other ? translated(t.zh, t.en) : typeof other === 'function' ? other() : tr(other);
};

/** What a file in src/texts holds: for every file of the source its texts, by their keys, in each language that it gives. */
export type Words = Record<string, Record<string, Partial<Record<string, string>>>>;

/** What a pair is called in there: FNV-1a over both, in 32 bits. */
export function keyOf(zh: string, en: string): string {
  let h = 0x811c9dc5;
  for (const s of [zh, '\n', en]) for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}

const known = new Map<Lang, Map<string, string>>();
/** Whether the words of a language are there. */
export const knows = (l: Lang) => isSource(l) || known.has(l);
export function learn(l: Lang, words: Words) {
  const own = new Map<string, string>();
  for (const place of Object.values(words)) for (const [key, text] of Object.entries(place)) if (text[l]) own.set(key, text[l]);
  known.set(l, own);
}

function translated(zh: string, en: string, values?: Values): string {
  const own = known.get(lang.value)?.get(keyOf(zh, en));
  if (own === undefined) return values ? fill(en, values, 'en') : en;
  return values ? fill(own, values, lang.value) : own;
}

// ---- values ----

/** The same in every language, such as a number in figures. */
export const same = (x: string | number): Text => ({ zh: String(x), en: String(x), other: () => String(x) });
/** What somebody calls themselves: `{Name}` does not change it. */
export const named = (name: string): Text => ({ ...same(name), is: 'name' });

/** A chance between 0 and 1. */
export const percent = (p: number): Text => {
  const plain = `${Math.round(p * 100)}%`;
  return { zh: plain, en: plain, other: () => new Intl.NumberFormat(locale(), { style: 'percent' }).format(p) };
};

/** A day, a month or a weekday, as the language that is on writes it. */
export const dateText = (d: Date, how: Intl.DateTimeFormatOptions): string => byHand(lang.value, d, how) ?? d.toLocaleDateString(locale(), how);

/** Several things one after the other, as a text of its own. */
export const listed = (things: Text[], how: 'and' | 'or'): Text => {
  const say = (l: Lang) => chain(things.map((t) => apart(word(t, l), l)), how, l);
  return { zh: say('zh'), en: say('en'), other: () => say(lang.value) };
};

/** Whole sentences, one after the other. */
export const passage = (...of: (Text | false)[]): Text => {
  const all = of.filter((t) => t !== false);
  if (all.length === 1) return all[0];
  return { zh: all.map((t) => t.zh).join(''), en: all.map((t) => t.en).join(' '), other: () => all.map(tr).join(joint('', ' ')) };
};

/**
 * What stands between two parts that are whole in themselves: the first in Chinese, the second in languages with
 * spaces between their words. That follows from how a language is written, so nobody has to translate it.
 */
export const joint = (zh: '，' | '、' | '。' | ' · ' | '', spaced: ', ' | '. ' | ' '): string => (lang.value === 'zh' ? zh : mark(spaced, lang.value));
const DENSE = { ', ': '、', '. ': '。', ' ': '' };
/** Arabic has a comma of its own, Hindi ends a sentence with another sign, and Thai with none. */
const MARKS: Partial<Record<Lang, Partial<typeof DENSE>>> = { ar: { ', ': '، ' }, hi: { '. ': '। ' }, th: { '. ': ' ' } };
const mark = (spaced: keyof typeof DENSE, l: Lang): string => (languageOf(l).dense ? DENSE : MARKS[l])?.[spaced] ?? spaced;

/** Whether the words of the language that is on stand without spaces between them, as Chinese ones do. */
export const dense = (): boolean => !!languageOf(lang.value).dense;

/** Whether it is written from right to left. */
export const rtl = (): boolean => !!languageOf(lang.value).rtl;

/** Letters of any other kind, or two figures with something between them, such as a1, Diufang, 7 × 7 or 3:05 */
const LTR = /(?=\p{L})\P{Script=Arabic}|\d\D+\d/u;
/**
 * What runs from left to right, such as the name of a point, within a line that runs the other way: between these two
 * signs, which nobody sees, it keeps its own order and disturbs no other. Every value in a message is written like this.
 */
export const apart = (s: string, l: Lang = lang.value): string => (languageOf(l).rtl && s[0] !== '\u2068' && LTR.test(s) ? `\u2068${s}\u2069` : s);

/** The language that is on, as `Intl` wants to hear it. */
export const locale = (l: Lang = lang.value): string => languageOf(l).locale ?? languageOf(l).tag;

// ---- messages ----

interface Slot {
  name: string;
  /** written as {Name} */
  capital: boolean;
  how?: string;
  cases?: Record<string, Part[]>;
}
export type Part = string | Slot;

/** Takes a message apart, or throws a `SyntaxError` that says what is wrong with it. */
export function parse(text: string): Part[] {
  let at = 0;
  const next = (what: RegExp) => {
    what.lastIndex = at;
    const m = what.exec(text);
    if (m) at = what.lastIndex;
    return m;
  };
  const wrong = (why: string) => new SyntaxError(`${why}: “${text.slice(Math.max(0, at - 12), at + 12)}”`);
  /** Up to the end, or to the bracket that closes a case. `number` is what # stands for. */
  const parts = (number?: string): Part[] => {
    const out: Part[] = [];
    for (;;) {
      const plain = next(number ? /[^{}#]+/y : /[^{}]+/y);
      if (plain) out.push(plain[0]);
      else if (text[at] === '{') out.push(slot(number));
      else if (number && next(/#/y)) out.push({ name: number, capital: false });
      else return out;
    }
  };
  const slot = (number?: string): Slot => {
    const m = next(/\{\s*([a-zA-Z]\w*)\s*(?:,\s*(\w+|"[^"]*")\s*,?\s*)?/y);
    if (!m) throw wrong('there is no name after {');
    const [, name, how] = m;
    const out: Slot = { name: name[0].toLowerCase() + name.slice(1), capital: /[A-Z]/.test(name[0]), how };
    for (let c; how && (c = next(/(=\d+|\w+)\s*\{/y)); ) {
      (out.cases ??= {})[c[1]] = parts(how === 'plural' ? out.name : number);
      if (!next(/\}\s*/y)) throw wrong('a } is missing');
    }
    if (!next(/\}/y)) throw wrong('a } is missing');
    return out;
  };
  const out = parts();
  if (at < text.length) throw wrong('there is a } too many');
  return out;
}

const parsed = new Map<string, Part[]>();
/** A message with its values, in one language. */
export function fill(text: string, values: Values, l: Lang): string {
  let parts = parsed.get(text);
  if (!parts) parsed.set(text, (parts = parse(text)));
  return say(parts, values, l);
}

function say(parts: Part[], values: Values, l: Lang): string {
  let out = '';
  for (const p of parts) {
    if (typeof p === 'string') {
      out += p;
      continue;
    }
    const v = values[p.name];
    const form = (x: One): string => {
      if (typeof x === 'object' && typeof x.other === 'object' && !isSource(l)) return form(x.other);
      if (!p.cases) return word(x, l);
      const known = typeof x === 'object';
      const n = known ? x.n! : (x as number);
      const own = p.how === 'plural' ? (p.cases[`=${n}`] ?? p.cases[plural(n, l)]) : p.cases[known ? x.is! : x];
      // Of a list every thing takes its own form, and its name stands for this thing alone in there.
      return say(own ?? p.cases.other ?? [], Array.isArray(v) ? { ...values, [p.name]: x } : values, l);
    };
    const s = Array.isArray(v) ? chain(v.map((x) => apart(form(x), l)), p.how, l) : p.cases ? form(v) : apart(form(v), l);
    out += p.capital && (v as Text).is !== 'name' ? begun(s, l) : s;
  }
  return out;
}

/** As a sentence begins with it. Turkish alone has its own rule, i and İ; those of Greek are for whole words in capitals, which lose their accents. */
export const begun = (s: string, l: Lang = lang.value) => (l === 'tr' ? s.charAt(0).toLocaleUpperCase(l) : s.charAt(0).toUpperCase()) + s.slice(1);

const word = (x: One, l: Lang) => (typeof x !== 'object' ? String(x) : l === 'zh' ? x.zh : l === 'en' ? x.en : tr(x));

function chain(names: string[], how: string | undefined, l: Lang): string {
  if (how?.[0] === '"') return names.join(how.slice(1, -1));
  const comma = mark(', ', l);
  if (names.length < 2 || (how !== 'and' && how !== 'or')) return names.join(comma);
  const last = l === 'zh' ? { and: '和', or: '或' }[how] : l === 'en' ? ` ${how} ` : beforeLast(l, how);
  if (last === undefined) return new Intl.ListFormat(locale(l), { type: how === 'and' ? 'conjunction' : 'disjunction' }).format(names);
  return names.slice(0, -1).join(comma) + last + names[names.length - 1];
}

const plurals = new Map<Lang, Intl.PluralRules>();
/** Which form goes with a number. `Intl` takes its time, and for these two it is not needed. */
function plural(n: number, l: Lang): string {
  if (l === 'zh') return 'other';
  if (l === 'en') return n === 1 ? 'one' : 'other';
  let rules = plurals.get(l);
  if (!rules) plurals.set(l, (rules = new Intl.PluralRules(locale(l))));
  return rules.select(n);
}
