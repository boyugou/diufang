import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LORE } from '../src/content/lore';
import { PRESETS } from '../src/engine/rules';
import { LANGUAGES as SPOKEN } from '../src/languages';
import { LANGUAGES } from '../site/languages';
import { ASKED } from '../site/pages/yours';
import { charactersOf } from '../scripts/letters';
import { assets, boards, covered, HOME, lists, mark, pages, sheets } from '../site/make';

const { files, names } = await assets();
const site = pages(names, { html: 5.6e6, apk: null });
const withApp = pages(names, { html: 5.6e6, apk: 3e6 });
/** What `npm run site` puts next to the pages. */
const taken = ['diufang.html', 'diufang.apk', ...boards().keys()];
const text = (name: string) => site.get(name)!.html;
const every = (html: string, what: RegExp) => [...html.matchAll(what)].map((m) => m[1]);
/** The pages that carry the text of a language, without the one for lost visitors, which all of them share. */
const of = (path: string) => [...site.keys()].filter((n) => n !== '404.html' && (path ? n.startsWith(path) : !LANGUAGES.some((l) => l.path && n.startsWith(l.path)))).map((n) => n.slice(path.length));

/** A size as the pages of a language write it: 5.6 MB, 5,6 МБ. */
const megabytes = (n: number, { tag }: { tag: string }) => `${new Intl.NumberFormat(tag).format(n).replace('.', '\\.')}\u00a0(?:MB|МБ)`;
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
        for (const other of LANGUAGES) expect(html).toContain(`hreflang="${other.tag}" href="${HOME}${other.path}${page.replace(/index\.html$/, '')}"`);
        expect(every(html, /(<h1)/g)).toHaveLength(1);
        expect(lists()['sitemap.xml']).toContain(`<loc>${here}</loc>`);
      }
    }
    const titles = [...site.values()].map((p) => /<title>([^<]+)</.exec(p.html)![1]);
    expect(new Set(titles).size).toBe(titles.length);
    // In a chat or among search results the title is all there is to say which game a page is about.
    for (const l of LANGUAGES) for (const page of of(l.path)) expect(/<title>([^<]+)</.exec(text(l.path + page))![1].toLowerCase().replace(/\u00a0/g, ' '), page).toContain(l.texts.name.toLowerCase().replace(/\u00a0/g, ' '));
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
      expect(html).toMatch(new RegExp(megabytes(3, l)));
    }
  });

  it('saves a file under the name that stands on its button', () => {
    for (const l of LANGUAGES) {
      const files = [...withApp.get(`${l.path}index.html`)!.html.matchAll(/ download="([^"]+)"[^>]*>([^<]+)</g)];
      expect(files).toHaveLength(2);
      for (const [, name, button] of files) expect(button.split(/\s/).pop()).toBe(name);
    }
  });

  it('says how large the file is that one takes home', () => {
    for (const l of LANGUAGES) expect(text(`${l.path}index.html`)).toMatch(new RegExp(megabytes(5.6, l)));
  });

  it('has two sheets to print in every language, made from their present texts', () => {
    for (const [address, file] of boards()) {
      expect(existsSync(file), file).toBe(true);
      const page = address.replace(/board\..+/, 'how/index.html').replace(/ask\..+/, 'yours/index.html');
      expect(every(text(page), /(?:href|src)="(\.[^"]+)"/g).map((link) => follow(page, link).file)).toContain(address);
    }
    const made = JSON.parse(readFileSync('site/boards/boards.json', 'utf8'));
    for (const [name, { html }] of sheets(names)) expect(made[name], `${name}: run node site/boards.mjs`).toBe(mark(html));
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
    expect(fields).toEqual(groups.flatMap((g) => Object.keys(g)).map((id) => [id, ['zh', 'en'].map((code) => questions[LANGUAGES.findIndex((l) => l.code === code)][id].ask).join(' / ')]));
    // The answers that rule each other out are among those that are offered.
    for (const q of questions) for (const g of groups) for (const [id, either] of Object.entries(g)) expect(q[id].answers.length, id).toBeGreaterThanOrEqual(either);
    for (const l of LANGUAGES) for (const [id] of fields) expect(text(`${l.path}yours/index.html`)).toMatch(new RegExp(`<textarea id="${id}" name="${id}"`));
  });

  it('gives nobody’s address', () => {
    for (const [name, { html }] of site) expect(html, name).not.toMatch(/[\w.+-]+@[\w-]+\.\w|mailto:|tel:/);
  });

  it('leads into the game in the languages that it does not speak itself', () => {
    const more = SPOKEN.filter(({ id }) => !LANGUAGES.some((l) => l.code === id));
    expect(more.length).toBeGreaterThan(0);
    for (const l of LANGUAGES) {
      const links = [...text(`${l.path}index.html`).matchAll(/<a [^>]*href="[./]*play\/" lang="([^"]+)" data-tongue="([^"]+)">([^<]+)</g)].map(([, tag, id, name]) => ({ tag, id, name }));
      expect(links).toEqual(more.map(({ tag, id, name }) => ({ tag, id, name })));
    }
  });

  it('opens the game in the language of the page, in whatever way a link is opened', () => {
    const script = String(files.get([...files.keys()].find((f) => /client.*\.js$/.test(f))!));
    /** What the game finds as its language after a link of the English pages, or the name of a language on them, has been pressed. */
    const after = (pressed: string, chosen?: string, tongue?: string) => {
      const kept = new Map(chosen ? [['diufang.lang', chosen]] : []);
      const heard = new Map<string, () => void>();
      const link = { dataset: { tongue }, addEventListener: (what: string, f: () => void) => heard.set(what, f) };
      const found = (what: string) => (what.includes('play/') ? [link] : what.includes('hreflang') ? LANGUAGES.map((l) => ({ hreflang: l.tag })) : []);
      new Function('document', 'localStorage', script)({ documentElement: { dataset: { lang: 'en' } }, querySelector: () => null, querySelectorAll: found }, { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v) });
      heard.get(pressed)?.();
      return kept.get('diufang.lang');
    };
    for (const pressed of ['click', 'auxclick', 'contextmenu']) {
      expect(after(pressed), pressed).toBe('en');
      expect(after(pressed, 'zh'), pressed).toBe('en');
      // A language that has no pages here is kept, until another one is asked for by its name.
      expect(after(pressed, 'de'), pressed).toBe('de');
      expect(after(pressed, 'de', 'ja'), pressed).toBe('ja');
    }
  });

  it('has every character in its fonts', () => {
    const has = { ...covered(), names: [...charactersOf('src/assets/fonts/names.woff2')].map((c) => String.fromCodePoint(c)).join('') };
    const all = [...withApp.values(), ...site.values(), ...sheets(names).values()];
    const faces = new Set(all.flatMap((p) => Object.keys(p.faces)));
    expect([...faces].sort()).toEqual(['cyrillic-display', 'cyrillic-sans', 'display', 'names', 'sans']);
    for (const face of faces) {
      // The two that a script has for itself hold whole words of it. What is Chinese is always in the first two, and so are the names of the languages.
      const [script, own] = face.includes('-') ? face.split('-') : [face === 'names' ? face : null, face];
      const first = Object.keys(has).filter((file) => file.startsWith(`${own}-`) || (own === 'display' && file.endsWith('-name')));
      const missing = new Set(all.flatMap((p) => [...(p.faces[face] ?? [])]).filter((c) => c > ' ' && !(script && (own === 'names' || !/[\u2e80-\uffef]/.test(c)) ? [face] : first).some((file) => has[file as 'names'].includes(c))));
      expect([...missing].join(''), `${face}: run npm run site:fonts`).toBe('');
    }
  });

  it('asks for the letters of a script only where something is written in it', () => {
    for (const l of LANGUAGES) {
      for (const page of of(l.path)) {
        const { html, faces } = site.get(l.path + page)!;
        expect(html).toContain(`<html lang="${l.tag}" data-lang="${l.code}" data-words="${l.dense ? 'dense' : 'spaced'}"${l.script ? ` data-script="${l.script}"` : ''}>`);
        expect(every(html, /(data-script)/g)).toHaveLength(l.script ? 1 : 0);
        expect(Object.keys(faces).filter((f) => f !== 'names').sort(), page).toEqual(l.script ? [`${l.script}-display`, `${l.script}-sans`] : ['display', 'sans']);
      }
    }
    // Styles go by how a language is written, never by which one it is.
    for (const f of ['site', 'sheet']) expect(readFileSync(`site/${f}.css`, 'utf8')).not.toContain('[data-lang');
  });

  it('leaves nothing in English in another language', () => {
    for (const l of LANGUAGES) if (l.words) for (const page of of(l.path)) expect(words(text(l.path + page)).match(/\b(?:the|and|of|to|is|are|you|your|with|this|that)\b/gi) ?? [], page).toEqual([]);
  });

  it('finds the same rules by the same answers in every language', () => {
    const found = LANGUAGES.map((l) => every(text(`${l.path}rules/index.html`).split('id="key"')[1], /href="[./]*(?:[a-z]{2}\/)?rules\/(\w+)\/"/g));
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
