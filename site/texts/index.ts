// What the pages of the site say, in every language. Chinese (zh.ts) and English (en.ts) have the same keys. Every other
// language is a file beside them, <id>.json, with its own words for each pair of the two, as src/texts has them for the
// game, and the same tool looks after both: `npm run texts`, and src/texts/README.md for whoever translates.
import { keyOf, type Words } from '../../src/i18n';
import { isSource, languageOf, type Lang, type Language } from '../../src/languages';
import en from './en';
import zh from './zh';

/** What a language has to say: the same keys as the Chinese, in which everything is written first. */
export type Texts = typeof zh;
type Tree = string | Tree[] | { [name: string]: Tree };

/** A text in the two languages of the source, and where it stands: front.how.lead. */
export interface Pair {
  place: string;
  zh: string;
  en: string;
}

/** These lists are one text each, with | between their things: what belongs together is translated together. */
const LISTS = /^front\.lines$|^how\.worth$|\.answers$/;
const BETWEEN = ' | ';

/** The tree of all texts, with what `say` has in the place of every pair. */
function through(say: (pair: Pair) => string): Texts {
  const go = (zh: Tree, en: Tree, place: string): Tree => {
    if (typeof zh === 'string') return zh || en ? say({ place, zh, en: en as string }) : '';
    if (LISTS.test(place)) return (zh as string[]).length ? say({ place, zh: (zh as string[]).join(BETWEEN), en: (en as string[]).join(BETWEEN) }).split(BETWEEN) : [];
    if (Array.isArray(zh)) return zh.map((x, i) => go(x, (en as Tree[])[i], `${place}.${i}`));
    return Object.fromEntries(Object.entries(zh).map(([name, x]) => [name, go(x, (en as Record<string, Tree>)[name], place ? `${place}.${name}` : name)]));
  };
  return go(zh, en, '') as Texts;
}

/** What follows from a language without anybody translating it: the name of the game, and what stands between several answers to one question, be it ideas or things. */
const ITSELF: Record<string, (l: Language) => string> = {
  name: ({ id, dense, game = 'Diufang' }) => (id === 'hant' ? '丟方' : dense ? '丢方' : game.replace(' ', '\u00a0')),
  'yours.said.comma': ({ id, dense, rtl }) => (id === 'ja' ? '、' : dense ? '，' : rtl ? '، ' : ', '),
  'yours.said.and': ({ dense, rtl }) => (dense ? '、' : rtl ? '، ' : ', '),
};
/** What leaves the page as plain text, such as the name of a file, has none of the marks that hold a line together. */
const PLAIN = /\.file$|^yours\.said\.(?:issue|nowhere|head|foot)$/;

/** Every text that somebody has to translate, in the order of the pages. */
export function pairs(): Pair[] {
  const all: Pair[] = [];
  through((pair) => {
    if (!ITSELF[pair.place]) all.push(pair);
    return '';
  });
  return all;
}

const files = import.meta.glob<Words>(['./*.json', '../../src/texts/*.json'], { eager: true, import: 'default' });
/** What the game says in a language. The pages quote it, and some of their own texts are in there, too. */
export const gameOf = (l: Lang): Words | undefined => files[`../../src/texts/${l}.json`];

/** The words of a language for the pairs of the source, those of the game among them, by their keys. */
function wordsOf(l: Lang): Map<string, string> {
  const own = new Map<string, string>();
  for (const texts of [...Object.values(gameOf(l) ?? {}), ...Object.values(files[`./${l}.json`] ?? {})]) for (const [key, { [l]: text }] of Object.entries(texts)) if (text) own.set(key, text);
  return own;
}
/** What nobody has translated into a language yet. */
export function missing(l: Lang): Pair[] {
  const own = wordsOf(l);
  return isSource(l) ? [] : pairs().filter(({ zh, en }) => !own.has(keyOf(zh, en)));
}

/**
 * Everything that the pages say in a language, or null if nobody has begun to translate them. What is missing is
 * English, as in the game, so a new text takes no page away. From when on there are pages, languages.ts decides.
 */
export function textsOf(l: Lang): Texts | null {
  if (isSource(l)) return l === 'zh' ? zh : en;
  if (!files[`./${l}.json`]) return null;
  const own = wordsOf(l);
  return through(({ place, zh, en }) => {
    const text = ITSELF[place]?.(languageOf(l)) ?? own.get(keyOf(zh, en)) ?? en;
    return PLAIN.test(place) ? text.replace(/\u00a0/g, ' ').replace(/[\u00ad\u200b\u2060]/g, '') : text;
  });
}
