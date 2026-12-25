// What a language calls the things of the game and the places in the texts, and whether it does so everywhere: one word
// for one thing, and one spelling for one name. A word is looked for in all its forms.
import { TERMS } from '../src/content/glossary';
import { keyOf, parse, type Lang } from '../src/i18n';
import { languageOf } from '../src/languages';
import { literal, seen, type Entry } from './pairs';
import { palladius } from './palladius';
import { wide, type Owns } from './translations';

export const runs = (s: string, what: RegExp): string[] => s.match(what) ?? [];

/** Words of everyday speech, which a good sentence may do without because one sees what is meant. */
export const PLAIN = ['stone', 'point', 'place', 'move'];
const terms = Object.values(TERMS)
  .filter((t) => t.en !== 'Diufang')
  .map(({ zh, en }) => ({ zh, en, key: keyOf(zh, en), is: new RegExp(`\\b${en.replace(/e$/, '')}\\w*`, 'gi') }))
  .sort((a, b) => b.zh.length - a.zh.length || b.en.length - a.en.length);
export type Term = (typeof terms)[number];
/** The words of the game that are in a text, for which a language should have one word each. What is part of a longer one does not count: a double square is no square. */
export function termsIn(e: Entry): Term[] {
  // 周围 are the surroundings.
  let [zh, en] = [e.zh.replace(/周围/g, ''), seen(e.en)];
  return terms.filter((t) => {
    const rest = en.replace(t.is, '\u0000');
    if (e.key === t.key || !zh.includes(t.zh) || rest === en) return false;
    zh = zh.split(t.zh).join('\u0000');
    en = rest;
    return true;
  });
}

/** Letters as they are compared: small, and without their marks, but those of Hindi and Thai are vowels. */
const bare = (s: string) => s.replace(/[\u00ad\u200b-\u200f\u2060]/g, '').normalize('NFD').replace(/(?![\u0900-\u0e7f])\p{M}/gu, '').normalize('NFC').toLowerCase();
const written = (s: string) => runs(s.replace(/[\u00ad\u200b-\u200f\u2060]/g, '').toLowerCase(), /[\p{L}\p{N}\p{M}]+/gu);
const wordsOf = (s: string) => written(s).map(bare);
/** Whether the words of a language are looked for in a text as a whole, because nothing divides them, or endings stick to them. */
const joined = (l: Lang) => wide(l) || languageOf(l).script === 'thai';
/** What most likely stays of a word in all its forms. */
function stem(word: string, l: Lang): string {
  const { dense, script } = languageOf(l);
  if (script === 'korean') return word.replace(/(.)다$/u, '$1');
  if (dense) return word.replace(/([\u3400-\u9fff\u30a0-\u30ff])[\u3040-\u309f]+$/u, '$1').replace(/^([\u3040-\u309f]+)[うくぐすつぬぶむるい]$/u, '$1');
  if (script === 'thai') return word;
  const main = script === 'devanagari' ? word.replace(/(..)ना$/u, '$1') : word;
  return main.slice(0, Math.max(3, Math.ceil(main.length * 0.6)));
}
/** The consonants of a word, where its vowels come and go: камінь and каменя, kámen and kameny, حجر and أحجار. */
const VOWELS: Partial<Record<Lang, RegExp>> = { ...Object.fromEntries(['ru', 'uk', 'pl', 'cs'].map((l) => [l, /[aeiouyаеиіоуыэюяєъь]/g])), ar: /[اويىةء]/g };
const bones = (word: string, l: Lang) => (VOWELS[l] ? word.replace(VOWELS[l], '') : '');
/** Languages that write one word on to the next: Randlinie, kantlinje, szélvonal. */
const COMPOUNDS: Lang[] = ['de', 'nl', 'sv', 'hu'];
/** What only looks like a word of the game. 丢方 is the game itself, 地方 a place and 对方 the other side; in Romanian four is patru, and a square pătrat. */
const OTHERS: Partial<Record<Lang, RegExp>> = { ...Object.fromEntries(['ja', 'hant'].map((l) => [l, /[丢丟地对對]方|方[向法便言]/g])), ro: /^patr(?:u\p{L}*|a)$/u };
/** What Arabic writes together with a word: and, in, for, the. */
const unjoined = (word: string) => word.replace(/^[وف]?[بكل]?(?:ال|ل)?(?=..)/u, '');
/** Whether a word of a text is most likely a form of this one. */
export function sameWord(word: string, l: Lang): (other: string) => boolean {
  if (l === 'ar') {
    const plain = word.replace(/^ال(?=..)/u, '');
    const bone = bones(plain, l);
    if (bone.length > 2) return (w) => bones(w, l).includes(bone);
    if (bone.length < 2) return (w) => w.includes(plain);
    return (w) => [w, unjoined(w), unjoined(w).replace(/^[ينتا]/u, '')].some((x) => bones(x, l).startsWith(bone));
  }
  const [begins, bone] = [stem(word, l), bones(word, l)];
  // A short beginning says little in the middle of a word.
  return (w) => (joined(l) || begins.length > 3 ? w.includes(begins) : w.startsWith(begins)) || (bone.length > 2 && bones(w, l).startsWith(bone)) || (word.length > 3 && COMPOUNDS.includes(l) && w.includes(word));
}

/** A word of the game in one language: what it is there, how it is found in a text, and the texts that have it and that do without. */
export interface Used {
  term: Term;
  word: string;
  also?: string;
  /** the forms of it that a text has; none if it does without */
  find(text: string): string[];
  /** the forms that were found, and the texts they are in */
  forms: Map<string, Entry[]>;
  without: Entry[];
  /** words that most of those without it have, and few texts about anything else: a second word for the same thing, or a form of it that nobody could guess */
  instead: { word: string; texts: Entry[] }[];
}
export function glossary(entries: Entry[], own: Owns, l: Lang): Used[] {
  const shared = joined(l);
  const chosen = new Map(terms.map((t) => [t.key, wordsOf(own.get(t.key)?.text ?? '')]));
  /** the texts that a word stands in */
  const everywhere = new Map<string, Set<Entry>>();
  for (const e of shared ? [] : entries) {
    const text = own.get(e.key)?.text ?? '';
    for (const w of written(seen(e.values && text ? literal(parse(text)) : text))) if (w.length > 2) everywhere.set(w, (everywhere.get(w) ?? new Set()).add(e));
  }
  const known = new Set([...chosen.values()].flat());
  /** What at least half of these texts have in common, and ten times as often as texts about other things: each word with all its forms. */
  const common = (without: Entry[], about: Set<Entry>): Used['instead'] => {
    if (without.length < 5) return [];
    const some = new Set(without);
    const among = (texts: Set<Entry>) => [...texts].filter((e) => some.has(e));
    const often = [...everywhere].map(([w, texts]) => ({ w, n: among(texts).length })).filter(({ w, n }) => n && !known.has(bare(w)));
    const out: Used['instead'] = [];
    for (const { w } of often.sort((a, b) => b.n - a.n).slice(0, 60)) {
      if (out.some((o) => sameWord(bare(o.word), l)(bare(w)))) continue;
      const is = sameWord(bare(w), l);
      const all = new Set([...everywhere].flatMap(([x, texts]) => (is(bare(x)) ? [...texts] : [])));
      const texts = among(all);
      const elsewhere = [...all].filter((e) => !about.has(e)).length / (entries.length - about.size);
      if (texts.length >= without.length / 2 && texts.length / without.length > 10 * elsewhere) out.push({ word: w, texts });
    }
    return out.sort((a, b) => b.texts.length - a.texts.length).slice(0, 5);
  };
  return Object.values(TERMS).flatMap(({ zh, en }) => {
    const term = terms.find((t) => t.key === keyOf(zh, en));
    const { text: word, also } = (term && own.get(term.key)) ?? {};
    if (!term || !word) return [];
    // Of “loose stone” only what no other word of the game has: a sentence may well leave out the stone.
    const others = new Set([...chosen].filter(([key]) => key !== term.key).flatMap(([, words]) => words));
    const parts = chosen.get(term.key)!.filter((w, _, all) => w.length > 2 || all.length < 2 || shared);
    const looked = parts.filter((w) => !others.has(w));
    const mine = looked.length ? looked : parts.length ? parts : chosen.get(term.key)!;
    const same = mine.map((w) => sameWord(w, l));
    // Somebody has said how these begin. In Arabic the beginning is not what stays.
    const begins = wordsOf(also ?? '');
    const more = begins.map((s) => (l === 'ar' ? sameWord(s, l) : (w: string) => w.startsWith(s)));
    const find = (text: string) => {
      if (shared) {
        const all = bare(seen(text)).replace(OTHERS[l] ?? /^$/, '\u0000');
        const told = begins.filter((s) => all.includes(s));
        return told.length || same.every((is) => is(all)) ? [...new Set([...mine.map((w) => stem(w, l)).filter((s) => all.includes(s)), ...told])] : [];
      }
      const all = written(seen(text)).filter((w) => !OTHERS[l]?.test(bare(w)));
      const told = more.filter((is) => all.some((w) => is(bare(w))));
      if (!told.length && !same.every((is) => all.some((w) => is(bare(w))))) return [];
      return [...new Set(all.filter((w) => [...same, ...told].some((is) => is(bare(w)))))];
    };
    const forms: Used['forms'] = new Map();
    const without: Entry[] = [];
    for (const e of entries) {
      const text = own.get(e.key)?.text;
      if (!text || !termsIn(e).includes(term)) continue;
      const found = find(text);
      if (!found.length) without.push(e);
      for (const w of found) forms.set(w, [...(forms.get(w) ?? []), e]);
    }
    return [{ term, word, also, find, forms, without, instead: common(without, new Set([...without, ...[...forms.values()].flat()])) }];
  });
}

// ---- names ----

/** The words of a text, with a hyphen as a whole and in parts: Šen-si is one name, and Észak-Shaanxi has one in it. */
const wordsIn = (text: string) => runs(seen(text), /[\p{L}\p{M}’ʼʻ\u2060-]+/gu).flatMap((w) => (w.includes('-') ? [w, ...w.split('-').slice(1)] : [w]));
/** As names are compared: without a hyphen, too, which Šan-tung has and šantungský has not. */
const flat = (w: string) => bare(w).replace(/-/g, '');
/** These are no places, and may well be translated. */
const GAMES = /fang(?:qi)?$|^(?:Daguo|Guamin)$/i;
/** A Chinese name, as most of its texts have it, in how many of them, and those that do not. */
export interface Spelled {
  name: string;
  as: string;
  texts: number;
  without: Entry[];
}
/** Nobody tells a translator how to write Zhouzhi in Greek or in Hindi, so what most texts have is taken for right. Languages with Chinese characters have the characters. */
export function spelled(entries: Entry[], own: Owns, l: Lang): Spelled[] {
  const { dense, script } = languageOf(l);
  if (dense) return [];
  const cased = !script || ['latin', 'vietnamese', 'cyrillic', 'greek'].includes(script);
  // Nothing says where a word begins in Thai, or whether a letter before it belongs to it in Arabic.
  const [thai, arabic] = [script === 'thai', script === 'arabic'];
  const least = wide(l) ? 2 : 3;
  const words = new Map(entries.flatMap((e): [Entry, string[]][] => (own.get(e.key)?.text ? [[e, wordsIn(own.get(e.key)!.text)]] : [])));
  /** The same as they are compared, each after a space. */
  const texts = new Map([...words].map(([e, all]) => [e, ` ${all.map(flat).join(' ')} `]));
  /** Everything in a text that could be the lasting part of a name, which begins with a capital letter where a language has them. */
  const parts = (e: Entry): Set<string> => {
    const out = new Set<string>();
    for (const w of words.get(e)!.filter((x) => !cased || /^\p{Lu}/u.test(x)).map(flat))
      for (const from of thai ? w.split('').keys() : arabic ? [0, 1, 2, 3] : [0]) for (let n = least; from + n <= w.length && n <= 16; n++) out.add(w.slice(from, from + n));
    return out;
  };
  const has = (text: string, part: string) => text.includes(thai || arabic ? part : ` ${part}`);
  const named = new Map<string, Entry[]>();
  // Lu is too short to be found again, and the title of a page may well leave a place out.
  for (const e of texts.keys()) for (const name of e.kinds.includes('tab') ? [] : e.names) if (name.length > 2 && !GAMES.test(name)) named.set(name, [...(named.get(name) ?? []), e]);
  return [...named].flatMap(([name, there]) => {
    if (there.length < 3) return [];
    const count = new Map<string, number>();
    for (const e of there) for (const part of parts(e)) count.set(part, (count.get(part) ?? 0) + 1);
    const best = [...count]
      .filter(([, n]) => n > there.length / 2)
      .sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)
      .slice(0, 60)
      // It is in its texts, and hardly in any other.
      .map(([part, n]) => ({ part, n, sure: (2 * n) / (there.length + [...texts.values()].filter((s) => has(s, part)).length) + part.length / 1000 }))
      .sort((a, b) => b.sure - a.sure)[0];
    const itself = flat(name);
    const begins = there.filter((e) => has(texts.get(e)!, itself)).length > there.length / 2 ? itself : best?.sure > 0.6 ? best.part : null;
    if (!begins) return [];
    // As much of it as most texts have, and without the ending that it has there, if it stands without one anywhere.
    const most = thai || wide(l) ? begins : [...count].reduce((a, [b, n]) => (n > there.length / 2 && b.startsWith(a) ? b : a), begins);
    const all = there.flatMap((e) => words.get(e)!);
    const shortest = (some: string[]) => some.sort((a, b) => a.length - b.length)[0];
    const whole = shortest(all.map(flat).filter((w) => w.length >= begins.length && most.startsWith(w))) ?? most;
    // A name is about as long everywhere, and its last letter gives way to an ending, too: Яньань, в Яньане.
    const long = ((script === 'cyrillic' && palladius(name)) || name).length - 1;
    const part = cased && whole.length > 4 ? whole.slice(0, Math.max(begins.length, long)).replace(/[aeiouyаеёиоуыэюяйьіїє]$/u, '') : whole;
    const without = there.filter((e) => !has(texts.get(e)!, part));
    if (!without.length) return [];
    return [{ name, as: thai ? part : shortest(all.filter((w) => has(` ${flat(w)} `, part))), texts: there.length - without.length, without }];
  });
}
