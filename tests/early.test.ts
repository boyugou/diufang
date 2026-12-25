import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { early, earlyWords, KNOWN, spoken } from '../scripts/early';
import { manifests, SAID } from '../scripts/manifests';
import { collect } from '../scripts/pairs';
import { SYSTEM } from '../src/content/phone';
import { keyOf } from '../src/i18n';
import { LANGUAGES, languageOf, meant } from '../src/languages';
import { OFFERED } from '../src/speak';

// What index.html says before there is a game, by running the script in it on a page that has no more than this.
class Node {
  id = '';
  lang = '';
  dir = '';
  alt = '丢方';
  rel = '';
  href = './manifest.webmanifest';
  children: (Node | string)[] = [];
  constructor(readonly tag: string) {}
  setAttribute() {}
  getAttribute = (name: string) => (name === 'data-own' ? './manifest.*.webmanifest' : null);
  appendChild(x: Node | string) {
    this.children.push(x);
  }
  get text(): string {
    return this.children.map((c) => (typeof c === 'string' ? c : c.text)).join('');
  }
  get all(): Node[] {
    return this.children.flatMap((c) => (typeof c === 'string' ? [] : [c, ...c.all]));
  }
}

const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const script = /<script>([^]*?)<\/script>/.exec(page)![1];
/** The page as it is built. */
const made = (file: boolean, from = page, path = '/index.html') => (earlyWords('https://diufang.example/play/', file).transformIndexHtml as unknown as { handler: (page: string, about: object) => string }).handler(from, { path });
type Told = [words: Record<string, Record<string, string>>, tongues: Record<string, string>, file?: string];
/** What it tells that script. */
const told = (file: boolean): Told => JSON.parse(`[${/<script>early\((.*)\)<\/script>/.exec(made(file))![1]}]`);
const onWeb = told(false);
const inFile = told(true);
const files = early();

interface Where {
  languages?: string[];
  chosen?: string;
  agent?: string;
  file?: boolean;
  /** what the browser does not have */
  without?: string;
}
/** The page of somebody. `there`: what its server has. */
function open({ languages = [], chosen, agent = '', file = false, without }: Where, there: Record<string, string> = files, tell: Told = file ? inFile : onWeb) {
  const html = new Node('html');
  const body = new Node('body');
  const img = new Node('img');
  const lines = [new Node('p'), new Node('p')];
  const manifest = new Node('link');
  const document = {
    documentElement: html,
    body,
    title: '丢方',
    createElement: (tag: string) => new Node(tag),
    createTextNode: (s: string) => s,
    getElementById: (id: string) => (id === 'cover' ? { querySelector: () => img, querySelectorAll: () => lines } : id === 'manifest' ? manifest : body.all.find((n) => n.id === id)),
  };
  const window: Record<string, unknown> = { WebAssembly, WebGL2RenderingContext: Node, FontFace: Node, addEventListener: () => {} };
  if (without) delete window[without];
  const shelf = { getItem: (key: string) => (key === 'diufang.lang' ? (chosen ?? null) : null) };
  const asked: string[] = [];
  class Request {
    responseText = '';
    onloadend = () => {};
    open = (_: string, url: string) => void asked.push(url);
    send = () => {};
    constructor() {
      answer = () => {
        this.responseText = there[asked[0].slice(2)] ?? '<title>404</title>';
        this.onloadend();
      };
    }
  }
  let answer = () => {};
  new Function('window', 'document', 'navigator', 'location', 'localStorage', 'XMLHttpRequest', script)(window, document, { languages, language: languages[0], userAgent: agent, maxTouchPoints: 0 }, { protocol: file ? 'file:' : 'https:' }, shelf, Request);
  const trouble = window.trouble as (kind: string) => void;
  return {
    /** the end of the page is there */
    end: () => (window.early as (...of: unknown[]) => void)(...(structuredClone(tell) as unknown[])),
    /** and what it has asked for */
    answer: () => answer(),
    asked,
    trouble: (kind: string) => (trouble(kind), body.children as Node[]),
    said: () => (body.children as Node[]).flatMap((box) => box.children as Node[]),
    lines,
    img,
    manifest,
    document,
    html,
  };
}
const opened = (...where: Parameters<typeof open>) => {
  const p = open(...where);
  p.end();
  p.answer();
  return p;
};

describe('what the page says before there is a game', () => {
  it('is in the language of the browser, just as the game would find it', () => {
    const tags = [...LANGUAGES.flatMap((l) => [l.tag, ...('also' in l ? l.also : [])]), ...'uk-UA kk-KZ ky-KG mn-MN uz-Latn-UZ uz-AF kk-CN mn-CN zh-HK zh-TW zh-MO zh-SG zh-Hans-HK yue-HK pt-PT pt-BR ar-EG es-419 in-ID mo ro-MD da-DK he-IL hi-Latn sr-RS en-GB x ?'.split(' ')];
    // Every sentence is the name of its language.
    const all = Object.fromEntries(spoken().map((l) => [l, { tag: l, name: l, wait: l, slow: l }]));
    const there = Object.fromEntries(spoken().map((l) => [`early.${l}.json`, JSON.stringify(all[l])]));
    for (const tag of tags)
      for (const languages of [[tag], [tag, 'en-US'], ['da-DK', tag]]) {
        const p = opened({ languages }, there, [{ zh: all.zh, en: all.en }, onWeb[1], onWeb[2]]);
        const l = meant(languages, spoken());
        expect(p.lines[0].text, languages.join()).toBe(l ?? 'zhen');
        expect(p.asked, 'only what the page does not have').toEqual(l && l !== 'zh' && l !== 'en' ? [`./early.${l}.json`] : []);
      }
    expect(spoken()).toEqual(OFFERED);
  });

  it('is in the language that somebody has chosen, whatever the browser says', () => {
    const p = opened({ languages: ['en-US'], chosen: 'zh' });
    expect(p.lines.map((x) => x.text)).toEqual(['还在摆，稍等。', '这台机器画得慢，得多等一阵。']);
    const q = opened({ languages: ['zh-CN'], chosen: 'en' });
    expect(q.lines[0].children[0]).toMatchObject({ lang: 'en', dir: 'ltr' });
    expect([q.lines[0].text, q.document.title, q.html.lang, q.img.alt]).toEqual(['Setting up, one moment.', 'Diufang', 'en', 'Diufang']);
    const ar = opened({ languages: ['zh-CN'], chosen: 'ar' });
    expect([ar.asked, ar.html.lang, ar.document.title]).toEqual([['./early.ar.json'], 'ar', 'Diufang']);
    // A first visit begins in Chinese, so the title stays.
    const r = opened({ languages: ['tr-TR'] });
    expect([r.document.title, r.html.lang, r.img.alt]).toEqual(['丢方', '', 'Diufang']);
    expect(opened({ languages: ['tr-TR'], chosen: 'klingon' }).asked).toEqual(r.asked);
  });

  it('is Chinese and English for everybody else, and where the sentences of a language do not come', () => {
    for (const p of [opened({ languages: ['da-DK'] }), opened({ languages: ['tr-TR'], chosen: 'tr' }, {})]) {
      expect(p.lines[0].children).toMatchObject([{ lang: 'zh-CN' }, { lang: 'en' }]);
      expect(p.document.title).toBe('丢方');
      const [box] = p.trouble('load');
      expect(box.all.filter((n) => n.lang).map((n) => n.text)).toEqual(['东西没取全，多半是网断了。', 'Not everything arrived. The connection may be down.', '再试', 'Try again']);
    }
  });

  it('says what is wrong, and what helps there', () => {
    const says = (where: Where, kind: string) => opened({ chosen: 'en', ...where }).trouble(kind)[0].text;
    const weChat = 'Mozilla/5.0 (iPhone; CPU iPhone OS 14_2 like Mac OS X) MicroMessenger/8.0.50';
    const windows = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)';
    expect(says({}, 'gl')).toMatch(/graphics card.*Try again$/);
    expect(says({}, 'old')).toMatch(/A recent Chrome.* will do\.$/);
    expect(says({ agent: windows }, 'old')).toMatch('A recent Chrome');
    expect(says({ agent: windows, file: true }, 'old')).toMatch('The Edge that comes with Windows');
    for (const kind of ['old', 'gl']) expect(says({ agent: weChat }, kind)).toMatch(/WeChat.*···/);
    expect(says({ agent: weChat }, 'load')).toMatch('Not everything arrived');
    // What is missing makes all the rest fail, too.
    for (const without of ['WebAssembly', 'WebGL2RenderingContext', 'FontFace']) expect(says({ without }, 'load')).toMatch('too old');
  });

  it('waits for its words, and is said once', () => {
    const p = open({ chosen: 'tr' }, { 'early.tr.json': JSON.stringify({ tag: 'tr', load: 'yok', again: 'yine' }) });
    p.trouble('load');
    p.end();
    expect(p.said()).toEqual([]);
    p.answer();
    p.trouble('gl');
    expect(p.said().map((n) => n.text)).toEqual(['yok', 'yine']);
    expect(p.trouble('gl')).toHaveLength(1);
    const old = opened({ chosen: 'en', without: 'WebAssembly' });
    expect(old.said()[0].text).toMatch('too old');
  });
});

describe('the page itself', () => {
  it('has Chinese and English, and a small file for every other language', () => {
    expect(Object.keys(onWeb[0])).toEqual(['zh', 'en']);
    expect(Object.keys(files)).toEqual(spoken().slice(2).map((l) => onWeb[2]!.slice(2).replace('*', l)));
    for (const l of spoken().slice(2)) expect(JSON.parse(files[`early.${l}.json`])).toMatchObject({ tag: languageOf(l).tag });
    expect(made(false)).toMatch(/<noscript>.*JavaScript.*<\/noscript>/);
    expect(() => made(false, page.replace('<!-- early', '<!-- late'))).toThrow('lost');
    expect(made(false, 'a page of its own', '/dev/ground.html')).toBe('a page of its own');
  });

  it('has all of them inside as a file, and says what to do where it is only looked at', () => {
    expect(Object.keys(inFile[0])).toEqual(spoken());
    expect(inFile[2]).toBeUndefined();
    const html = made(true);
    expect(html).not.toMatch('<noscript>');
    const choices = /<section id="still">.*<\/section>/.exec(html)![0].match(/<foreignObject.*?<\/foreignObject>/g)!;
    expect(choices[0]).toMatch('systemLanguage="zh-CN,zh"');
    expect(choices.at(-1)).toMatch(/^<foreignObject width.*lang="zh-CN".*lang="en"/);
    expect(choices.every((c) => c.includes('<a href="https://diufang.example/play/">diufang.example/play</a>'))).toBe(true);
  });
});

describe('what is said about the game once it is installed', () => {
  const base = JSON.parse(readFileSync(new URL('../public/manifest.webmanifest', import.meta.url), 'utf8'));

  it('is in every language', () => {
    const all = manifests();
    expect(Object.keys(all)).toEqual(spoken().flatMap((l) => (l === 'zh' ? [] : [`manifest.${l}.webmanifest`])));
    for (const l of spoken().filter((x) => x !== 'zh')) {
      const m = JSON.parse(all[`manifest.${l}.webmanifest`]);
      expect([m.lang, m.dir], l).toEqual([languageOf(l).tag, languageOf(l).rtl ? 'rtl' : undefined]);
      expect(m.short_name, 'as the apps').toBe(l === 'hant' ? '丟方' : (languageOf(l).game ?? 'Diufang'));
      const said: string[] = [m.description, ...m.shortcuts.map((s: { name: string }) => s.name)];
      expect(said.filter((s) => l !== 'en' && Object.values(SAID).some((t) => t.en === s)), l).toEqual([]);
      expect(JSON.stringify(m)).not.toMatch(/phone\.webp|undefined/);
      // Everything else is as in the first one, or a browser would take it for another app.
      expect({ ...m, ...Object.fromEntries(['name', 'short_name', 'description', 'lang', 'screenshots'].map((k) => [k, base[k]])), dir: undefined, shortcuts: null }).toEqual({ ...base, dir: undefined, shortcuts: null });
      expect(m.shortcuts.map((s: { url: string }) => s.url)).toEqual(base.shortcuts.map((s: { url: string }) => s.url));
    }
  });

  it('is asked for in the language of the game', () => {
    const asked = (where: Where) => (({ manifest }) => [manifest.rel, manifest.href])(opened(where));
    expect(asked({ languages: ['zh-CN'], chosen: 'tr' })).toEqual(['manifest', './manifest.tr.webmanifest']);
    // It begins in Chinese, so an installed 丢方 must not get another name on a phone in English.
    for (const where of [{ languages: ['en-US'] }, { languages: ['tr-TR'], chosen: 'zh' }, { languages: ['tr-TR'], chosen: 'klingon' }]) expect(asked(where)).toEqual(['manifest', './manifest.webmanifest']);
    // An icon on the home screen of an iPhone has to begin where it was made, which it does only without a manifest.
    expect(asked({ languages: ['tr-TR'], chosen: 'tr', agent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)' })[0]).toBe('');
  });
});

describe('the texts that are said outside of the game', () => {
  const { entries } = collect(fileURLToPath(new URL('..', import.meta.url)));

  it('are translated for the game if they stand there as well', () => {
    const all = new Set(entries.filter((e) => e.at.some((at) => at.startsWith('src/ui/'))).map((e) => e.key));
    expect(Object.values({ ...KNOWN, ...SAID }).filter((t) => !all.has(keyOf(t.zh, t.en)))).toEqual([]);
  });

  it('stand nowhere else otherwise, because the files that the game fetches leave them out', () => {
    const outside = entries.filter((e) => e.at.some((at) => at.startsWith('src/content/phone.ts')));
    expect(outside.length).toBeGreaterThan(Object.keys(SYSTEM).length);
    expect(outside.filter((e) => e.at.some((at) => !at.startsWith('src/content/phone.ts'))).map((e) => `${e.zh} in ${e.at.join(' and ')}`)).toEqual([]);
  });
});
