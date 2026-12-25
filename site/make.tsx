import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { VNode } from 'preact';
import { transformWithEsbuild } from 'vite';
import { homepage, version } from '../package.json';
import { PRESETS } from '../src/engine/rules';
import { L, lang, learn } from '../src/i18n';
import type { Lang } from '../src/languages';
import { Icon } from '../src/ui/icons';
import { facesFor, range } from './faces';
import { COMING, LANGUAGES, whoAsks, type Language } from './languages';
import { mirror } from './mirror';
import { Card, Front } from './pages/front';
import { How } from './pages/how';
import { Lost } from './pages/lost';
import { Rules, Way } from './pages/rules';
import { Story } from './pages/story';
import { Yours } from './pages/yours';
import { render, type Page } from './render';
import { Asking, Sheet } from './sheet';
import { enter, file as fileOf, spoken, styles, type Site } from './site';
import { missing } from './texts';
import type { WayId } from './ways';

/** Every page of the site, by the folder it stands in. Each language has all of them. */
const PAGES: [path: string, page: () => VNode][] = [
  ['', () => <Front />],
  ['how/', () => <How />],
  ['rules/', () => <Rules />],
  ...PRESETS.map(({ id }): [string, () => VNode] => [`rules/${id}/`, () => <Way id={id as WayId} />]),
  ['story/', () => <Story />],
  ['yours/', () => <Yours />],
];
const TARGET = ['chrome86', 'firefox101', 'safari15'];

for (const { id, words } of LANGUAGES) if (words) learn(id, words);

const root = fileURLToPath(new URL('..', import.meta.url));
/** The address of the site: one folder above that of the game, which is `homepage` in package.json. */
export const HOME = String(new URL('..', homepage));

export interface Built {
  /** by its address on the site */
  files: Map<string, Buffer | string>;
  /** what a page may ask for, by the name it has here */
  names: Record<string, string>;
}

/** What a page says to offer its own language to somebody who has come to another one: the line, and the word for closing it. */
const offer = (l: Language) => {
  lang.value = l.id;
  return [l.tag, l.texts.offer, L('关上', 'Close')];
};

/** Everything the pages show, under names that change with the content, so that a browser can keep it for good. */
export async function assets(): Promise<Built> {
  const files: Built['files'] = new Map();
  const names: Built['names'] = {};
  const add = (name: string, data: Buffer | string) => {
    const ext = extname(name);
    const address = `assets/${basename(name, ext)}.${createHash('sha256').update(data).digest('hex').slice(0, 8)}${ext}`;
    files.set(address, data);
    names[name] = address;
  };
  const folder = (from: string, as: string, kind: RegExp) => {
    for (const f of readdirSync(join(root, from)).filter((f) => kind.test(f)).sort()) add(`${as}/${f}`, readFileSync(join(root, from, f)));
  };
  folder('site/pictures', 'pictures', /\.(webp|jpg)$/);
  folder('src/assets/ui', 'assets', /\.webp$/);
  folder('site/fonts', 'fonts', /\.woff2$/);
  folder('src/assets/fonts', 'fonts', /^names\b.*\.woff2$/);
  // The same for everybody, but for the fonts in front of it. Nobody ever fetches those of another script.
  const css = readFileSync(join(root, 'site/site.css'), 'utf8');
  for (const l of LANGUAGES) {
    if (names[styles(l)]) continue;
    const faces = facesFor(l.script).map(({ file, family, chars }) => `@font-face{font-family:'${family}';src:url(fonts/${file}.woff2) format('woff2');font-display:swap;unicode-range:${range(chars)}}`);
    const own = (faces.join('') + (l.rtl ? mirror(css) : css)).replace(/url\(([^)]+)\)/g, (_, name: string) => {
      if (!names[name]) throw new Error(`site.css asks for ${name}`);
      return `url(${basename(names[name])})`;
    });
    add(styles(l), (await transformWithEsbuild(own, 'site.css', { loader: 'css', minify: true, target: TARGET, sourcemap: false })).code);
  }
  const define = Object.fromEntries(Object.entries({ OURS: LANGUAGES.map((l) => l.id), OFFERS: whoAsks(offer), CROSS: render(<Icon name="close" size={17} />).html.split('\n')[1] }).map(([name, value]) => [name, JSON.stringify(value)]));
  add('client.js', (await transformWithEsbuild(readFileSync(join(root, 'site/client.ts'), 'utf8'), 'client.ts', { minify: true, target: TARGET, format: 'esm', charset: 'utf8', sourcemap: false, define })).code);
  return { files, names };
}

/** What can be taken home from here: the single file, and the Android app if there is one. */
export function downloads() {
  const apk = [`release/diufang.apk`, `android/build/diufang-${version}.apk`].map((f) => join(root, f)).find((f) => existsSync(f)) ?? null;
  return { html: join(root, 'dist/diufang.html'), apk };
}

const about = (names: Record<string, string>, sizes: { html: number; apk: number | null }): Site => ({ home: HOME, base: new URL(HOME).pathname, version, pages: PAGES.map(([path]) => path), files: Object.assign(Object.create(names), { 'diufang.html': 'diufang.html', 'diufang.apk': 'diufang.apk' }), ...sizes });

/** A page as it was written, and whose it is. */
export interface Written extends Page {
  language: Lang;
  /** the folder of the page, the same in every language */
  path?: string;
}
function write(site: Site, language: Language, path: string, page: () => VNode, lost = false): Page {
  lang.value = language.id;
  enter(site, language, path, lost);
  return render(page());
}

/** Writes all pages. */
export function pages(names: Record<string, string>, sizes: { html: number; apk: number | null }): Map<string, Written> {
  const site = about(names, sizes);
  const out = new Map<string, Written>();
  for (const language of LANGUAGES) for (const [path, page] of PAGES) out.set(`${language.path + path}index.html`, { ...write(site, language, path, page), language: language.id, path });
  out.set('404.html', { ...write(site, LANGUAGES[0], '', () => <Lost />, true), language: LANGUAGES[0].id });
  return out;
}

/**
 * What a browser prints from a page of its own while the site is built, see prints.mjs: the board with its rules, the
 * questions for those who know the game, and the card that a chat shows for a link.
 */
const PRINTS = {
  board: { kinds: ['pdf', 'png'], css: 'sheet.css', title: (l: Language) => l.texts.how.sheet.file, page: () => <Sheet /> },
  ask: { kinds: ['pdf', 'png'], css: 'sheet.css', title: (l: Language) => l.texts.yours.sheet.file, page: () => <Asking /> },
  card: { kinds: ['jpg'], css: 'card.css', title: (l: Language) => l.texts.name, page: () => <Card /> },
};
/** Where they are on the site, by the names of their files. */
export const printed = () => new Map(Object.entries(PRINTS).flatMap(([name, { kinds }]) => LANGUAGES.flatMap((l) => kinds.map((kind) => [`${name}-${l.id}.${kind}`, `${l.path + name}.${kind}`]))));

/** The pages that they are printed from. */
export function drawn(names: Record<string, string>): Map<string, Written & { kinds: string[] }> {
  // prints.mjs opens them at the root of a server that nobody sees.
  const site = { ...about(names, { html: 0, apk: null }), base: '/' };
  return new Map(
    Object.entries(PRINTS).flatMap(([name, { kinds, css: file, title, page }]) => {
      const css = readFileSync(join(root, 'site', file), 'utf8');
      return LANGUAGES.map((language): [string, Written & { kinds: string[] }] => {
        const whole = () => (
          <html {...spoken(language)}>
            <head>
              <meta charset="utf-8" />
              <title>{title(language)}</title>
              <link rel="stylesheet" href={fileOf(styles(language))} />
              <style dangerouslySetInnerHTML={{ __html: language.rtl ? mirror(css) : css }} />
            </head>
            <body>{page()}</body>
          </html>
        );
        return [`${name}-${language.id}`, { ...write(site, language, '', whole, true), language: language.id, kinds }];
      });
    }),
  );
}

/** What search engines read. Each page says itself in which other languages there is one. They look for robots.txt only where a site has a host to itself. */
export function lists() {
  const urls = LANGUAGES.flatMap((l) => PAGES.map(([path]) => `<url><loc>${HOME + l.path + path}</loc></url>`));
  return {
    'sitemap.xml': `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`,
    'robots.txt': `User-agent: *\nAllow: /\nSitemap: ${HOME}sitemap.xml\n`,
  };
}

/** What somebody should know who builds the site: which languages lack something. */
export function news() {
  const named = (all: (readonly [string, number])[]) => all.map(([id, open]) => `${id} (${open})`).join(', ');
  const some = LANGUAGES.map((l) => [l.id, missing(l.id).length] as const).filter(([, open]) => open);
  return [...(COMING.size ? [`no pages yet, with this many texts missing: ${named([...COMING])}`] : []), ...(some.length ? [`some texts are in English: ${named(some)}`] : [])];
}

export const size = (file: string) => statSync(file).size;
