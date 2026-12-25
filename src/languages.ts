/** What a language is written in, if the letters of Chinese and English do not do: two fonts go by this name, see scripts/fonts.py. */
export type Script = 'latin' | 'vietnamese' | 'cyrillic' | 'greek' | 'arabic' | 'devanagari' | 'thai' | 'japanese' | 'korean' | 'traditional';

/** A language of the game. */
export interface Language {
  /** as it is kept in the browser and sent to a friend */
  id: string;
  /** its own name for itself */
  name: string;
  /** for the page, by which a browser also knows which country's shapes a character takes */
  tag: string;
  /** for dates, lists and plurals, where the tag does not say enough: figures are 0 to 9 everywhere */
  locale?: string;
  /** Its words stand without spaces between them, as Chinese does. */
  dense?: boolean;
  /** It is written from right to left. */
  rtl?: true;
  script?: Script;
  /** What the game is called there, if it has a name of its own and is not Diufang. */
  game?: string;
  /** Languages that are not here: whoever has a browser in one of them is offered this one, because they learned to read in it or understand it. */
  also?: readonly string[];
  /** Somebody who grew up with it has read every text. Until then the settings say that nobody has. */
  read?: true;
}

/**
 * Every language there is, in the order in which they are offered: Chinese and English, which are in the source, then the
 * others, so that everybody finds their own: those of East Asia, where the game is from, and after them all by the alphabet.
 * Their texts are in src/texts, and one whose file is not there yet is not offered.
 */
export const LANGUAGES = [
  { id: 'zh', name: '中文', tag: 'zh-CN', dense: true },
  { id: 'en', name: 'English', tag: 'en', locale: 'en-GB' },
  { id: 'hant', name: '繁體中文', tag: 'zh-Hant', dense: true, script: 'traditional', also: ['yue'] },
  { id: 'ja', name: '日本語', tag: 'ja', dense: true, script: 'japanese' },
  { id: 'ko', name: '한국어', tag: 'ko', script: 'korean' },
  { id: 'id', name: 'Bahasa Indonesia', tag: 'id', script: 'latin', also: ['jv', 'su'] },
  { id: 'ms', name: 'Bahasa Melayu', tag: 'ms', script: 'latin' },
  { id: 'cs', name: 'Čeština', tag: 'cs', script: 'latin', also: ['sk'] },
  { id: 'de', name: 'Deutsch', tag: 'de', script: 'latin', also: ['gsw', 'lb', 'rm'] },
  { id: 'es', name: 'Español', tag: 'es', script: 'latin', also: ['ca', 'gl', 'eu', 'ast', 'qu', 'gn'] },
  { id: 'fr', name: 'Français', tag: 'fr', script: 'latin', also: ['br', 'oc', 'co'] },
  { id: 'it', name: 'Italiano', tag: 'it', script: 'latin', also: ['fur', 'sc'] },
  { id: 'hu', name: 'Magyar', tag: 'hu', script: 'latin' },
  { id: 'nl', name: 'Nederlands', tag: 'nl', script: 'latin', also: ['af', 'fy'] },
  { id: 'uz', name: 'Oʻzbekcha', tag: 'uz', script: 'latin', also: ['uz-Cyrl'] },
  { id: 'pl', name: 'Polski', tag: 'pl', script: 'latin' },
  { id: 'pt', name: 'Português', tag: 'pt-BR', script: 'latin' },
  { id: 'ro', name: 'Română', tag: 'ro', script: 'latin' },
  { id: 'sv', name: 'Svenska', tag: 'sv', script: 'latin' },
  { id: 'vi', name: 'Tiếng Việt', tag: 'vi', script: 'vietnamese' },
  { id: 'tr', name: 'Türkçe', tag: 'tr', script: 'latin', also: ['az'] },
  { id: 'el', name: 'Ελληνικά', tag: 'el', script: 'greek' },
  { id: 'ky', name: 'Кыргызча', tag: 'ky', script: 'cyrillic', game: 'Дю фон' },
  { id: 'kk', name: 'Қазақша', tag: 'kk', script: 'cyrillic', game: 'Дю фон' },
  { id: 'mn', name: 'Монгол', tag: 'mn', script: 'cyrillic' },
  { id: 'ru', name: 'Русский', tag: 'ru', script: 'cyrillic', game: 'Дю фон', also: ['be', 'tt', 'ba', 'cv', 'sah', 'os', 'ce', 'tg', 'tk'] },
  { id: 'uk', name: 'Українська', tag: 'uk', script: 'cyrillic' },
  { id: 'ar', name: 'العربية', tag: 'ar', locale: 'ar-u-nu-latn', script: 'arabic', rtl: true },
  { id: 'hi', name: 'हिन्दी', tag: 'hi', locale: 'hi-u-nu-latn', script: 'devanagari', also: ['mr', 'ne'] },
  { id: 'th', name: 'ไทย', tag: 'th', locale: 'th-u-nu-latn', script: 'thai' },
] as const satisfies readonly Language[];

export type Lang = (typeof LANGUAGES)[number]['id'];

export const languageOf = (id: Lang): Language => LANGUAGES.find((l) => l.id === id)!;
export const isLang = (x: unknown): x is Lang => LANGUAGES.some((l) => l.id === x);
/** Whether the texts of a language stand in the source. */
export const isSource = (id: Lang | null): id is 'zh' | 'en' => id === 'zh' || id === 'en';

/** A language and what it is written in, as `zh Hans`. A browser from Hong Kong says `zh-HK`, and does not mean the characters of the mainland. */
export function written(tag: string): string | null {
  try {
    const { language, script } = new Intl.Locale(tag).maximize();
    return `${language} ${script}`;
  } catch {
    return null;
  }
}
/** Which of ours somebody most likely wants whose browser asks for these: the first that we have, or that stands in for it. */
export function meant(asked: readonly string[], offered: readonly Lang[]): Lang | undefined {
  for (const want of asked.map(written)) {
    const l = want && (offered.find((id) => written(languageOf(id).tag) === want) ?? offered.find((id) => languageOf(id).also?.some((tag) => written(tag) === want)));
    if (l) return l;
  }
  return undefined;
}
