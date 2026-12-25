// Changes the language of the game. Chinese and English are in the program. The words of every other language are a
// file of src/texts, and its letters are two fonts for its script. They are fetched when somebody chooses the
// language, and nothing changes before all of them are there.
import { signal } from '@preact/signals';
import { choose, chosenLang, knows, lang, learn, type Lang } from './i18n';
import { isSource, languageOf, LANGUAGES, type Language, type Script } from './languages';

const TEXTS = import.meta.glob<string>('./texts/*.json', { query: '?url', import: 'default', eager: true });
const FONTS = import.meta.glob<string>('./assets/fonts/*-*.woff2', { query: '?url', import: 'default', eager: true });

/** The languages that can be chosen. */
export const OFFERED: Lang[] = LANGUAGES.map((l) => l.id).filter((id) => isSource(id) || `./texts/${id}.json` in TEXTS);

/** A language and what it is written in, as `zh Hans`. A browser from Hong Kong says `zh-HK`, and does not mean the characters of the mainland. */
function written(tag: string): string | null {
  try {
    const { language, script } = new Intl.Locale(tag).maximize();
    return `${language} ${script}`;
  } catch {
    return null;
  }
}
/** What a visitor most likely wants, by the languages that the browser asks for: the first that we have, or that stands in for it. */
export function theirs(asked: readonly string[], offered = OFFERED): Lang | undefined {
  for (const want of asked.map(written)) {
    const l = want && (offered.find((id) => written(languageOf(id).tag) === want) ?? offered.find((id) => languageOf(id).also?.some((tag) => written(tag) === want)));
    if (l) return l;
  }
  return undefined;
}

/** The one that is being fetched, if any. */
export const coming = signal<Lang | null>(null);

/** Every file that was fetched, for `keep` in pwa.ts. */
export const fetched = new Set<string>();
async function get(url: string): Promise<Response> {
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`${answer.status} ${url}`);
  fetched.add(url);
  return answer;
}

const words = async (l: Lang) => learn(l, await (await get(TEXTS[`./texts/${l}.json`])).json());

/** ui.css asks for these two before all others. */
const FACES = { display: 'Own Display', sans: 'Own Sans' };
const faces = new Map<Script, FontFace[]>();
async function letters(script: Script) {
  const load = async (name: keyof typeof FACES) => {
    const bytes = await (await get(FONTS[`./assets/fonts/${script}-${name}.woff2`])).arrayBuffer();
    return new FontFace(FACES[name], bytes, name === 'sans' ? { weight: '400 700' } : {}).load();
  };
  faces.set(script, await Promise.all([load('display'), load('sans')]));
}

let last: Lang | null = null;
let inUse: FontFace[] = [];
/** Changes to a language as soon as all of it is there. Says no if it did not come, and then nothing changes. */
export async function speak(l: Lang): Promise<boolean> {
  const before = chosenLang();
  choose(l);
  last = l;
  const { script }: Language = languageOf(l);
  const missing = [!knows(l) && words(l), !!script && !faces.has(script) && letters(script)].filter((x) => x !== false);
  coming.value = missing.length ? l : null;
  if (missing.length) {
    const came = await Promise.all(missing).then(
      () => true,
      () => false,
    );
    // Whoever has chosen again in the meantime gets that one.
    if (last !== l) return true;
    coming.value = null;
    if (!came) {
      // The game goes on in the language that was chosen before, and so it should the next time.
      if (before === lang.value) choose(before);
      return false;
    }
  }
  const now = (script && faces.get(script)) || [];
  for (const f of inUse) document.fonts.delete(f);
  for (const f of now) document.fonts.add(f);
  inUse = now;
  lang.value = l;
  return true;
}
