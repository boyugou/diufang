import { languageOf } from '../src/languages';
import en from './texts/en';
import zh from './texts/zh';

/** What a language has to say: the same keys as the Chinese, in which everything is written first. */
export type Texts = typeof zh;

export interface Language {
  /** as the game calls it, in `Text` and in the store of the browser */
  code: 'zh' | 'en';
  /** the folder of its pages */
  path: string;
  /** for the pages and for search engines */
  tag: string;
  /** for programs that show a link as a card */
  locale: string;
  /** its own name for itself */
  name: string;
  texts: Texts;
}

/** What the game knows about a language, too. */
const from = (code: Language['code']) => ({ code, tag: languageOf(code).tag, name: languageOf(code).name });

/**
 * The languages of the site, in the order in which they are offered. The menu, the paths and what search engines are
 * told all follow from this list, so another language is another file in texts/ and another line here. The first one
 * stands at the root, and is what search engines show to everybody else.
 */
export const LANGUAGES: Language[] = [
  { ...from('zh'), path: '', locale: 'zh_CN', texts: zh },
  { ...from('en'), path: 'en/', locale: 'en_US', texts: en },
];
