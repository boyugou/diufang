// Whether a translation will do. What is `wrong` is not used, and `npm test` fails until it is right. What is `odd`
// may be right, and somebody who knows the language has to look at it.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { columns } from '../src/content/tradition';
import { locale, parse, type Lang, type Part } from '../src/i18n';
import { languageOf, type Script } from '../src/languages';
import { charactersOf, unwritten } from './letters';
import { valueOf } from './notes';
import { isOfSite, KINDS, LINK, literal, names, seen, SHORT, shown, type Entry } from './pairs';
import { palladius } from './palladius';
import { eachOf, isList, long, longest, room, samples, teach, wide, write, type Owns } from './translations';
import { glossary, PLAIN, runs, sameWord, spelled } from './words';

export interface Found {
  wrong: string[];
  odd: string[];
}

const HAN = /[\u2e80-\u2fdf\u3005-\u3007\u3400-\u9fff\uf900-\ufaff]/;

// ---- the values ----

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

/** Whether a word comes right after a value, which may have to change with it. */
const beforeWord = (parts: Part[], name: string): boolean => parts.some((p, i) => typeof p !== 'string' && (p.cases ? Object.values(p.cases).some((c) => beforeWord(c, name)) : p.name === name && /^\s\p{L}/u.test(String(parts[i + 1] ?? ''))));
/** After a number a thing keeps its one form there: üç taş, three stone. */
const AFTER_NUMBERS: Lang[] = ['tr', 'hu', 'uz', 'kk', 'ky', 'mn'];

function values(e: Entry, parts: Part[], l: Lang): Found {
  const wrong: string[] = [];
  const odd: string[] = [];
  const [had, has, hasZh] = [names(parse(e.en)), names(parts), names(parse(e.zh))];
  const counted = plurals(parts);
  // What only one of the two texts says may be left out, or taken over.
  for (const name of had.keys()) if (hasZh.has(name) && !has.has(name)) wrong.push(`{${name}} is missing`);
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
  if (forms(l).size > 1 && !AFTER_NUMBERS.includes(l)) for (const name of plurals(parse(e.en)).keys()) if (!counted.has(name) && beforeWord(parts, name)) odd.push(`does nothing around {${name}} change with the number, as it does in the English?`);
  return { wrong, odd };
}

// ---- how it is written ----

/** What was written on computers in Japan and in Taiwan before all characters were in one set: a character that is not in there has slipped in from the Chinese of the mainland. Japan has fewer of them, but names keep theirs. */
const SETS: Partial<Record<Script, [encodings: string[], whose: string]>> = { japanese: [['shift_jis', 'big5'], 'Japanese'], traditional: [['big5'], 'traditional'] };
/** The name of the game, and those of Yin Xun and Dabancheng. */
const OURS = '丢方卂坂';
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
const KAZAKH: [RegExp, string] = [/[әғқұһі]/iu, 'this is a letter of Kazakh'];
/** What the Dungans call the shapes and the ways to play. Any language with Cyrillic letters may have it from the Russian. */
const DUNGAN = 'вуҗүәзы|ё-\u2060?лёнфон|чон фон|сынсы да дуан|чи дар фон';
/** Slips that only one language knows. */
const HABITS: Partial<Record<Lang, [slip: RegExp, why: string][]>> = {
  ru: [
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
  ms: [
    [
      word('bisa|karena|gratis|ponsel|layar|tombol|berkas|nomor|situs|menit|kapan|kemarin|mau|beda|berbeda|perbedaan|resmi|perangkat|provinsi|propinsi|kabupaten|tiongkok|kantor|senin|jumat', '(?:men|di|ter)?coba(?:lah|an)?|(?:meng|di)?unduh(?:an)?'),
      'this is Indonesian, or means something else in Malay',
    ],
  ],
  sv: [[/[æø]/iu, 'this is a letter of Danish or Norwegian']],
  cs: [[/[ľĺŕäô]/iu, 'this is a letter of Slovak']],
  hu: [[/[õûô]/iu, 'the long ö and ü are ő and ű']],
  ro: [
    [/[şţ]/iu, 'ș and ț have a comma below them, no cedilla'],
    [/(?<!\p{L})(?!(?:ne|re|pre|bine|dez|sub)î)\p{L}+î\p{L}/iu, 'inside a word it is â'],
  ],
  uz: [
    [/[og][’‘ʼ]/iu, 'oʻ and gʻ are written with ʻ, U+02BB'],
    [/(?<![og])[’‘ʻ](?=\p{L})/iu, 'the sign in maʼno is ʼ, U+02BC'],
    [/[çşğıöüñə]/iu, 'Uzbek does not have this letter. It writes ch, sh, gʻ, oʻ, ng'],
  ],
  uk: [[/[ыэёъ]/iu, 'this is a letter of Russian']],
  ky: [KAZAKH],
  mn: [KAZAKH, [/ң/iu, 'Mongolian does not have this letter']],
  el: [
    [/\?/u, 'Greek asks with ;'],
    [/;\s+\p{Ll}/u, 'in Greek ; is the question mark. What English sets apart with ; has · here'],
    [/(?<=\p{L})σ(?!\p{L})/u, 'at the end of a word it is ς'],
  ],
  ar: [
    [/[\u0600-\u06ff][»)]?\s?[,;?]/u, 'in Arabic it is ، ؛ ؟'],
    [/[\u06a9\u06cc\u06be\u06c1]/u, 'this is a letter of Persian or Urdu. Arabic has ك ي ه'],
  ],
  hi: [[/[\u0900-\u097f]{2,}[”)]?(?:\s?\.|\|)(?=\s|$)/u, 'a sentence ends with ।']],
  th: [[/[\u0e00-\u0e7f]{2,}[”)]?\s?\.(?=\s|$)/u, 'Thai has no full stop. A space stands between two sentences']],
};
/** The quotation marks of every language, and those inside of them. */
const QUOTES: Partial<Record<Lang, string>> = {
  ...Object.fromEntries(['ru', 'uk', 'kk', 'ky', 'mn'].map((l) => [l, l === 'ru' ? '«»„“' : '«»„“”'])),
  ...Object.fromEntries(['es', 'fr', 'it', 'el', 'ar'].map((l) => [l, '«»“”'])),
  ...Object.fromEntries(['de', 'cs'].map((l) => [l, '„“‚‘'])),
  ...Object.fromEntries(['pl', 'ro'].map((l) => [l, '„”«»'])),
  ...Object.fromEntries(['ja', 'hant'].map((l) => [l, '「」『』'])),
  hu: '„”»«',
  sv: '””’’',
};
const quotesOf = (l: Lang) => QUOTES[l] ?? '“”‘’';

/** What cannot be seen, and is only wrong where a script has no use for it: Chinese characters and Thai may go on in a new line there, Hindi says how two letters join, and Arabic which way a mark belongs. */
const HIDDEN = /[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g;
const NEEDED: Partial<Record<Script, string>> = { japanese: '\u200b', traditional: '\u200b', thai: '\u200b', devanagari: '\u200c\u200d', arabic: '\u200e\u200f' };
/** Scripts that know no capital letters. */
const CASELESS: Script[] = ['arabic', 'devanagari', 'thai', 'japanese', 'korean', 'traditional'];

const ONES = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
const TENS = 'twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
const SPELLED = new RegExp(`\\b(?:(${TENS.join('|')})(?:-(${ONES.slice(1, 10).join('|')}))?|(${ONES.join('|')}))\\b`, 'gi');
/** The numbers that an English text has in words. */
const inWords = (en: string): string[] => [
  ...[...en.toLowerCase().matchAll(SPELLED)].map(([, ten, one, alone]) => String(alone ? ONES.indexOf(alone) : (TENS.indexOf(ten) + 2) * 10 + (one ? ONES.indexOf(one) : 0))),
  ...[/\b(?:an?|once|first)\b/i, /\b(?:both|twice|second)\b/i, /\bthird\b/i].flatMap((is, i) => (is.test(en) ? [String(i + 1)] : [])),
];

/** What an iPhone, a Mac or Chrome calls these things where it does not speak the language. The translation stands beside it. */
const ENGLISH_PHONES: Lang[] = ['kk', 'ky', 'mn', 'uz'];
const ON_PHONES = /\b(?:Share|View More|Add to Home [Ss]creen|Add to Dock|Install and create shortcut|Applications|File|Add)\b/g;
/** Names that stay in Latin letters everywhere. Others the Chinese has in Latin letters, too. */
const LATIN = /^(?:\p{L}*fang|guamin|kang|WeChat|Xiaomi|Android|iPhone|iPad|cookies?|Enter|Dock|ZCOOL|XiaoWei|Noto|Sans|Shan|Zheng|SIL|Apache|License|Preact|three|Sohu)$/iu;
/** Whether a word is a name that a translation may leave as it is. */
const stays = (w: string, e: Entry) => LATIN.test(w) || e.zh.includes(w) || e.names.some((n) => n.split('’').includes(w));
/** Names of people, which other alphabets write in their own letters. */
const PEOPLE = /^(?:Olli|Salmi|Masukawa|Sushanlo)$/;

const PAIRS = ['«»', '「」', '『』', '《》', '[]'];
/** Whether every quotation mark and every bracket that is opened is closed again. */
function closed(s: string): boolean {
  const n = (chars: string) => [...s].filter((c) => chars.includes(c)).length;
  const low = n('„');
  const high = low ? n('“”') === low : n('“') === n('”') || (!n('“') && n('”') % 2 === 0);
  return high && n('(（') === n(')）') && PAIRS.every(([a, b]) => n(a) === n(b));
}
const OPENS = '«»„“”「『‹';

/** How many letters a text has for each letter of the English, and for each character of the Chinese: about so many. */
const LENGTH: Partial<Record<Script, [en: number, zh: number]>> = { japanese: [0.6, 1.8], korean: [0.55, 1.6], traditional: [0.33, 1], arabic: [0.9, 2.7], thai: [0.9, 2.7] };
/** The marks of a sentence as English has them. Hindi ends one with a stroke, Arabic turns its marks around, and Greek asks with a semicolon. */
const marks = (s: string, l: Lang) => (l === 'el' ? s.replace(/[;\u037e]/g, '?') : s).replace(/।/g, '.').replace(/؟/g, '?');
const sentences = (s: string) => runs(s, /[.?!…]+[”»“)]*(?=\s|$)|[。？！]/g).length;

/** The room in KINDS is what a translator is told to aim at. A letter or two more do no harm. */
const about = (room: number) => room * 1.15 + 1;
/** How many characters stand below each other in a quotation. More would not be seen at once on a phone. */
const COLUMN = 14;

/** What can be said about one text by itself. */
export function check(e: Entry, text: string, l: Lang): Found {
  const wrong: string[] = [];
  const odd: string[] = [];
  const { dense, script, game } = languageOf(l);
  // It has a space where others have a stop, and mostly does without a question mark, too.
  const stops = script !== 'thai';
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
    const name = script && CASELESS.includes(script) ? undefined : amid(parts);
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
  const hidden = runs(plain, HIDDEN).find((c) => !(script && NEEDED[script]?.includes(c)));
  if (hidden) wrong.push(`there is an invisible character in it, U+${hidden.charCodeAt(0).toString(16).toUpperCase()}`);
  const mixed = runs(plain, /\p{L}+/gu).find((w) => /\p{Script=Latin}/u.test(w) && /[\p{Script=Cyrillic}\p{Script=Greek}]/u.test(w));
  if (mixed) wrong.push(`“${mixed}” has letters of two alphabets that look alike`);
  const breaks = (s: string) => runs(s, /\n/g).length;
  if (e.kinds.includes('file') && /[\\/:*?<>|]/.test(plain)) wrong.push('the name of a file has none of these: \\ / : * ? < > |');
  if (breaks(text) !== breaks(e.en)) wrong.push(`the English has ${breaks(e.en)} line breaks (\\n), and this has ${breaks(text)}`);
  const quotes = quotesOf(l);
  const own = runs(plain, /[«»„“”「」『』]/g);
  if (own.length && (own.some((q) => !quotes.includes(q)) || !(own[0] === quotes[0] || own[0] === '『'))) odd.push(`the quotation marks of your language are ${[...quotes.slice(0, 2)].join(' ')}, and ${[...quotes.slice(2, 4)].join(' ')} inside of them`);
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
  const [encodings, whose] = (script && SETS[script]) ?? [];
  const foreign = encodings ? [...new Set(plain)].filter((c) => HAN.test(c) && !OURS.includes(c) && !encodings.some((x) => setOf(x).has(c))) : [];
  if (foreign.length) odd.push(`${foreign.join('')} is not a ${whose} character. Is it the Chinese of the mainland?`);
  if (dense && /[\u3040-\u30ff\u3400-\u9fff][,?:;]/.test(plain)) odd.push('between characters it is 、 ， ？ ： and not , ? :');
  const mine = plain.replace(new RegExp([DUNGAN, ...runs(en, /[\p{Script=Cyrillic}-]{2,}/gu)].join('|'), 'g'), '');
  for (const [slip, why] of HABITS[l] ?? []) {
    const found = slip.exec(mine);
    if (found) odd.push(`${found[0].length < 20 ? `“${found[0]}”: ` : ''}${why}`);
  }
  if (/[٠-٩۰-۹०-९๐-๙]/.test(plain)) odd.push('the game writes numbers with 0 to 9, in all languages');

  // The end of a name changes with the sentence: в Цяньяне, из Сианя.
  const unnamed = l === 'ru' ? e.names.filter((n) => !plain.toLowerCase().includes(palladius(n)!.toLowerCase().replace(/[аеёиоуэюяйь]$/, ''))) : [];
  if (unnamed.length) odd.push(`in Russian ${unnamed.map((n) => `${n} is ${palladius(n)}`).join(', ')}`);

  // What was left in English, whole or in part.
  const letters = !script || script === 'latin' || script === 'vietnamese';
  // The name of a file or of a website may stay as it is, and so may a word that many languages have, alone: Auto, Normal, Pause.
  const words = plain.replace(/\b[\w-]+(?:\.[\w-]+)+|^[a-z]+(?:-[a-z]+)+$|QR codes?/gi, '').replace(ENGLISH_PHONES.includes(l) ? ON_PHONES : /^$/, '');
  if (text === e.en && letters) {
    if (runs(words, /\p{L}{2,}/gu).length > 1 && runs(words, /[a-z]{3,}/gi).some((w) => !stays(w, e) && !PEOPLE.test(w))) odd.push('this is still the English');
  } else {
    const left = letters ? runs(words, /\b(?:the|your|with)\b/giu) : runs(words, /(?<!\p{L})[A-Za-z]{3,}(?!\p{L})/gu).filter((w) => !stays(w, e));
    if (left.length) odd.push(`“${[...new Set(left)].join(' ')}” is still English`);
  }

  const model = dense ? zh : en;
  // A small number may be in words here and in figures there, and Thai counts one step where English takes a step. Others are the same in both, but every language has its own way with the 1870s and 80s.
  const digits = (s: string) => [...new Set(runs(s, /\d+/g))];
  const like = (s: string) => digits(plain).every((n) => digits(s).includes(n) || inWords(en).includes(n) || (n === '1' && script === 'thai')) && digits(s).every((n) => +n <= 12 || digits(plain).includes(n));
  if (!open && !/\d0s\b/.test(en) && !like(en) && !like(zh)) odd.push(`other numbers than in the English: ${digits(plain).join(' ') || 'none'} and ${digits(en).join(' ') || 'none'}`);
  const ends = (s: string) => /([.。…:：?？!！])(?:\s?[”»“’‘」』)）])*\u0000*$/.exec(marks(s, l))?.[1].replace('。', '.').replace('：', ':').replace('？', '?').replace('！', '!') ?? '';
  const [is, was] = [ends(plain), ends(model)];
  // What English says without a verb is often a question elsewhere, “!” is never needed, and Hungarian has a stop behind a date.
  const free = [is, was].every((x) => !x || x === '?') || (was === '!' && is === '.') || (!was && /\d\.$/.test(plain));
  if (stops && is !== was && is !== ends(dense ? en : zh) && !free) odd.push(`it ends ${is ? `with ${is}` : 'without a stop'}, and the ${dense ? 'Chinese' : 'English'} ${was ? `with ${was}` : 'without'}`);

  const [all, allEn, allZh] = [samples(e, text, l), samples(e, e.en, 'en'), samples(e, e.zh, 'zh')];
  // What begins with a number goes on with a small letter, and some things have one everywhere: c3, macOS, diufang.apk, “me”.
  const small = (s: string) => /^[^\p{L}\p{N}]*\p{Ll}/u.test(s) && !/^(?:\P{L}*[a-o]\d|\p{Ll}+\p{Lu}|[\w-]+\.\w|[«„“「])/u.test(s);
  if (!(script && CASELESS.includes(script)) && /^\p{Lu}/u.test(allEn[0]) && eachOf(e, all).some(small)) odd.push(/^[^\p{L}{]*\{/u.test(text) ? 'it begins with a small letter once something is put in: write {Who} instead of {who}' : 'the English begins with a capital letter');
  if (e.kinds.includes('word') && e.en === e.en.toLowerCase() && /^\p{Lu}/u.test(text) && !/^de\b/.test(languageOf(l).tag)) odd.push('the English begins with a small letter: this goes into the middle of sentences');

  const most = room(e, l);
  if (most) {
    const is = Math.ceil(long(eachOf(e, all), l));
    if (is > about(most.all)) odd.push(`too long for ${KINDS[most.kind].what}: ${is}, and there is room for about ${most.all}`);
    const word = longest(all);
    const line = dense && most.kind === 'fifth' && all.flatMap((s) => s.split('\u200b')).find((s) => long([s], l) > 3);
    if (line) odd.push(`“${line}” is too long for one line of ${KINDS[most.kind].what}, where three characters stand beside each other. Write \\u200b where it may go on in a second line`);
    if (!dense && long([word], l) > about(most.word)) odd.push(`“${word}” is too long a word for ${KINDS[most.kind].what}, where there is room for about ${most.word} letters in one. Take a shorter one, or write \\u00ad where it may be divided`);
  }
  const size = (s: string) => [...seen(s)].length;
  const per = (script && LENGTH[script]) ?? [1.1, 3.3];
  const shares = [allEn[0], allZh[0]].map((s, i) => size(all[0]) / size(s) / per[i]);
  const [stand, want] = [sentences(marks(plain, l)), Math.min(sentences(en), sentences(zh))];
  // Where one of the two is short itself, a translation may be, too.
  if (!open && size(allEn[0]) >= 24) {
    if (Math.max(...shares) < 0.4 && size(allEn[0]) >= 40) odd.push(`very short: ${size(all[0])} letters, and the English has ${size(allEn[0])}. Is something missing?`);
    else if (Math.min(...shares) > 2) odd.push(`very long: ${size(all[0])} letters, and the English has ${size(allEn[0])}`);
    else if (stops && shares[dense ? 1 : 0] < 0.65 && stand < want) odd.push(`${stand} of ${want} sentences, and much shorter. Is something missing?`);
  }
  return { wrong, odd };
}

// ---- a whole language ----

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

  // One word for one thing. A text may well do without it, but where several have the same other word, there are two.
  for (const { term, find, forms, without, instead } of glossary(entries, own, l)) {
    // The boxes between the lines are what is most often taken for squares.
    if (term.en === 'square')
      for (const e of there) {
        const found = /格/.test(e.zh) && !/方/.test(e.zh) && /\bbox(?:es)?\b/i.test(e.en) && !/squar/i.test(e.en) ? find(own.get(e.key)!.text) : [];
        if (found.length) note(odd, e, `“${found[0]}” is your word for 方 square, which is four stones. The English speaks of a box, the small field between the lines, and that is another thing`);
      }
    if (PLAIN.includes(term.en)) continue;
    const all = new Set([...forms.values()].flat()).size + without.length;
    const [second] = instead;
    const same = `If that is only another form of it, say how it begins: npm run texts ${l} words ${term.key} …`;
    if (second) note(odd, byKey.get(term.key)!, `${second.texts.length} of ${all} texts about ${term.zh} ${term.en} have “${second.word}” in its place: ${second.texts.slice(0, 12).map((e) => e.key).join(', ')}${second.texts.length > 12 ? ' …' : ''}. One thing has one word. ${same}`);
    else if (without.length > 4 && without.length > all / 3) note(odd, byKey.get(term.key)!, `this is in ${all - without.length} of ${all} texts about ${term.zh} ${term.en}. What do the others have? ${same}`);
  }

  // One spelling for one name.
  for (const { name, as, texts, without } of l === 'ru' ? [] : spelled(entries, own, l)) for (const e of without) note(odd, e, `${name} is “${as}” in ${texts} other texts, and not in here. Which is right?`);

  // The chapters of a page share one row, and the longest word pays for it. So do the four pages of the website.
  const chapters = there.filter((e) => e.kinds.some((k) => k === 'chapter' || k === 'part' || k === 'strip') && !e.within.flat().includes('site/around:pages.take')).map((e) => ({ e, n: Math.ceil(long([own.get(e.key)!.text], l)) }));
  for (const page of new Set(chapters.flatMap(({ e }) => e.within.flat().filter((w) => /:(?:parts|names|pages)$/.test(w))))) {
    const row = chapters.filter(({ e }) => e.within.flat().includes(page)).sort((a, b) => b.n - a.n);
    const [all, most] = [row.reduce((n, x) => n + x.n, 0), (page.startsWith('site/') ? 56 : 43) * (wide(l) ? 0.51 : 1)];
    if (all > most * 1.1) note(odd, row[0].e, `the ${row.length} words side by side have ${all} letters together, and there is room for about ${Math.ceil(most)}`);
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
      // A single word may have another ending in a sentence, but not in quotation marks.
      const bent = /^\p{L}+$/u.test(name) && runs(plain(text), /\p{L}+/gu).some(sameWord(plain(name), l));
      if (more || !(bareName(text).includes(bareName(name)) || bent)) note(odd, e, `${other.zh} ${other.en} is called “${name}” where it stands, and here ${more ? `“${more}”` : 'it has another name'}`);
    }
    if (e.en.length > SHORT || e.kinds.includes('word')) continue;
    const place = `${e.at[0].replace(/:[^:]*$/, '')} ${plain(text)}`;
    const other = labels.get(place);
    // Beside each other one has to tell them apart. Elsewhere the same word may be right for both.
    if (other && other.zh !== e.zh && other.en !== e.en && e.beside.some((row) => row.replace(/[[\]]/g, '').split(' | ').includes(other.en))) note(odd, e, `“${text}” is also what you have for ${other.zh} ${other.en}. Can one tell them apart where they stand?`);
    else if (!other) labels.set(place, e);
  }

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
  return game ? lines.replace(new RegExp(game.replace(/\s/, '\\s'), 'giu'), (is) => is.replace(/\s/, '\u00a0')) : lines;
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
