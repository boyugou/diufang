import type { Words } from '../src/i18n';
import { languageOf, type Script } from '../src/languages';
import game from '../src/texts/ru.json';
import en from './texts/en';
import ru from './texts/ru';
import zh from './texts/zh';

/** What a language has to say: the same keys as the Chinese, in which everything is written first. */
export type Texts = typeof zh;

export interface Language {
  /** as the game calls it, in `Text` and in the store of the browser */
  code: 'zh' | 'en' | 'ru';
  /** the folder of its pages */
  path: string;
  /** for the pages and for search engines */
  tag: string;
  /** for programs that show a link as a card */
  locale: string;
  /** its own name for itself */
  name: string;
  /** Its words stand without spaces between them, as Chinese ones do: then the pages are laid out in columns. */
  dense?: boolean;
  /** what it is written in, if it has fonts of its own */
  script?: Script;
  texts: Texts;
  /** the game's own texts, which the pages quote, unless they stand in the source */
  words?: Words;
}

/** What the game knows about a language, too. */
const from = (code: Language['code']) => (({ tag, name, dense, script }) => ({ code, tag, name, dense, script }))(languageOf(code));

/**
 * The languages of the site, in the order in which they are offered. The menu, the paths and what search engines are
 * told all follow from this list, so another language is another file in texts/ and another line here. The first one
 * stands at the root, and is what search engines show to everybody else.
 */
export const LANGUAGES: Language[] = [
  { ...from('zh'), path: '', locale: 'zh_CN', texts: zh },
  { ...from('en'), path: 'en/', locale: 'en_US', texts: en },
  { ...from('ru'), path: 'ru/', locale: 'ru_RU', texts: ru, words: game },
];
