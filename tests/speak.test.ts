import { beforeEach, describe, expect, it, vi } from 'vitest';

// Changing the language, in a browser that has no more than this.
const shelf = new Map<string, string>();
vi.stubGlobal('localStorage', { getItem: (k: string) => shelf.get(k) ?? null, setItem: (k: string, v: string) => void shelf.set(k, v) });
const shown = new Set<{ family: string }>();
vi.stubGlobal('document', { fonts: shown });
vi.stubGlobal(
  'FontFace',
  class {
    constructor(
      readonly family: string,
      readonly bytes: ArrayBuffer,
    ) {}
    load = async () => this;
  },
);
/** What the server answers. A file that is not in here does not come. */
let server: (url: string) => Promise<unknown>;
vi.stubGlobal('fetch', async (url: string) => {
  const what = await server(url);
  return { ok: true, json: async () => what, arrayBuffer: async () => new ArrayBuffer(8) };
});

const { chosenLang, keyOf, L, lang } = await import('../src/i18n');
const { isSource, languageOf, LANGUAGES } = await import('../src/languages');
const { coming, inOrder, OFFERED, speak, theirs } = await import('../src/speak');
const { inOrder: onTheWebsite } = await import('../site/languages');
type Lang = (typeof OFFERED)[number];
const others = OFFERED.filter((l) => !isSource(l));
const hello = () => L('你好', 'Hello');
const words = (l: Lang, text: string) => ({ somewhere: { [keyOf('你好', 'Hello')]: { [l]: text } } });
const down = () => Promise.reject(new TypeError('Failed to fetch'));

beforeEach(async () => {
  shelf.clear();
  await speak('zh');
  shelf.clear();
});

describe('the language that a visitor most likely wants', () => {
  const [few, more]: Lang[][] = [['zh', 'en'], ['zh', 'en', 'ru', 'es', 'ja']];

  it('is the first that the browser asks for and that we have', () => {
    expect(theirs(['es-MX', 'es', 'en-US', 'en'], more)).toBe('es');
    expect(theirs(['es-MX', 'es', 'en-US', 'en'], few)).toBe('en');
    expect(theirs(['fr', 'ja', 'en'], more)).toBe('ja');
    expect(theirs(['zh'], more)).toBe('zh');
    // Hong Kong does not mean the characters of the mainland.
    expect(theirs(['zh-HK', 'en-GB'], more)).toBe('en');
    expect([theirs([], more), theirs(['fr', 'x', '?'], more)]).toEqual([undefined, undefined]);
  });

  const all: Lang[] = LANGUAGES.map((l) => l.id);
  /** What is offered to browsers that ask for these, and then for English. */
  const offers = (tags: string) => Object.fromEntries(tags.split(' ').map((tag) => [tag, theirs([tag, 'en-US'], all)]));

  it('is the one they speak, from whatever country they are', () => {
    for (const { id, tag } of LANGUAGES) expect(theirs([tag, 'en-US'], all), tag).toBe(id);
    expect(offers('uk-UA kk-KZ kk-Cyrl-KZ ky-KG mn-MN uz-UZ uz-Latn-UZ')).toEqual({ 'uk-UA': 'uk', 'kk-KZ': 'kk', 'kk-Cyrl-KZ': 'kk', 'ky-KG': 'ky', 'mn-MN': 'mn', 'uz-UZ': 'uz', 'uz-Latn-UZ': 'uz' });
    expect(offers('zh-CN zh-SG zh-Hans-HK zh-HK zh-MO zh-TW zh-Hant-HK')).toEqual({ 'zh-CN': 'zh', 'zh-SG': 'zh', 'zh-Hans-HK': 'zh', 'zh-HK': 'hant', 'zh-MO': 'hant', 'zh-TW': 'hant', 'zh-Hant-HK': 'hant' });
    expect(offers('pt-PT pt-BR es-419 ar-EG ar-MA ms-SG ro-MD sv-FI nl-BE de-CH el-CY ko-KP')).toEqual({ 'pt-PT': 'pt', 'pt-BR': 'pt', 'es-419': 'es', 'ar-EG': 'ar', 'ar-MA': 'ar', 'ms-SG': 'ms', 'ro-MD': 'ro', 'sv-FI': 'sv', 'nl-BE': 'nl', 'de-CH': 'de', 'el-CY': 'el', 'ko-KP': 'ko' });
    // What older phones call Indonesian and Moldovan.
    expect(offers('in-ID mo')).toEqual({ 'in-ID': 'id', mo: 'ro' });
    // Some browsers name Russian here without having been told to.
    expect(theirs(['uk-UA', 'uk', 'ru', 'en-US'], all)).toBe('uk');
  });

  it('is another one that people there read, if theirs is not here', () => {
    expect(offers('be-BY tt-RU tg-TJ sk-SK az-AZ gl-ES jv-ID yue-HK uz-Cyrl-UZ mr-IN ne-NP af-ZA gsw-CH')).toEqual({ 'be-BY': 'ru', 'tt-RU': 'ru', 'tg-TJ': 'ru', 'sk-SK': 'cs', 'az-AZ': 'tr', 'gl-ES': 'es', 'jv-ID': 'id', 'yue-HK': 'hant', 'uz-Cyrl-UZ': 'uz', 'mr-IN': 'hi', 'ne-NP': 'hi', 'af-ZA': 'nl', 'gsw-CH': 'de' });
    // English is no worse for them than any of ours.
    for (const [tag, l] of Object.entries(offers('da-DK nb-NO fi-FI bg-BG sr-RS hr-HR fa-IR he-IL bn-BD ka-GE fil-PH'))) expect(l, tag).toBe('en');
    // The same language in letters that they do not read.
    for (const [tag, l] of Object.entries(offers('kk-CN mn-CN kk-Arab-CN hi-Latn uz-AF'))) expect(l, tag).toBe('en');
    // Nobody has to be here twice.
    const stood = LANGUAGES.flatMap((l) => ('also' in l ? l.also : []) as readonly string[]);
    expect(new Set(stood).size).toBe(stood.length);
    expect(stood.filter((tag) => all.some((id) => languageOf(id).tag === tag))).toEqual([]);
  });

  it('is English for a while, where the file of a language is not there', () => {
    expect(theirs(['kk-KZ', 'kk', 'en'], few)).toBe('en');
    expect(theirs(['uk-UA', 'uk', 'en-US'], more)).toBe('en');
  });
});

describe('a list of all languages', () => {
  const list = (...asked: string[]) => (({ first, others }) => [first, [...first, ...others]] as const)(inOrder(asked));

  it('stands in the same order as on the website, after Chinese and English', () => {
    expect(OFFERED.slice(0, 2)).toEqual(['zh', 'en']);
    expect(others).toEqual(onTheWebsite(LANGUAGES).flatMap((l) => (isSource(l.id) ? [] : [l.id])));
    expect(list()).toEqual([[], OFFERED]);
  });

  it('begins with those that the browser asks for, and has each of them once', () => {
    for (const [asked, first] of [[['de-AT', 'de', 'en-US', 'en'], ['de', 'en']], [['zh-HK', 'zh', 'en'], ['hant', 'zh', 'en']], [['sk-SK', 'cs', 'da', '?'], ['cs']]] as const) {
      const [top, all] = list(...asked);
      expect([top, all.slice(0, first.length)]).toEqual([first, first]);
      expect(all.slice(first.length)).toEqual(OFFERED.filter((l) => !(first as readonly Lang[]).includes(l)));
    }
  });
});

describe.skipIf(others.length < 2)('a language that has to be fetched', () => {
  const [a, b] = others;

  it('changes nothing if it does not arrive', async () => {
    server = down;
    expect(await speak('en')).toBe(true);
    expect(await speak(a)).toBe(false);
    expect([lang.value, coming.value, chosenLang(), shown.size]).toEqual(['en', null, 'en', 0]);
  });

  it('is asked for again the next time, if nothing was chosen before', async () => {
    server = down;
    expect(await speak(a)).toBe(false);
    expect([lang.value, chosenLang()]).toEqual(['zh', a]);
  });

  it('comes with its words and letters, all at once', async () => {
    let come = () => {};
    const slow = new Promise<void>((ok) => (come = ok));
    server = async (url) => (/\.json/.test(url) ? words(a, 'A') : slow);
    const asked = speak(a);
    await new Promise((ok) => setTimeout(ok, 5));
    expect([lang.value, coming.value, hello(), shown.size]).toEqual(['zh', a, '你好', 0]);
    come();
    expect(await asked).toBe(true);
    expect([lang.value, coming.value, hello(), chosenLang()]).toEqual([a, null, 'A', a]);
    expect([...shown].map((f) => f.family).sort()).toEqual(languageOf(a).script ? ['Own Display', 'Own Sans'] : []);
    // From here on it is there without a server, and takes its letters away with it.
    server = down;
    expect(await speak('zh')).toBe(true);
    expect([hello(), shown.size]).toEqual(['你好', 0]);
    expect(await speak(a)).toBe(true);
    expect(hello()).toBe('A');
  });

  it('gives way to one that was chosen after it', async () => {
    let come = () => {};
    const slow = new Promise<void>((ok) => (come = ok));
    server = async (url) => (await slow, /\.json/.test(url) ? words(b, 'B') : undefined);
    const first = speak(b);
    expect(coming.value).toBe(b);
    expect(await speak('en')).toBe(true);
    come();
    await first;
    expect([lang.value, chosenLang(), hello()]).toEqual(['en', 'en', 'Hello']);
  });
});
