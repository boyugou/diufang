// What the page says while there is no game yet, or where there can be none, in every language of the game: the sentences of
// src/content/phone.ts and their translations. The script in index.html shows the language that somebody has chosen, or the
// one that their browser speaks. Chinese and English are in the page. For any other language a page on the web asks for a
// small file, so that nobody waits for thirty of them; the game in one file has all of them inside.
import { existsSync, readFileSync } from 'node:fs';
import type { Plugin } from 'vite';
import { EARLY, preview } from '../src/content/phone';
import { lang, learn, tr, type Lang, type Text } from '../src/i18n';
import { isSource, languageOf, LANGUAGES, written } from '../src/languages';

const fileOf = (l: Lang) => new URL(`../src/texts/${l}.json`, import.meta.url);
/** The languages that the game can speak: src/speak.ts finds the same. */
export const spoken = (): Lang[] => LANGUAGES.map((l) => l.id).filter((id) => isSource(id) || existsSync(fileOf(id)));

/** Texts in one language. What nobody has translated yet is left out, and the English takes its place. */
export function inWords<K extends string>(l: Lang, texts: Record<K, Text>): Partial<Record<K, string>> {
  const before = lang.value;
  if (!isSource(l)) learn(l, JSON.parse(readFileSync(fileOf(l), 'utf8')));
  lang.value = l;
  const own = Object.entries<Text>(texts).map(([name, t]) => [name, tr(t)] as const);
  lang.value = before;
  return Object.fromEntries(own.filter(([name, text]) => l === 'en' || text !== texts[name as K].en)) as Partial<Record<K, string>>;
}

/** The name of the game and what is on the button. Both stand in the game as well, where they are translated. */
export const KNOWN = { name: { zh: '丢方', en: 'Diufang' }, again: { zh: '再试', en: 'Try again' } };

/** What the script in the page needs of a language. `file`: the page is a file, which may be opened with a browser that the system chooses. */
function sentences(l: Lang, file: boolean): Record<string, string | undefined> {
  const { edge, ...all } = EARLY;
  const texts: Record<string, Text> = file ? { ...KNOWN, ...all, edge } : { ...KNOWN, ...all };
  return { tag: languageOf(l).tag, ...(languageOf(l).rtl && { dir: 'rtl' }), ...inWords(l, texts) };
}
/** Which language a browser means by what it is asked for in, as `zh Hant`. */
const tongues = () => Object.fromEntries(spoken().flatMap((l) => [languageOf(l).tag, ...(languageOf(l).also ?? [])].map((tag) => [written(tag), l])));
/** The files that a page on the web asks for, by their names. */
const NAME = 'early.*.json';
export const early = (): Record<string, string> => Object.fromEntries(spoken().flatMap((l) => (isSource(l) ? [] : [[NAME.replace('*', l), JSON.stringify(sentences(l, false))]])));

const html = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** Countries where a language is spoken besides the first that comes to mind. Some browsers only know a language by them. */
const ALSO_IN: Partial<Record<Lang, string>> = { en: 'GB AU CA IN IE NZ SG ZA', ru: 'KZ KG BY UA', es: 'MX AR CO CL PE US 419', pt: 'PT', fr: 'CA BE CH', de: 'AT CH', it: 'CH', ms: 'SG BN', nl: 'BE', sv: 'FI', ro: 'MD', ar: 'SA AE IQ DZ MA JO', hant: 'HK MO' };
function tagsOf(l: Lang): string {
  const { tag, also = [] } = languageOf(l);
  const { language, region } = new Intl.Locale(tag).maximize();
  const all = [tag, l === 'hant' ? tag : language, ...[region, ...(ALSO_IN[l]?.split(' ') ?? [])].map((r) => `${language}-${r}`), ...also];
  return [...new Set(all)].join();
}
/** One of several things, by the language of the browser, without any script: only the <switch> of a picture can do that in a page. The last is for all others. */
function choice(offered: Lang[], say: (l: Lang) => string | null, others: string): string {
  const part = (what: string, tags = '') => `<foreignObject${tags && ` systemLanguage="${tags}"`} width="100%" height="100%">${what}</foreignObject>`;
  // Safari looks only at the first two letters, so the characters of the mainland come before those of Taiwan.
  const own = offered.flatMap((l) => ((what) => (what === null ? [] : [part(what, tagsOf(l))]))(say(l)));
  return `<svg width="100%"><switch>${own.join('')}${part(others)}</switch></svg>`;
}
const words = (l: Lang) => `lang="${languageOf(l).tag}"${languageOf(l).rtl ? ' dir="rtl"' : ''}`;

const STILL = `<style>
      html:not([data-runs]) #cover { overflow: auto; }
      html:not([data-runs]) #cover img { top: 27%; }
      html:not([data-runs]) #cover > div, html[data-runs] #still { display: none; }
      #still { position: absolute; top: calc(27% + min(26vw, 142px)); left: 0; width: 100%; font: 17px/1.55 Georgia, "Times New Roman", serif; }
      #still svg { display: block; height: 390px; }
      #still svg, #still foreignObject { overflow: visible; }
      @media (max-height: 600px) { html:not([data-runs]) #cover img { top: 16%; width: 210px; } #still { top: calc(16% + 62px); } }
      @media (max-height: 430px) { html:not([data-runs]) #cover img { display: none; } #still { top: 14px; } }
      #still foreignObject > div { box-sizing: border-box; width: min(88vw, 480px); margin: 0 auto; padding: 16px 22px 18px; color: #f5f1e9; background: #211a14; border: 5px solid #ece3d2; }
      #still b { display: block; margin-bottom: 8px; font-size: 21px; font-weight: 400; }
      #still span { display: block; margin-top: 5px; }
      #still a { color: #ff8db4; }
      #still div + div { margin-top: 14px; padding-top: 12px; opacity: 0.75; border-top: 1px solid #6b5f52; font-size: 14px; }
      #still div + div b { margin-bottom: 4px; font-size: 16px; }
    </style>`;
/**
 * What there is to read if the game came as a file and only its picture is shown. Tapping it on a phone often does that.
 * An iPhone does not even show what stands in <noscript> then, but it opens links, in Safari.
 */
function still(offered: Lang[], site: string): string {
  const link = `<a href="${html(site)}">${html(site.replace(/^https:\/\/|\/$/g, ''))}</a>`;
  const lines = (l: Lang) => {
    const { all } = inWords(l, { all: preview('\u0001') });
    if (!all) return null;
    const [head, ...rest] = all.split('\n').map((s) => html(s).replace('\u0001', link));
    return `<div ${words(l)}><b>${head}</b>${rest.map((s) => `<span>${s}</span>`).join('')}</div>`;
  };
  return `${STILL}\n      <section id="still">${choice(offered, (l) => ((s) => s && `<div>${s}</div>`)(lines(l)), `<div>${lines('zh')}${lines('en')}</div>`)}</section>`;
}

const HERE = /[ \t]*<!-- (still|early): [^>]*-->\n/g;
/**
 * @param site address of the published game
 * @param file whether the whole game becomes one file
 */
export const earlyWords = (site: string, file: boolean): Plugin => ({
  name: 'early',
  transformIndexHtml: {
    order: 'pre',
    handler(page, { server, path = '/index.html' }) {
      // In `dev/` and for the photographs there are pages that say nothing.
      if (path !== '/index.html') return page;
      const offered = spoken();
      // Where the page is not built, nobody makes the files.
      const inside = Object.fromEntries(offered.filter((l) => file || server || isSource(l)).map((l) => [l, sentences(l, file)]));
      const told = [inside, tongues(), ...(file || server ? [] : [`./${NAME}`])].map((x) => JSON.stringify(x).replace(/</g, '\\u003c'));
      const parts: Record<string, string> = {
        still: file ? `      ${still(offered, site)}\n` : '',
        early: `    <script>early(${told.join(', ')})</script>\n`,
      };
      const found = new Set<string>();
      const done = page.replace(HERE, (_, name: string) => (found.add(name), parts[name]));
      if (found.size < 2) throw new Error('index.html has lost the places for what it says before the game is there');
      // The preview of a file says more than that its scripts do not run.
      return file ? done.replace(/\s*<noscript>[^]*?<\/noscript>/, '') : done;
    },
  },
});
