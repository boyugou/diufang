/** A language of the game. */
export interface Language {
  /** as it is kept in the browser and sent to a friend */
  id: string;
  /** its own name for itself */
  name: string;
  /** for the page, by which a browser also knows which country's shapes a character takes */
  tag: string;
  /** for dates, lists and plurals, where the tag does not say enough */
  locale?: string;
  /** Its words stand without spaces between them, as Chinese does. */
  dense?: boolean;
}

/** Every language there is, in the order in which they are offered. Chinese and English are in the source, all others in src/texts. */
export const LANGUAGES = [
  { id: 'zh', name: '中文', tag: 'zh-CN', dense: true },
  { id: 'en', name: 'English', tag: 'en', locale: 'en-GB' },
] as const satisfies readonly Language[];

export type Lang = (typeof LANGUAGES)[number]['id'];

export const languageOf = (id: Lang): Language => LANGUAGES.find((l) => l.id === id)!;
export const isLang = (x: unknown): x is Lang => LANGUAGES.some((l) => l.id === x);
