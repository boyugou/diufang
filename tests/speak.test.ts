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
const { isSource, languageOf } = await import('../src/languages');
const { coming, OFFERED, speak, theirs } = await import('../src/speak');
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

  it('is another one that people there read, as long as theirs is not here', () => {
    for (const [tag, l] of [['be-BY', 'ru'], ['ru-KG', 'ru'], ['ca-ES', 'es'], ['gl', 'es']]) expect(theirs([tag, 'en-US'], more), tag).toBe(l);
    // Some browsers name Russian here without having been told to.
    expect(theirs(['uk-UA', 'uk', 'ru', 'en-US'], ['ru', 'uk'])).toBe('uk');
    expect(theirs(['be-BY', 'be', 'en'], few)).toBe('en');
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
