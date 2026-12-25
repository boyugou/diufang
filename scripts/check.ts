// Whether a translation will do. What is `wrong` is not used, and `npm test` fails until it is right. What is `odd`
// may be right, and somebody who knows the language has to look at it.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { TERMS } from '../src/content/glossary';
import { columns } from '../src/content/tradition';
import { keyOf, locale, parse, type Lang, type Part } from '../src/i18n';
import { languageOf, type Script } from '../src/languages';
import { charactersOf, unwritten } from './letters';
import { valueOf } from './notes';
import { isOfSite, KINDS, LINK, names, seen, SHORT, shown, type Entry } from './pairs';
import { palladius } from './palladius';
import { eachOf, isList, long, longest, room, samples, teach, wide, write, type Owns } from './translations';

export interface Found {
  wrong: string[];
  odd: string[];
}

const runs = (s: string, what: RegExp): string[] => s.match(what) ?? [];
const HAN = /[\u2e80-\u2fdf\u3005-\u3007\u3400-\u9fff\uf900-\ufaff]/;

// ---- the values ----

/** What is written around the values, in all forms one after the other. */
const literal = (parts: Part[]): string => parts.map((p) => (typeof p === 'string' ? p : `\u0000${Object.values(p.cases ?? {}).map(literal).join('\u0000')}\u0000`)).join('');
/** Whether a value stands there as it is. */
const shows = (parts: Part[], name: string): boolean => parts.some((p) => typeof p !== 'string' && (p.cases ? Object.values(p.cases).some((c) => shows(c, name)) : p.name === name));
/** Whether a value stands everywhere as {name} and nothing else. */
const asItIs = (parts: Part[], name: string): boolean => parts.every((p) => typeof p === 'string' || (p.name === name ? !p.capital && !p.how : Object.values(p.cases ?? {}).every((c) => asItIs(c, name))));
/** The words that join the things of a list, where a message brings its own: {shapes, " or "}. */
const joints = (parts: Part[]): string[] => parts.flatMap((p) => (typeof p === 'string' ? [] : [...(p.how?.startsWith('"') ? [p.how] : []), ...Object.values(p.cases ?? {}).flatMap(joints)]));
/** A value that brings a capital letter into the middle of a sentence. */
function amid(parts: Part[]): string | undefined {
  for (const [i, p] of parts.entries()) {
    if (typeof p === 'string') continue;
    const before = parts[i - 1];
    if (p.capital && typeof before === 'string' && /[\p{L},;]\s+$/u.test(before)) return p.name;
    const inside = Object.values(p.cases ?? {}).map(amid).find(Boolean);
    if (inside) return inside;
  }
}
/** The forms by number that a message has, for every value that is counted. */
function plurals(parts: Part[], found = new Map<string, Map<string, Part[]>>()) {
  for (const p of parts) {
    if (typeof p === 'string') continue;
    if (p.how === 'plural') found.set(p.name, new Map([...(found.get(p.name) ?? []), ...Object.entries(p.cases ?? {})]));
    Object.values(p.cases ?? {}).forEach((c) => plurals(c, found));
  }
  return found;
}
/** The forms that whole numbers take in a language, each with the numbers that take it. Those that are `given` as =1 need no form. */
export function forms(l: Lang, given: Iterable<string> = []): Map<string, number[]> {
  const rules = new Intl.PluralRules(locale(l));
  const own = new Set(given);
  const out = new Map<string, number[]>();
  for (let n = 0; n <= 120; n++) if (!own.has(`=${n}`)) out.set(rules.select(n), [...(out.get(rules.select(n)) ?? []), n]);
  return out;
}

function values(e: Entry, parts: Part[], l: Lang): Found {
  const wrong: string[] = [];
  const odd: string[] = [];
  const dense = !!languageOf(l).dense;
  const [had, has, hasZh] = [names(parse(e.en)), names(parts), names(parse(e.zh))];
  const counted = plurals(parts);
  // What only one of the two texts says may be left out, or taken over.
  for (const name of (dense ? hasZh : had).keys())
    if (!has.has(name)) {
      if (had.has(name) && hasZh.has(name)) wrong.push(`{${name}} is missing`);
      else if (!dense) odd.push(`{${name}} is missing. The Chinese does without it, too`);
    }
  for (const [name, given] of has) {
    if (!had.has(name) && !hasZh.has(name)) {
      wrong.push(`there is no {${name}} in this text`);
      continue;
    }
    if (valueOf(e, name)?.chinese) wrong.push(`{${name}} is ${valueOf(e, name)!.what}`);
    if (valueOf(e, name)?.plain && !asItIs(parts, name)) wrong.push(`{${name}} is put in as it is: no capital letter and no forms`);
    const known = new Set(['other', ...(had.get(name) ?? []), ...(hasZh.get(name) ?? []), ...(valueOf(e, name)?.forms ?? [])]);
    const byNumber = (form: string) => counted.get(name)?.has(form) && (/^=\d+$/.test(form) || new Intl.PluralRules(locale(l)).resolvedOptions().pluralCategories.includes(form as Intl.LDMLPluralRule));
    if (given.size && !given.has('other')) wrong.push(`{${name}} has no form \`other\``);
    for (const form of given) if (!known.has(form) && !byNumber(form)) wrong.push(`{${name}} is never \`${form}\``);
  }
  for (const [name, given] of counted) {
    const needs = forms(l, given.keys());
    for (const [form, [n]] of needs) if (form !== 'other' && !given.has(form)) wrong.push(`{${name}} has no form \`${form}\`, which ${n} takes`);
    // “One stone” is not enough where 21 takes the same form.
    if ([...given.values()].some((c) => shows(c, name)))
      for (const [form, c] of given) {
        const more = needs.get(form)?.filter((n) => n > 1) ?? [];
        if (form !== 'other' && more.length > 1 && !shows(c, name)) odd.push(`the form \`${form}\` is for ${more.slice(0, 2).join(', ')} and so on, too: the number has to stand in it, as #. Or write =1 for one alone`);
      }
  }
  for (const joint of joints(parts)) if (/\p{L}/u.test(joint) && joints(parse(e.en)).includes(joint)) wrong.push(`${joint} is still English. It joins the things of a list, and is translated like the rest`);
  if (forms(l).size > 1) for (const name of plurals(parse(e.en)).keys()) if (has.has(name) && !counted.has(name)) odd.push(`does nothing around {${name}} change with the number, as it does in the English?`);
  return { wrong, odd };
}

// ---- how it is written ----

/** What was written on computers in Japan and in Taiwan before all characters were in one set: a character that is not in there has slipped in from the Chinese of the mainland. */
const SETS: Partial<Record<Script, [encoding: string, whose: string]>> = { japanese: ['shift_jis', 'Japanese'], traditional: ['big5', 'traditional'] };
const sets = new Map<string, Set<string>>();
function setOf(encoding: string): Set<string> {
  let set = sets.get(encoding);
  if (!set) {
    sets.set(encoding, (set = new Set()));
    const decoder = new TextDecoder(encoding);
    for (let a = 0x81; a < 0xff; a++) for (let b = 0x40; b < 0xff; b++) set.add(decoder.decode(Uint8Array.of(a, b)));
  }
  return set;
}

const word = (...any: string[]) => new RegExp(`(?<!\\p{L})(?:${any.join('|')})(?!\\p{L})`, 'iu');
/** Slips that only one language knows. */
const HABITS: Partial<Record<Lang, [slip: RegExp, why: string][]>> = {
  ru: [
    [/[”‘’]/u, 'quotation marks are « », and „ “ inside of them'],
    [
      // Only where е is never right: it is in выйдет, падает, вышел, легко and мертвы.
      word(
        'еще|ее|нее|мое|твое|свое|чье|причем|вперед|трех|четырех|прием|ребен(?:ок|к[аеу]|ком)|(?!вы)\\p{L}*шел',
        '(?:(?:под)?счет|(?:рас|от|у)чет)[аеуы]?[вмх]?|счет(?:ом|ов)',
        '(?:черн|мертв|желт|зелен|темн|тепл|тверд|тяжел)(?:ый|ая|ое|ые|ых|ым|ыми|ого|ому|ом|ую)',
        '(?:легк|далек|четк|жестк)(?:ий|ая|ое|ие|их|им|ими|ого|ому|ом|ую)',
        'партнер(?:а|у|ом|е|ы|ов|ам|ами|ах)?',
        '(?:(?:по|у|за|с|от|пере)?бь|(?!вы)\\p{L}*йд|(?:при|и)д|(?:от|с|за|вы|пере|по|под|про|раз|при|соз|у)?да|(?:о|до|в|у|от|пере|при|рас|на)?ста|(?:на|со|у)?бер|(?:по|на)?зов|возьм|пойм|начн|(?:подо)?жд|жив|(?:по|при|про|за)?вед|(?:по|при|у)?нес|(?:у|по|про)?пад|клад|(?:по|пере)?верн|раст)(?:ет|ешь|ем|ете)(?:ся|сь)?',
      ),
      'ё is written with its two dots',
    ],
    [/дю\sфон\p{L}/iu, 'дю фон never changes its ending'],
    [/(?<=[\p{L},] )Дю\s/u, 'inside a sentence the name of the game has small letters: дю фон'],
  ],
  es: [[/^[^¿]*\?/u, 'a question begins with ¿']],
};

/** Where the English has a number as a word. */
const NUMBERS = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty'.split(' ');

/** Names that stay in Latin letters everywhere. Others the Chinese has in Latin letters, too. */
const LATIN = /^(?:Diufang|WeChat|Xiaomi|Android|iPhone|iPad|cookies?|Enter|Dock|ZCOOL|XiaoWei|Noto|Sans|Shan|Zheng|SIL|Preact|three|Sohu)$/i;

const PAIRS = ['«»', '「」', '『』', '《》', '[]'];
/** Whether every quotation mark and every bracket that is opened is closed again. */
function closed(s: string): boolean {
  const n = (chars: string) => [...s].filter((c) => chars.includes(c)).length;
  const low = n('„');
  const high = low ? n('“”') === low : n('“') === n('”') || (!n('“') && n('”') % 2 === 0);
  return high && n('(（') === n(')）') && PAIRS.every(([a, b]) => n(a) === n(b));
}
const OPENS = '«»„“”「『‹';

/** How many letters a text has for each letter of the English, or of the Chinese for languages without spaces: about so many. */
const LENGTH: Partial<Record<Script, number>> = { japanese: 1.8, korean: 0.55, traditional: 1 };
const sentences = (s: string) => runs(s, /[.?!…]+[”»“)]*(?=\s|$)|[。？！]/g).length;

/** How many characters stand below each other in a quotation. More would not be seen at once on a phone. */
const COLUMN = 14;

/** What can be said about one text by itself. */
export function check(e: Entry, text: string, l: Lang): Found {
  const wrong: string[] = [];
  const odd: string[] = [];
  const { dense, script, game } = languageOf(l);
  /** A list of what people used has more in it where people had more. */
  const open = e.kinds.some((k) => k === 'things' || k === 'lines');
  let [plain, zh, en] = [text, e.zh, e.en];

  if (e.values) {
    let parts: Part[];
    try {
      parts = parse(text);
    } catch (x) {
      return { wrong: [(x as Error).message], odd };
    }
    const found = values(e, parts, l);
    wrong.push(...found.wrong);
    odd.push(...found.odd);
    [plain, zh, en] = [literal(parts), literal(parse(e.zh)), literal(parse(e.en))];
    const name = amid(parts);
    if (name) odd.push(`{${name[0].toUpperCase()}${name.slice(1)}} is for the beginning of a sentence. In the middle of one it is {${name}}`);
  } else if (/[{}]/.test(text)) wrong.push('there are no values in this text, so no { or }');

  // Links. The words are translated, and where they lead stays.
  const leads = [...plain.matchAll(LINK)].map((m) => m[2]);
  for (const [, , where] of en.matchAll(LINK)) {
    const i = leads.indexOf(where);
    if (i < 0) wrong.push(`the link to ${where} is missing. It is written [your words](${where}), with nothing between the two brackets`);
    else leads.splice(i, 1);
  }
  for (const where of leads) wrong.push(`one link to ${where} too many: the English has ${[...en.matchAll(LINK)].filter((m) => m[2] === where).length || 'none'}`);
  [plain, zh, en] = [seen(plain), seen(zh), seen(en)];
  if (/[[\]]/.test(plain) && !/[[\]]/.test(en) && !wrong.some((w) => w.includes('link'))) wrong.push('[ and ] are for links alone');
  if (isList(e)) {
    const [has, had] = [text.split(' | '), e.en.split(' | ')];
    if (has.length !== text.split(/[|｜]/).length || has.some((x) => !x.trim())) wrong.push('between two things of the list stands one |, with a space on each side of it');
    else if (!open && has.length !== had.length) wrong.push(`this list has ${has.length} things, and the English has ${had.length}`);
  } else if (dense && e.kinds.includes('quote')) {
    const long = columns(plain).find((c) => c.length > COLUMN);
    if (long) odd.push(`it stands upright, in columns of ${COLUMN} characters at most, and “${long}” has ${long.length}. A new one begins after every comma, or, if there is any |, only there`);
  } else if (plain.includes('|') && !en.includes('|')) wrong.push('the | in the Chinese only divides its columns. Leave it out');

  if (/[!¡！]/.test(plain) && !/[!！]/.test(en)) wrong.push('no exclamation marks');
  if (/["']/.test(plain) && !/["']/.test(en)) wrong.push('" and \' are for programs. Use the quotation marks and the apostrophe of your language');
  if (/\.\.\./.test(plain)) wrong.push('… is one character, not three dots');
  if (/\S\s-\s\S/.test(plain) && !/\S\s-\s\S/.test(en)) wrong.push('- joins words. A dash between two parts of a sentence is – or —, as your language has it');
  if (/^\s|\s$/.test(text) && !/^\s|\s$/.test(e.en)) wrong.push('there is a space at the beginning or at the end');
  if (/ {2}/.test(plain) && !/ {2}/.test(en)) wrong.push('there are two spaces in a row');
  const hidden = (dense ? /[\u200c-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/ : /[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/).exec(plain);
  if (hidden) wrong.push(`there is an invisible character in it, U+${hidden[0].charCodeAt(0).toString(16).toUpperCase()}`);
  const mixed = runs(plain, /\p{L}+/gu).find((w) => /\p{Script=Latin}/u.test(w) && /[\p{Script=Cyrillic}\p{Script=Greek}]/u.test(w));
  if (mixed) wrong.push(`“${mixed}” has letters of two alphabets that look alike`);
  const breaks = (s: string) => runs(s, /\n/g).length;
  if (e.kinds.includes('file') && /[\\/:*?<>|]/.test(plain)) wrong.push('the name of a file has none of these: \\ / : * ? < > |');
  if (breaks(text) !== breaks(e.en)) wrong.push(`the English has ${breaks(e.en)} line breaks (\\n), and this has ${breaks(text)}`);
  if (closed(en) && !closed(plain)) odd.push('a quotation mark or a bracket is opened and not closed, or closed and not opened');
  if (OPENS.includes(plain[0]) && !OPENS.includes(en[0]) && /[»“”」』]$/.test(plain) && plain.split(plain[0]).length === 2) odd.push('all of it stands in quotation marks, and the English does not. Where something is quoted, the page shows that by itself');

  const saved = /diufang\.\w+/.exec(en)?.[0];
  if (saved && !plain.includes(saved) && !(dense && /[丢丟]方\.html/.test(plain))) wrong.push(`${saved} is missing. The name of the file stays as it is`);
  for (const point of new Set(runs(dense ? zh : en, /\b[a-o]\d{1,2}(?:x[a-o]\d{1,2})*\b/g))) if (!plain.includes(point)) wrong.push(`${point} is missing`);
  const name = game ? new RegExp(game.replace(/\s/g, '\\s'), 'iu') : /Diufang|丢方|丟方/i;
  // As the name of a file it may stay as it is.
  if (/Diufang/i.test(en.replace(/^diufang|diufang\.\w+/, '')) && (!dense || /丢方/.test(zh)) && !name.test(plain))
    // The website may well say “the game”, but not in the title of a page.
    if (isOfSite(e) && !e.kinds.includes('tab')) odd.push(`the English has the name of the game: ${game ?? 'Diufang'}`);
    else wrong.push(`the game is called ${game ?? 'Diufang (丢方)'} here`);
  for (const [word, what] of [[new RegExp(`(?:${HAN.source})+`, 'g'), 'Chinese'], [/\p{Script=Cyrillic}+/gu, 'Cyrillic letters']] as const) {
    if (dense && what === 'Chinese') continue;
    for (const w of new Set(runs(en, word))) if (!plain.includes(w)) wrong.push(`${w} is missing: what the English has in ${what} stays`);
  }
  if (!dense) {
    const strange = [...new Set(plain)].filter((c) => HAN.test(c) && !en.includes(c) && !(/Diufang/i.test(en) && '丢方'.includes(c)));
    if (strange.length) wrong.push(`${strange.join('')} is Chinese, and the English does not have it`);
  }
  const [encoding, whose] = (script && SETS[script]) ?? [];
  const foreign = encoding ? [...new Set(plain.replace(/丢方/g, ''))].filter((c) => HAN.test(c) && !setOf(encoding).has(c)) : [];
  if (foreign.length) odd.push(`${foreign.join('')} is not a ${whose} character. Is it the Chinese of the mainland?`);
  if (dense && /[\u3040-\u30ff\u3400-\u9fff][,?:;]/.test(plain)) odd.push('between characters it is 、 ， ？ ： and not , ? :');
  for (const [slip, why] of HABITS[l] ?? []) {
    const found = slip.exec(plain);
    if (found) odd.push(`${found[0].length < 20 ? `“${found[0]}”: ` : ''}${why}`);
  }

  // The end of a name changes with the sentence: в Цяньяне, из Сианя.
  const unnamed = l === 'ru' ? e.names.filter((n) => !plain.toLowerCase().includes(palladius(n)!.toLowerCase().replace(/[аеёиоуэюяйь]$/, ''))) : [];
  if (unnamed.length) odd.push(`in Russian ${unnamed.map((n) => `${n} is ${palladius(n)}`).join(', ')}`);

  // What was left in English, whole or in part.
  const letters = !script || script === 'latin' || script === 'vietnamese';
  const words = plain.replace(/\b[\w-]+(?:\.[\w-]+)+/g, '');
  if (text === e.en && runs(en, /[a-z]{3,}/gi).some((w) => !/^diufang$/i.test(w) && !zh.includes(w))) odd.push('this is still the English');
  else {
    const left = letters ? runs(words, /\b(?:the|your|with)\b/giu) : runs(words, /(?<!\p{L})[A-Za-z]{3,}(?!\p{L})/gu).filter((w) => !LATIN.test(w) && !zh.includes(w));
    if (left.length) odd.push(`“${[...new Set(left)].join(' ')}” is still English`);
  }

  const model = dense ? zh : en;
  // What the English has in words may be written in figures.
  const inWords = runs(en.toLowerCase(), /\p{L}+/gu).flatMap((w) => (NUMBERS.includes(w) ? String(NUMBERS.indexOf(w)) : []));
  const figures = runs(en, /\d+/g);
  const digits = (s: string) => runs(s, /\d+/g).filter((n) => figures.includes(n) || !inWords.includes(n)).sort();
  // The 1870s and 80s may be written out: the 1870s and the 1880s.
  const alike = (a: string[], b: string[]) => a.length === b.length && b.every((n) => a.includes(n) || (n.length === 2 && a.some((long) => long.length === 4 && long.endsWith(n))));
  if (!open && !alike(digits(plain), digits(en)) && !alike(digits(plain), digits(zh))) odd.push(`other numbers than in the English: ${digits(plain).join(' ') || 'none'} and ${digits(en).join(' ') || 'none'}`);
  const ends = (s: string) => /([.。…:：?？!！])[”»“」』)）]*\u0000*$/.exec(s)?.[1].replace('。', '.').replace('：', ':').replace('？', '?').replace('！', '!') ?? '';
  if (ends(plain) !== ends(model) && !(ends(model) === '!' && ends(plain) === '.')) odd.push(`it ends ${ends(plain) ? `with ${ends(plain)}` : 'without a stop'}, and the ${dense ? 'Chinese' : 'English'} ${ends(model) ? `with ${ends(model)}` : 'without'}`);

  const [all, allEn, allZh] = [samples(e, text, l), samples(e, e.en, 'en'), samples(e, e.zh, 'zh')];
  // What begins with a number goes on with a small letter.
  const small = (s: string) => /^[^\p{L}\p{N}]*\p{Ll}/u.test(s) && !/^\P{L}*[a-o]\d/u.test(s);
  if (/^\p{Lu}/u.test(allEn[0]) && eachOf(e, all).some(small)) odd.push(/^[^\p{L}{]*\{/u.test(text) ? 'it begins with a small letter once something is put in: write {Who} instead of {who}' : 'the English begins with a capital letter');
  if (e.kinds.includes('word') && e.en === e.en.toLowerCase() && /^\p{Lu}/u.test(text) && !/^de\b/.test(languageOf(l).tag)) odd.push('the English begins with a small letter: this goes into the middle of sentences');

  const most = room(e, l);
  if (most) {
    const is = Math.ceil(long(eachOf(e, all), l));
    if (is > most.all) odd.push(`too long for ${KINDS[most.kind].what}: ${is}, and there is room for about ${most.all}`);
    const word = longest(all);
    const line = dense && most.kind === 'fifth' && all.flatMap((s) => s.split('\u200b')).find((s) => long([s], l) > 3);
    if (line) odd.push(`“${line}” is too long for one line of ${KINDS[most.kind].what}, where three characters stand beside each other. Write \\u200b where it may go on in a second line`);
    if (!dense && long([word], l) > most.word) odd.push(`“${word}” is too long a word for ${KINDS[most.kind].what}, where there is room for about ${most.word} letters in one. Take a shorter one, or write \\u00ad where it may be divided`);
  }
  const size = (s: string) => [...seen(s)].length;
  const [is, was] = [size(all[0]), size((dense ? allZh : allEn)[0])];
  const share = is / was / ((script && LENGTH[script]) ?? 1.1);
  if (!open && was >= (wide(l) ? 12 : 24)) {
    if (share < 0.45) odd.push(`very short: ${is} letters, and the ${dense ? 'Chinese' : 'English'} has ${was}. Is something missing?`);
    else if (share > 2) odd.push(`very long: ${is} letters, and the ${dense ? 'Chinese' : 'English'} has ${was}`);
    else if (share < 0.8 && sentences(plain) < sentences(model)) odd.push(`${sentences(plain)} of ${sentences(model)} sentences, and shorter. Is something missing?`);
  }
  return { wrong, odd };
}

// ---- the words of the game ----

/** Words of everyday speech, which a good sentence may do without because one sees what is meant. */
const PLAIN = ['stone', 'point', 'place', 'move'];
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

/** Letters as they are compared: small, and without their marks. */
const bare = (s: string) => s.replace(/[\u00ad\u200b\u2060]/g, '').normalize('NFD').replace(/\p{M}/gu, '').normalize('NFC').toLowerCase();
const written = (s: string) => runs(s.replace(/[\u00ad\u200b\u2060]/g, '').toLowerCase(), /[\p{L}\p{N}\p{M}]+/gu);
const wordsOf = (s: string) => written(s).map(bare);
/** What most likely stays of a word in all its forms. */
function stem(word: string, l: Lang): string {
  const { dense, script } = languageOf(l);
  if (script === 'korean') return word.replace(/(.)다$/u, '$1');
  if (dense) return word.replace(/([\u3400-\u9fff\u30a0-\u30ff])[\u3040-\u309f]+$/u, '$1').replace(/^([\u3040-\u309f]+)[うくぐすつぬぶむるい]$/u, '$1');
  return word.slice(0, Math.max(3, Math.ceil(word.length * 0.6)));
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
}
export function glossary(entries: Entry[], own: Owns, l: Lang): Used[] {
  const shared = wide(l);
  const chosen = new Map(terms.map((t) => [t.key, wordsOf(own.get(t.key)?.text ?? '')]));
  return Object.values(TERMS).flatMap(({ zh, en }) => {
    const term = terms.find((t) => t.key === keyOf(zh, en));
    const { text: word, also } = (term && own.get(term.key)) ?? {};
    if (!term || !word) return [];
    // Of “loose stone” only what no other word of the game has: a sentence may well leave out the stone.
    const others = new Set([...chosen].filter(([key]) => key !== term.key).flatMap(([, words]) => words));
    const parts = chosen.get(term.key)!.filter((w, _, all) => w.length > 2 || all.length < 2 || shared);
    const looked = parts.filter((w) => !others.has(w));
    const stems = (looked.length ? looked : parts).map((w) => stem(w, l));
    const more = wordsOf(also ?? '');
    // A short beginning says little in the middle of a word.
    const is = (w: string, stem: string) => (shared || stem.length > 3 ? w.includes(stem) : w.startsWith(stem));
    const find = (text: string) => {
      const all = shared ? [seen(text)] : written(seen(text));
      const told = more.filter((s) => all.some((w) => (shared ? bare(w).includes(s) : bare(w).startsWith(s))));
      if (!told.length && !stems.every((s) => all.some((w) => is(bare(w), s)))) return [];
      return [...new Set(shared ? [...stems, ...more].filter((s) => is(bare(all[0]), s)) : all.filter((w) => stems.some((s) => is(bare(w), s)) || told.some((s) => bare(w).startsWith(s))))];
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
    return [{ term, word, also, find, forms, without }];
  });
}

// ---- a whole language ----

/** A mark at the beginning of what somebody says, to see whether all texts use the same. */
const mark = (s: string) => /[«»„“”「『]/.exec(s)?.[0];

/** What there is to say about a language: what is missing, and what is wrong or odd with the rest. */
export function review(entries: Entry[], own: Owns, l: Lang) {
  teach(l, own);
  const wrong = new Map<Entry, string[]>();
  const odd = new Map<Entry, string[]>();
  const note = (to: Map<Entry, string[]>, e: Entry, ...why: string[]) => void (why.length && to.set(e, [...(to.get(e) ?? []), ...why]));
  const there = entries.filter((e) => own.get(e.key)?.text);
  const byKey = new Map(entries.map((e) => [e.key, e]));

  for (const e of there) {
    const o = own.get(e.key)!;
    const found = check(e, o.text, l);
    if (o.was) note(odd, e, `translated when the text was “${o.was}”`);
    note(wrong, e, ...found.wrong, ...(o.zh !== e.zh || o.en !== e.en ? ['the Chinese or the English was changed in this file. They come from the game'] : []));
    note(odd, e, ...found.odd);
  }

  // One word for one thing.
  for (const { term, word, find, forms, without } of glossary(entries, own, l)) {
    // The boxes between the lines are what is most often taken for squares.
    if (term.en === 'square')
      for (const e of there) {
        const found = /\bbox(?:es)?\b/i.test(e.en) && !/squar/i.test(e.en) ? find(own.get(e.key)!.text) : [];
        if (found.length) note(odd, e, `“${found[0]}” is your word for 方 square, which is four stones. The English speaks of a box, the small field between the lines, and that is another thing`);
      }
    if (PLAIN.includes(term.en)) continue;
    const all = new Set([...forms.values()].flat()).size + without.length;
    const itself = byKey.get(term.key)!;
    if (without.length > 4 && without.length > all / 3) note(odd, itself, `this is in ${all - without.length} of ${all} texts about ${term.zh} ${term.en}. Is there another word in the others? If it is this one, only much changed, say how its other forms begin: npm run texts ${l} words ${term.key} …`);
    else for (const e of without) note(odd, e, `“${word}” is your word for ${term.zh} ${term.en}, and it is not in here`);
  }

  // The chapters of a page share one row, and the longest word pays for it. So do the four pages of the website.
  const chapters = there.filter((e) => e.kinds.some((k) => k === 'chapter' || k === 'part' || k === 'strip') && !e.within.flat().includes('site/around:pages.take')).map((e) => ({ e, n: Math.ceil(long([own.get(e.key)!.text], l)) }));
  for (const page of new Set(chapters.flatMap(({ e }) => e.within.flat().filter((w) => /:(?:parts|names|pages)$/.test(w))))) {
    const row = chapters.filter(({ e }) => e.within.flat().includes(page)).sort((a, b) => b.n - a.n);
    const [all, most] = [row.reduce((n, x) => n + x.n, 0), (page.startsWith('site/') ? 56 : 43) * (wide(l) ? 0.51 : 1)];
    if (all > most) note(odd, row[0].e, `the ${row.length} words side by side have ${all} letters together, and there is room for about ${Math.ceil(most)}`);
  }

  // What a text calls by its name has that name, and two things have two.
  const plain = (s: string) => s.replace(/[\u00ad\u200b\u2060]/g, '').replace(/\s/g, ' ').toLowerCase();
  // A name that has quotation marks itself gets others when it stands in some.
  const bareName = (s: string) => plain(s).replace(/[«»„“”‚‘’「」『』]/g, '');
  const inQuotes = (s: string) => plain(s).split(/[«»„“”「」『』]/).filter((_, i) => i % 2).map((part) => part.trim());
  const labels = new Map<string, Entry>();
  for (const e of there) {
    const text = own.get(e.key)!.text;
    for (const key of e.calls) {
      const name = own.get(key)?.text;
      const other = byKey.get(key)!;
      if (!name) continue;
      const quoted = inQuotes(text);
      const more = quoted.includes(plain(name)) ? undefined : quoted.find((part) => part.includes(plain(name)));
      if (more || !bareName(text).includes(bareName(name))) note(odd, e, `${other.zh} ${other.en} is called “${name}” where it stands, and here ${more ? `“${more}”` : 'it has another name'}`);
    }
    if (e.en.length > SHORT || e.kinds.includes('word')) continue;
    const place = `${e.at[0].replace(/:[^:]*$/, '')} ${plain(text)}`;
    const other = labels.get(place);
    if (other && other.zh !== e.zh && other.en !== e.en) note(odd, e, `“${text}” is also what you have for ${other.zh} ${other.en}. Can one tell them apart where they stand?`);
    else if (!other) labels.set(place, e);
  }

  // The same quotation marks everywhere.
  const marks = new Map<string, Entry[]>();
  for (const e of there) {
    const m = mark(own.get(e.key)!.text);
    if (m) marks.set(m, [...(marks.get(m) ?? []), e]);
  }
  const [usual, ...others] = [...marks].sort((a, b) => b[1].length - a[1].length);
  for (const [m, some] of others) if (usual[1].length > some.length * 2) for (const e of some) note(odd, e, `the quotation mark is ${m} here, and ${usual[0]} in most of your texts`);

  const gone = [...own.keys()].filter((key) => !byKey.has(key)).length;
  return { missing: entries.filter((e) => !own.get(e.key)?.text), wrong: [...wrong], odd: [...odd], gone };
}

/** Writes a language down, as `tidy` has it. Where only the Chinese or only the English of a text has changed, the translation is most likely still right, and stays. */
export function save(root: string, l: Lang, entries: Entry[], own: Owns) {
  const now = new Set(entries.map((e) => e.key));
  const gone = [...own].filter(([key, o]) => o.text && !now.has(key)).map(([, o]) => o);
  for (const e of gone.length ? entries : []) {
    if (own.get(e.key)?.text) continue;
    const from = gone.find((o) => o.zh === e.zh) ?? gone.find((o) => o.en === e.en);
    if (from && !check(e, from.text, l).wrong.length) own.set(e.key, { ...from, zh: e.zh, en: e.en, was: from.zh === e.zh ? from.en : from.zh });
  }
  for (const [key, o] of own) own.set(key, { ...o, text: tidy(o.text, l) });
  write(root, l, entries, own);
}

/** What people write by habit, and what is better for the lines of a page: none begins with a dash, with the stops that French sets apart, with the last two letters of a word (кто-то, est-il, Wi-Fi) or with a Korean ending after a bracket, and none divides the name of the game. */
export function tidy(text: string, l: Lang): string {
  const { game } = languageOf(l);
  const lines = (l === 'ko' ? text.replace(/(?<=[)”’])(?=\p{Script=Hangul})/gu, '\u2060') : text)
    .replace(/ (?=[–—] |[?!:;»])/g, '\u00a0')
    .replace(/« /g, '«\u00a0')
    .replace(/(?<=[\p{L}\p{N}])-(?=(?:\p{Script=Latin}{1,2}(?![\p{Script=Latin}\p{N}])|\p{Script=Cyrillic}{1,2}(?![\p{Script=Cyrillic}\p{N}])))/gu, '-\u2060');
  return game?.includes(' ') ? lines.replace(new RegExp(game.replace(' ', '[ \\u00a0]'), 'giu'), (is) => is.replace(' ', '\u00a0')) : lines;
}

/** These are never seen: where a word may be divided, where a line may break and where it must not, and every kind of space. */
const UNSEEN = /[\u00ad\u200b\u2060\s]/;
/** The characters of a language that its fonts do not have, and that a system font would have to show. */
export function lacking(root: string, l: Lang, entries: Entry[], own: Owns): string {
  const { script } = languageOf(l);
  if (!script) return '';
  const out = new Set<string>();
  for (const face of ['display', 'sans'] as const) {
    const fonts = [`${script}-${face}`, face, ...(face === 'sans' ? ['names'] : [])].map((f) => join(root, `src/assets/fonts/${f}.woff2`)).filter(existsSync).map(charactersOf);
    // What is only ever read in small letters needs no large ones.
    const texts = entries.filter((e) => shown(e) && (face === 'sans' || e.kinds.some((k) => ['menu', 'choice', 'seal', 'button', 'heading', 'item', 'big'].includes(k)))).map((e) => own.get(e.key)?.text ?? '');
    for (const c of [...texts, unwritten(locale(l))].join('')) if (!UNSEEN.test(c) && !fonts.some((f) => f.has(c.codePointAt(0)!))) out.add(c);
  }
  return [...out].join('');
}
