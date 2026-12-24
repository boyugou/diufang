import { signal } from '@preact/signals';

export type Lang = 'zh' | 'en';

/** What the visitor has chosen, if anything. */
export const chosenLang = (): Lang | null => {
  try {
    const l = localStorage.getItem('diufang.lang');
    return l === 'zh' || l === 'en' ? l : null;
  } catch {
    return null;
  }
};
/** Chinese until the visitor chooses otherwise, whatever the browser speaks. */
export const lang = signal<Lang>(chosenLang() ?? 'zh');

export function setLang(l: Lang) {
  lang.value = l;
  try {
    localStorage.setItem('diufang.lang', l);
  } catch {
    // private browsing: the choice lasts until the page closes
  }
}

/**
 * Every visible string goes through here, with both languages side by side, so a
 * missing translation is a type error. Reads a signal: call it while rendering, never
 * at module level. For text kept in data, store a `Text` and call `tr`.
 */
export const L = (zh: string, en: string) => (lang.value === 'zh' ? zh : en);

export interface Text {
  zh: string;
  en: string;
}
export const tr = (t: Text) => t[lang.value];
