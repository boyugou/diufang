import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { VNode } from 'preact';
import { transformWithEsbuild } from 'vite';
import { homepage, version } from '../package.json';
import { PRESETS } from '../src/engine/rules';
import { lang, learn } from '../src/i18n';
import { LANGUAGES } from './languages';
import { Front } from './pages/front';
import { How } from './pages/how';
import { Lost } from './pages/lost';
import { Rules, Way } from './pages/rules';
import { Story } from './pages/story';
import { Yours } from './pages/yours';
import { render, type Page } from './render';
import { Asking, Sheet } from './sheet';
import { enter, spoken, type Site } from './site';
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

for (const { code, words } of LANGUAGES) if (words) learn(code, words);

const root = fileURLToPath(new URL('..', import.meta.url));
/** The address of the site: one folder above that of the game, which is `homepage` in package.json. */
export const HOME = String(new URL('..', homepage));
/**
 * The faces, by the files that hold them. The first of each pair has what the front page needs, the second the rest.
 * Those that a script has for itself are called like their files, but the name of the language is on all pages.
 */
const FACES: Record<string, string> = { 'display-front': 'Display', 'display-rest': 'Display', 'sans-front': 'Sans', 'sans-rest': 'Sans', earth: 'Earth', 'cyrillic-name': 'Display' };

/** U+4E00-4E02,U+4E09 */
function range(chars: string) {
  const codes = [...chars].map((c) => c.codePointAt(0)!).sort((a, b) => a - b);
  const runs: [number, number][] = [];
  for (const c of codes) {
    const last = runs[runs.length - 1];
    if (last && c === last[1] + 1) last[1] = c;
    else runs.push([c, c]);
  }
  const hex = (n: number) => n.toString(16).toUpperCase();
  return runs.map(([a, b]) => `U+${hex(a)}${b > a ? `-${hex(b)}` : ''}`).join(',');
}

/** Which characters are in which file of site/fonts. site/fonts.mjs writes it. */
export const covered = (): Record<string, string> => JSON.parse(readFileSync(join(root, 'site/fonts/fonts.json'), 'utf8'));

export interface Built {
  /** by its address on the site */
  files: Map<string, Buffer | string>;
  /** what a page may ask for, by the name it has here */
  names: Record<string, string>;
}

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
  folder('src/assets/fonts', 'fonts', /^names\.woff2$/);
  const faces = Object.entries(covered()).map(([file, chars]) => `@font-face{font-family:${FACES[file] ?? file};src:url(fonts/${file}.woff2) format('woff2');font-display:swap;unicode-range:${range(chars)}}`);
  const css = (faces.join('') + readFileSync(join(root, 'site/site.css'), 'utf8')).replace(/url\(([^)]+)\)/g, (_, name: string) => {
    if (!names[name]) throw new Error(`site.css asks for ${name}`);
    return `url(${basename(names[name])})`;
  });
  add('site.css', (await transformWithEsbuild(css, 'site.css', { loader: 'css', minify: true, target: TARGET, sourcemap: false })).code);
  add('client.js', (await transformWithEsbuild(readFileSync(join(root, 'site/client.ts'), 'utf8'), 'client.ts', { minify: true, target: TARGET, format: 'esm', sourcemap: false })).code);
  return { files, names };
}

/** What can be taken home from here: the single file, and the Android app if there is one. */
export function downloads() {
  const apk = [`release/diufang.apk`, `android/build/diufang-${version}.apk`].map((f) => join(root, f)).find((f) => existsSync(f)) ?? null;
  return { html: join(root, 'dist/diufang.html'), apk };
}

const about = (names: Record<string, string>, sizes: { html: number; apk: number | null }): Site => ({ home: HOME, base: new URL(HOME).pathname, version, pages: PAGES.map(([path]) => path), files: Object.assign(Object.create(names), { 'diufang.html': 'diufang.html', 'diufang.apk': 'diufang.apk' }), ...sizes });

/** Writes all pages. */
export function pages(names: Record<string, string>, sizes: { html: number; apk: number | null }): Map<string, Page> {
  const site = about(names, sizes);
  const out = new Map<string, Page>();
  for (const language of LANGUAGES) {
    lang.value = language.code;
    for (const [path, page] of PAGES) {
      enter(site, language, path);
      out.set(`${language.path + path}index.html`, render(page()));
    }
  }
  lang.value = LANGUAGES[0].code;
  enter(site, LANGUAGES[0], '', true);
  out.set('404.html', render(<Lost />));
  return out;
}

/** The sheets to print: a board with its rules, and the questions for those who know the game. */
const SHEETS = ['board', 'ask'] as const;
/** Their addresses on the site, and where they are kept here. */
export const boards = () => new Map(SHEETS.flatMap((sheet) => LANGUAGES.flatMap((l) => ['pdf', 'png'].map((kind) => [`${l.path + sheet}.${kind}`, `site/boards/${sheet}-${l.code}.${kind}`]))));

/** The pages that site/boards.mjs makes them from, by the names of their files. */
export function sheets(names: Record<string, string>): Map<string, Page> {
  const site = about(names, { html: 0, apk: null });
  return new Map(
    SHEETS.flatMap((sheet) => LANGUAGES.map((language) => ({ sheet, language }))).map(({ sheet, language }) => {
      enter(site, language, '', true);
      const { how, yours } = language.texts;
      const written = render(
        <html {...spoken(language)}>
          <head>
            <meta charset="utf-8" />
            <title>{(sheet === 'board' ? how : yours).sheet.file}</title>
            <link rel="stylesheet" href={`/${names['site.css']}`} />
            <style dangerouslySetInnerHTML={{ __html: readFileSync(join(root, 'site/sheet.css'), 'utf8') }} />
          </head>
          <body>{sheet === 'board' ? <Sheet /> : <Asking />}</body>
        </html>,
      );
      return [`${sheet}-${language.code}`, written];
    }),
  );
}

/**
 * Tells whether a sheet is still the one that its files were made from. Which words end a line together does not count:
 * that follows the dictionary in Node, and another version of it may know other words.
 */
export const mark = (html: string) => createHash('sha256').update(html.slice(html.indexOf('<style>')).replace(/<span class="(?:tail|word)">|<\/span>/g, '')).digest('hex').slice(0, 12);

/** What search engines read. They look for robots.txt only where a site has a host to itself. */
export function lists() {
  const address = (path: string, l = LANGUAGES[0]) => HOME + l.path + path;
  const others = (path: string) => [...LANGUAGES.map((l) => [l.tag, address(path, l)]), ['x-default', address(path)]].map(([tag, href]) => `<xhtml:link rel="alternate" hreflang="${tag}" href="${href}"/>`).join('');
  const urls = LANGUAGES.flatMap((l) => PAGES.map(([path]) => `<url><loc>${address(path, l)}</loc>${others(path)}</url>`));
  return {
    'sitemap.xml': `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls.join('\n')}\n</urlset>\n`,
    'robots.txt': `User-agent: *\nAllow: /\nSitemap: ${HOME}sitemap.xml\n`,
  };
}

export const size = (file: string) => statSync(file).size;
