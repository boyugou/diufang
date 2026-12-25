import type { Words } from '../src/i18n';
import { isSource, LANGUAGES as ALL, type Lang, type Language as Spoken } from '../src/languages';
import { gameOf, textsOf, type Texts } from './texts';

export type { Texts };

/** A language in which there are pages, with everything that the game knows about it. */
export interface Language extends Spoken {
  id: Lang;
  /** the folder of its pages */
  path: string;
  /** who is to find it, for search engines */
  readers: string;
  /** for programs that show a link as a card */
  locale: string;
  texts: Texts;
  /** the game's own texts, which the pages quote, unless they stand in the source */
  words?: Words;
}

const full = (tag: string) => new Intl.Locale(tag).maximize();
/** Everybody who reads it, wherever they live: `pt` and not only Brazil. A language with two scripts has readers of each, `zh-Hans` and `zh-Hant`. */
const readers = (tag: string) => {
  const { language, script } = full(tag);
  return ALL.filter((l) => full(l.tag).language === language).length > 1 ? `${language}-${script}` : language;
};
/** A language and a country. Those who read these cards know Arabic without one, and call it so. */
const locale = (tag: string) => (({ language, region }) => `${language}_${language === 'ar' ? 'AR' : region}`)(full(tag));

/**
 * The languages of the site, in the order of the game: every one whose texts are in texts/. The menu, the paths and what
 * search engines are told all follow from this list. Chinese stands at the root.
 */
export const LANGUAGES: Language[] = ALL.flatMap((l) => {
  const texts = textsOf(l.id);
  return texts ? [{ ...l, path: l.id === 'zh' ? '' : `${l.id}/`, readers: readers(l.tag), locale: locale(l.tag), texts, words: gameOf(l.id) }] : [];
});

/** Those that one can choose in the game. A new one may be there before it has pages here. */
export const SPOKEN: Spoken[] = ALL.filter((l) => isSource(l.id) || gameOf(l.id));

/** Names in the characters and letters of East Asia, where the game is from. */
const EAST = /[\u3040-\u9fff\uac00-\ud7af]/;
const { compare } = new Intl.Collator('en');
const first = (tag: string) => ALL.findIndex((l) => full(l.tag).language === full(tag).language);
/** For a list in which everybody finds their own: East Asia comes first, both kinds of Chinese together, and then all others by the alphabet. */
export const inOrder = <L extends Spoken>(all: readonly L[]): L[] =>
  [...all].sort((a, b) => {
    const [east, other] = [a, b].map((l) => EAST.test(l.name));
    return east && other ? first(a.tag) - first(b.tag) : east ? -1 : other ? 1 : compare(a.name, b.name);
  });

/** What a browser may ask for, such as `be Cyrl`, and what `of` says of the language that we have for it: what theirs() finds out in the game, src/speak.ts, for a page that has no such list. */
export const whoAsks = <T>(of: (l: Language) => T): Record<string, T> => {
  const asked = (tag: string) => (({ language, script }) => `${language} ${script}`)(full(tag));
  const all = (tags: (l: Language) => readonly string[]) => LANGUAGES.flatMap((l) => tags(l).map((tag) => [asked(tag), of(l)]));
  return Object.fromEntries([...all((l) => l.also ?? []), ...all((l) => [l.tag])]);
};
