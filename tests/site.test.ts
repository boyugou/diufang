import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LETTERS, SITE } from '../src/content/credits';
import { LORE } from '../src/content/lore';
import { PRESETS } from '../src/engine/rules';
import { lang } from '../src/i18n';
import { LANGUAGES as ALL, written, type Language } from '../src/languages';
import { OFFERED, theirs } from '../src/speak';
import { yours } from '../src/ui/tell';
import { covered, filesOf, type Kind } from '../site/faces';
import { inOrder, LANGUAGES, SPOKEN, whoAsks } from '../site/languages';
import { mirror } from '../site/mirror';
import { missing } from '../site/texts';
import { ASKED } from '../site/pages/yours';
import { charactersOf } from '../scripts/letters';
import { assets, drawn, HOME, lists, pages, printed } from '../site/make';
import { styles } from '../site/site';

const { files, names } = await assets();
const site = pages(names, { html: 5.6e6, apk: null });
const withApp = pages(names, { html: 5.6e6, apk: 3e6 });
const sheets = drawn(names);
/** What `npm run site` puts next to the pages. */
const taken = ['diufang.html', 'diufang.apk', ...printed().values()];
const text = (name: string) => site.get(name)!.html;
const every = (html: string, what: RegExp) => [...html.matchAll(what)].map((m) => m[1]);
/** The pages that carry the text of a language, without the one for lost visitors, which all of them share. */
const of = (path: string) => [...site.keys()].filter((n) => n !== '404.html' && (path ? n.startsWith(path) : !LANGUAGES.some((l) => l.path && n.startsWith(l.path)))).map((n) => n.slice(path.length));

/** A size as the pages of a language write it: 5.6 MB, 5,6 МБ, 5,6 Mo. */
const megabytes = (n: number, { tag }: { tag: string }) => new RegExp(`(?<!\\d)${new Intl.NumberFormat(tag, { numberingSystem: 'latn' }).format(n).replace('.', '\\.')}[\u00a0 ]?\\p{L}`, 'u');
/** What a visitor reads on a page, without a mark of where one element ends and the next one begins. */
const words = (html: string) => html.slice(html.indexOf('<body')).replace(/<(script|style)[\s\S]*?<\/\1>|<[^>]+>/g, '');

/** Where a link of a page leads: the file and the place on it. */
function follow(from: string, href: string) {
  const { origin, pathname, hash } = new URL(href, HOME + from.replace(/index\.html$/, ''));
  const at = origin + pathname;
  if (!at.startsWith(HOME)) throw new Error(`${from} links to ${href}, which is not on the site`);
  const file = at.slice(HOME.length);
  return { file: file === '' || file.endsWith('/') ? `${file}index.html` : file, hash: decodeURIComponent(hash.slice(1)) };
}

describe('the website', () => {
  it('leads nowhere where there is nothing', () => {
    for (const [name, { html }] of withApp) {
      for (const href of every(html, /<a [^>]*href="([^"]+)"/g)) {
        if (/^https?:\/\//.test(href) && !href.startsWith(HOME)) continue;
        const { file, hash } = follow(name, href);
        if (file === 'play/index.html') {
          const [page, id] = hash.replace(/^\//, '').split('/');
          expect(['', 'game', 'rules', 'learn', 'online', 'story'], `${name}: ${href}`).toContain(page);
          if (id && id !== 'new') expect(PRESETS.map((p) => p.id), `${name}: ${href}`).toContain(id);
        } else if (!taken.includes(file) && !files.has(file)) {
          expect([...site.keys()], `${name}: ${href}`).toContain(file);
          if (hash) expect(text(file), `${name}: ${href}`).toMatch(new RegExp(`\\sid="${hash}"`));
        }
      }
    }
  });

  it('asks for nothing that is not there, and for nothing from elsewhere', () => {
    for (const [name, { html }] of site) {
      const asked = [...every(html, /<(?:img|script|source|video|audio|iframe)[^>]*\ssrc="([^"]+)"/g), ...every(html, /<link rel="(?:stylesheet|preload|icon|apple-touch-icon)"[^>]*href="([^"]+)"/g), ...every(html, /srcset="([^"]+)"/g).flatMap((s) => s.split(', ').map((x) => x.split(' ')[0])), ...every(html, /url\(([^)]+)\)/g)];
      expect(asked.length).toBeGreaterThan(5);
      for (const href of asked) {
        const { file } = follow(name, href);
        // The game brings its icons along.
        expect(file.startsWith('play/') ? existsSync(file.replace('play/', 'public/')) : files.has(file) || taken.includes(file), `${name}: ${href}`).toBe(true);
      }
      expect(html).not.toMatch(/<(iframe|video|audio|object|embed)/);
    }
    for (const [name, data] of files) if (/\.(css|js)$/.test(name)) expect(String(data), name).not.toMatch(/https?:\/\/(?!www\.w3\.org)|@import/);
  });

  it('has the same pages in every language, and says who they are', () => {
    for (const l of LANGUAGES) {
      expect(of(l.path)).toEqual(of(''));
      for (const page of of(l.path)) {
        const html = text(l.path + page);
        const here = HOME + l.path + page.replace(/index\.html$/, '');
        expect(html).toContain(`<html lang="${l.tag}"`);
        expect(html).toContain(`<link rel="canonical" href="${here}">`);
        for (const other of LANGUAGES) expect(html).toContain(`hreflang="${other.readers}" href="${HOME}${other.path}${page.replace(/index\.html$/, '')}"`);
        expect(every(html, / hreflang="([^"]+)" href="https/g)).toHaveLength(LANGUAGES.length + 1);
        expect(html).toContain(`<meta property="og:image" content="${HOME}${l.path}card.jpg">`);
        expect(every(html, /(<h1)/g)).toHaveLength(1);
        expect(lists()['sitemap.xml']).toContain(`<loc>${here}</loc>`);
      }
      const titles = of(l.path).map((page) => /<title>([^<]+)</.exec(text(l.path + page))![1]);
      expect(new Set(titles).size).toBe(titles.length);
      // In a chat or among search results the title is all there is to say which game a page is about.
      const plain = (s: string) => s.replace(/\u00a0/g, ' ').toLowerCase();
      if (!missing(l.id).length) for (const title of titles) expect(plain(title), l.id).toContain(plain(l.texts.name));
    }
    expect(new Set(LANGUAGES.map((l) => l.readers)).size).toBe(LANGUAGES.length);
    // What search engines and chats know a language by.
    for (const l of LANGUAGES) expect(l.locale).toMatch(/^[a-z]{2}_[A-Z]{2}$/);
  });

  it('still has everything at the addresses that people have been sent', () => {
    const sets = ['qifang', 'wufang', 'qiafang', 'shiwufang', 'weifang', 'yanan', 'ningxia', 'xinjiang', 'liuzhou', 'wuhu', 'dabian'];
    for (const l of ['', 'en/', 'ru/']) {
      for (const page of ['', 'how/', 'rules/', 'story/', 'yours/', ...sets.map((id) => `rules/${id}/`)]) expect([...site.keys()]).toContain(`${l + page}index.html`);
      for (const sheet of ['board.pdf', 'board.png', 'ask.pdf', 'ask.png']) expect([...printed().values()]).toContain(l + sheet);
    }
    // A chat keeps where the picture of a link is. Until 1.3.0 there was one for all languages, and no page speaks of it any more.
    expect(files.has('assets/preview.8b3e40b8.jpg')).toBe(true);
  });

  it('has every language in its menu, each by its own name, and stays on the page', () => {
    const all = inOrder(LANGUAGES);
    for (const l of LANGUAGES) {
      for (const page of of(l.path)) {
        const html = text(l.path + page);
        for (const menu of [html.slice(html.indexOf('<details'), html.indexOf('</details>')), html.slice(html.indexOf('<ul id="languages"'))]) {
          const entries = [...menu.matchAll(/<li>(?:<a [^>]*href="([^"]+)" lang="([^"]+)"[^>]*>|<span [^>]*aria-current="true" lang="([^"]+)">)([^<]+)</g)];
          expect(entries.map((e) => e[4])).toEqual(all.map((x) => x.name));
          entries.forEach(([, href, tag, own], i) => {
            expect(tag ?? own).toBe(all[i].tag);
            if (all[i] === l) expect(href).toBeUndefined();
            else expect(follow(l.path + page, href).file).toBe(all[i].path + page);
          });
        }
      }
    }
  });

  it('offers a visitor the language that the game would choose', () => {
    const has = LANGUAGES.map((l) => l.id);
    const asked = whoAsks((l) => l.id);
    for (const tag of ['zh-CN', 'zh-HK', 'zh-TW', 'zh', 'en-US', 'pt-PT', 'sr', 'xx', ...ALL.flatMap((l: Language) => [l.tag, ...(l.also ?? [])])]) expect(asked[written(tag)!], tag).toBe(theirs([tag], has));
    for (const l of LANGUAGES) expect(String(files.get(names['client.js']))).toContain(l.texts.offer);
  });

  it('is laid out the other way round for a language that is written from right to left', () => {
    for (const f of ['site', 'sheet']) {
      const css = readFileSync(`site/${f}.css`, 'utf8');
      const turned = mirror(css);
      expect(turned).not.toBe(css);
      expect(mirror(turned)).toBe(css);
    }
    // The card is a photograph with room for words at its right, whichever way they run.
    expect(mirror(readFileSync('site/card.css', 'utf8'))).toBe(readFileSync('site/card.css', 'utf8'));
    expect(mirror('.a { margin: 1px 2px calc(3px + (4px * 2)) 5px; left: 0; text-align: left; transform: translateX(6px); }')).toBe('.a { margin: 1px 5px calc(3px + (4px * 2)) 2px; right: 0; text-align: right; transform: translateX(-6px); }');
    expect(mirror('/* not mirrored */ .a { left: 1px; } .b { left: 1px; }')).toBe('/* not mirrored */ .a { left: 1px; } .b { right: 1px; }');
    expect(mirror('@media (min-width: 9px) { /* not mirrored */ .a { left: 1px; } .b { border-left: 0; } }')).toBe('@media (min-width: 9px) { /* not mirrored */ .a { left: 1px; } .b { border-right: 0; } }');
    // What the build made of it: the same rules in the same order, each as it is for everybody else or its image in a mirror.
    const rules = (l: Language) => String(files.get(names[styles(l as (typeof LANGUAGES)[number])])).replace(/@font-face\{[^}]*\}/g, '').match(/[^{}]*\{[^{}]*\}|\}/g)!;
    const usual = rules(LANGUAGES.find((l) => l.script && !l.rtl)!);
    for (const l of LANGUAGES.filter((l) => l.rtl)) {
      const own = rules(l);
      expect(own.length).toBe(usual.length);
      own.forEach((rule, i) => expect([usual[i], mirror(usual[i])]).toContain(rule));
      expect(own.filter((rule, i) => rule !== usual[i]).length).toBeGreaterThan(30);
    }
  });

  it('stays light where a browser would darken it, because its paper is a picture', () => {
    for (const [name, { html }] of site) expect(html, name).toContain('<meta name="color-scheme" content="only light">');
  });

  it('has texts of the same shape in every language', () => {
    // How many lines something is set in is up to the language.
    const shape = (x: unknown): unknown => (Array.isArray(x) ? (typeof x[0] === 'string' ? 'lines' : x.map(shape)) : typeof x === 'object' ? Object.fromEntries(Object.entries(x!).map(([k, v]) => [k, shape(v)])) : typeof x);
    const [first, ...others] = LANGUAGES.map((l) => l.texts);
    for (const o of others) {
      expect(shape(o)).toEqual(shape(first));
    }
  });

  it('speaks of the Android app only if there is one', () => {
    for (const [name, { html }] of site) expect(html, name).not.toMatch(/\bAPK\b|\.apk/i);
    for (const l of LANGUAGES) {
      const { html } = withApp.get(`${l.path}index.html`)!;
      expect(html).toMatch(/href="[^"]*diufang\.apk"/);
      expect(html).toMatch(megabytes(3, l));
    }
  });

  it('saves a file under the name that stands on its button', () => {
    for (const l of LANGUAGES) {
      const files = [...withApp.get(`${l.path}index.html`)!.html.matchAll(/ download="([^"]+)"[^>]*>([^<]+)</g)];
      expect(files).toHaveLength(2);
      for (const [, name, button] of files) {
        expect(name).toMatch(/^[^\s\u2060]+\.(?:html|apk)$/);
        expect(button).toContain(name);
      }
    }
  });

  it('says how large the file is that one takes home', () => {
    for (const l of LANGUAGES) expect(text(`${l.path}index.html`)).toMatch(megabytes(5.6, l));
  });

  it('has two sheets to print in every language, and a card for chats', () => {
    const wanted = LANGUAGES.flatMap((l) => ['board.pdf', 'board.png', 'ask.pdf', 'ask.png', 'card.jpg'].map((f) => l.path + f));
    expect([...printed().values()].sort()).toEqual(wanted.sort());
    for (const l of LANGUAGES) {
      for (const [name, page] of [['board', 'how'], ['ask', 'yours']]) {
        const at = `${l.path + page}/index.html`;
        const links = every(text(at), /(?:href|src)="(\.[^"]+)"/g).map((link) => follow(at, link).file);
        expect(links).toContain(`${l.path + name}.pdf`);
        expect(links).toContain(`${l.path + name}.png`);
      }
    }
    // Each comes from a page of its own.
    for (const file of printed().keys()) expect(sheets.get(file.split('.')[0])!.kinds).toContain(file.split('.')[1]);
  });

  it('has a page for every set of rules, which opens that set in the game and says where it comes from', () => {
    for (const l of LANGUAGES) {
      const all = text(`${l.path}rules/index.html`);
      for (const { id } of PRESETS) {
        expect(all).toContain(`href="../${l.path && '../'}${l.path}rules/${id}/"`);
        const html = text(`${l.path}rules/${id}/index.html`);
        expect(html).toMatch(new RegExp(`href="[./]+play/#/game/${id}"`));
        for (const { url } of LORE[id]!.sources) expect(html, url).toContain(`href="${url.replace(/&/g, '&amp;')}"`);
      }
    }
  });

  it('asks on GitHub what it asks itself, and in the same words', () => {
    const form = readFileSync('.github/ISSUE_TEMPLATE/local.yml', 'utf8');
    const fields = [...form.matchAll(/- type: (?:input|textarea)\n    id: (\w+)\n    attributes:\n      label: (.+)/g)].map(([, id, label]) => [id, label]);
    const groups = Object.values(ASKED) as Record<string, number>[];
    const questions = LANGUAGES.map((l) => l.texts.yours.questions as Record<string, { ask: string; answers: string[] }>);
    expect(fields).toEqual(groups.flatMap((g) => Object.keys(g)).map((id) => [id, ['zh', 'en'].map((code) => questions[LANGUAGES.findIndex((l) => l.id === code)][id].ask).join(' / ')]));
    // The answers that rule each other out are among those that are offered.
    for (const q of questions) for (const g of groups) for (const [id, either] of Object.entries(g)) expect(q[id].answers.length, id).toBeGreaterThanOrEqual(either);
    for (const l of LANGUAGES) for (const [id] of fields) expect(text(`${l.path}yours/index.html`)).toMatch(new RegExp(`<textarea id="${id}" name="${id}"`));
  });

  it('gives nobody’s address', () => {
    for (const [name, { html }] of site) expect(html, name).not.toMatch(/[\w.+-]+@[\w-]+\.\w|"(?:mailto|tel):/);
  });

  it('leads into the game in the languages that it does not speak itself', () => {
    const more = SPOKEN.filter(({ id }) => !LANGUAGES.some((l) => l.id === id));
    for (const l of LANGUAGES) {
      const links = [...text(`${l.path}index.html`).matchAll(/<a [^>]*href="[./]*play\/" lang="([^"]+)" data-tongue="([^"]+)">([^<]+)</g)].map(([, tag, id, name]) => ({ tag, id, name }));
      expect(links).toEqual(more.map(({ tag, id, name }) => ({ tag, id, name })));
    }
  });

  it('has a page in the language of the game where the game leads to', () => {
    const before = lang.value;
    for (const id of OFFERED) {
      lang.value = id;
      expect(yours().startsWith(SITE) && text(`${yours().slice(SITE.length)}index.html`), id).toContain(`<html lang="${ALL.find((l) => l.id === id)!.tag}"`);
    }
    lang.value = before;
  });

  it('says on every page whose letters it is set in', () => {
    for (const l of LANGUAGES) for (const page of of(l.path)) for (const font of l.script ? LETTERS[l.script] : []) expect(words(text(l.path + page)), `${l.path + page}: ${font}`).toContain(font);
  });

  it('opens the game in the language of the page, in whatever way a link is opened', () => {
    const script = String(files.get([...files.keys()].find((f) => /client.*\.js$/.test(f))!));
    /** What the game finds as its language after a link of the English pages, or the name of a language on them, has been pressed. */
    const after = (pressed: string, chosen?: string, tongue?: string) => {
      const kept = new Map(chosen ? [['diufang.lang', chosen]] : []);
      const heard = new Map<string, () => void>();
      const link = { dataset: { tongue }, addEventListener: (what: string, f: () => void) => heard.set(what, f) };
      // Of the rest of the page there is nothing but a menu that does nothing.
      const menu = { addEventListener: () => {}, querySelector: () => null };
      const document = { documentElement: { dataset: { lang: 'en' } }, addEventListener: () => {}, querySelector: (what: string) => (what === '.tongues' ? menu : null), querySelectorAll: (what: string) => (what.includes('play/') ? [link] : []) };
      new Function('document', 'localStorage', script)(document, { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v) });
      heard.get(pressed)?.();
      return kept.get('diufang.lang');
    };
    for (const pressed of ['click', 'auxclick', 'contextmenu']) {
      expect(after(pressed), pressed).toBe('en');
      expect(after(pressed, 'zh'), pressed).toBe('en');
      // A language that has no pages here is kept, until another one is asked for by its name.
      expect(after(pressed, 'xx'), pressed).toBe('xx');
      expect(after(pressed, 'xx', 'ja'), pressed).toBe('ja');
    }
  });

  it('has every character in its fonts', () => {
    const names = ['names', 'names.arabic', 'names.devanagari'].flatMap((f) => [...charactersOf(`src/assets/fonts/${f}.woff2`)]);
    const has: Record<string, string> = { ...covered(), names: String.fromCodePoint(...names) };
    const all = [...withApp.values(), ...site.values(), ...sheets.values()];
    for (const face of new Set(all.flatMap((p) => Object.keys(p.faces)))) {
      // The two that a script has for itself hold whole words of it. A sign that they do not have comes from the first two, like what is Chinese, and three letters of Dungan words from where the names of the languages are.
      const own = /^(?:(\w+)-)?(display|sans)$/.exec(face);
      const from = own ? [...(own[1] ? filesOf(own[2] as Kind, own[1] as 'latin') : []), ...filesOf(own[2] as Kind).filter((f) => !own[1] || /-(?:letters|quoted)$/.test(f)), ...(own[2] === 'sans' ? ['names'] : [])] : [face];
      expect(from.length, face).toBeGreaterThan(0);
      const missing = new Set(all.flatMap((p) => [...(p.faces[face] ?? [])]).filter((c) => c > ' ' && c !== '\u00a0' && !from.some((file) => has[file].includes(c))));
      expect([...missing].join(''), `${face}: run npm run site:fonts`).toBe('');
    }
    // And they are really in there.
    for (const file of Object.keys(covered())) {
      const inside = charactersOf(`site/fonts/${file}.woff2`);
      expect([...covered()[file]].filter((c) => !inside.has(c.codePointAt(0)!)).join(''), file).toBe('');
    }
  });

  it('asks for the letters of a script only where something is written in it', () => {
    for (const l of LANGUAGES) {
      const sheet = String(files.get(names[l.script ? `site-${l.script}.css` : 'site.css']));
      expect(/@font-face\{font-family:\s*["']?Own /.test(sheet)).toBe(!!l.script);
      for (const page of of(l.path)) {
        const { html, faces } = site.get(l.path + page)!;
        expect(html).toContain(`<html lang="${l.tag}"${l.rtl ? ' dir="rtl"' : ''} data-lang="${l.id}" data-words="${l.dense ? 'dense' : 'spaced'}"${l.script ? ` data-script="${l.script}"` : ''}>`);
        expect(every(html, /(data-script)/g)).toHaveLength(l.script ? 1 : 0);
        const others = Object.keys(faces).filter((f) => f.includes('-') && !f.startsWith(`${l.script}-`));
        expect(others, page).toEqual([]);
        for (const [, asked] of sheet.matchAll(/url\(([^)]+)\)/g)) if (/woff2$/.test(asked)) expect(files.has(`assets/${asked}`), asked).toBe(true);
      }
    }
    // Styles go by how a language is written, never by which one it is.
    for (const f of ['site', 'sheet', 'card']) expect(readFileSync(`site/${f}.css`, 'utf8')).not.toContain('[data-lang');
  });

  it('leaves nothing in English in another language', () => {
    // Three words in a row that stand on the English page as well were forgotten, unless they are what a font or a source is called.
    const said = (html: string) => every(html.slice(html.indexOf('<body')).replace(/<(script|style|noscript)[\s\S]*?<\/\1>|<a href="https?:[^>]*>[^<]*<\/a>/g, ''), />([^<]+)</g).map((x) => x.replace(/[\u00a0\s]+/g, ' ').trim()).filter((x) => /[a-z]+ [a-z]+ [a-z]+/i.test(x));
    /** A text as it is compared here: without the links that leave the site. */
    const plain = (s: string) => s.replace(/\[[^\]]+\]\((?:@|https?:)[^)]+\)/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/[\u00a0\s]+/g, ' ');
    const pairs = (l: (typeof LANGUAGES)[number]) => Object.values(l.words ?? {}).flatMap((t) => Object.entries(t));
    /** Every text of the game that somebody has to translate, as the files of the languages have them. */
    const all = new Map(LANGUAGES.flatMap(pairs).map(([key, { en }]) => [key, plain(en!)]));
    for (const l of LANGUAGES) {
      if (!l.words) continue;
      // Nobody has translated these yet.
      const own = new Set(pairs(l).flatMap(([key, t]) => (t[l.id] ? [key] : [])));
      const open = [...missing(l.id).map((t) => plain(t.en)), ...[...all].flatMap(([key, en]) => (own.has(key) ? [] : [en]))];
      for (const page of of('')) {
        const english = new Set(said(text(`en/${page}`)));
        expect(said(text(l.path + page)).filter((x) => english.has(x) && !/^(?:SIL |Noto |ZCOOL )/.test(x) && !open.some((o) => o.includes(x))), l.path + page).toEqual([]);
      }
    }
  });

  it('writes the names of the game in traditional characters for those who read them', () => {
    for (const page of of('hant/')) expect(every(text(`hant/${page}`), / lang="zh-CN"[^>]*>(?:<[^>]*>)*([^<]*)/g).filter((x) => x.trim() !== '中文'), page).toEqual([]);
    expect(text('hant/story/index.html')).toMatch(/lang="zh-Hant"[^>]*>頂方</);
  });

  it('finds the same rules by the same answers in every language', () => {
    const found = LANGUAGES.map((l) => every(text(`${l.path}rules/index.html`).split('id="key"')[1], /href="[./]*(?:[a-z]+\/)?rules\/(\w+)\/"/g));
    expect(found[0].length).toBeGreaterThan(60);
    for (const f of found) expect(f).toEqual(found[0]);
  });

  it('is set in Russian as a printed book is', () => {
    for (const page of of('ru/')) {
      const read = words(text(`ru/${page}`));
      // No line ends with a short preposition or begins with a dash, not even beside a link.
      expect(read.match(/(?<![\p{L}\p{N}])(?:[вксуоиа]|не|ни|на|по|за|из|от|до|об|со|во) [\p{L}«]| —/giu) ?? [], page).toEqual([]);
      expect(read.match(/"| - |\.\.\.|\d [а-яё]/g) ?? [], page).toEqual([]);
      // Nor does one part кто-то.
      expect(words(text(`ru/${page}`).replace(/<span class="word">[^<]+<\/span>/g, '')).match(/\p{L}+-то(?!\p{L})/gu) ?? [], page).toEqual([]);
    }
  });
});
