import type { ComponentChildren } from 'preact';
import { SOURCE } from '../src/content/credits';
import { locale } from '../src/i18n';
import { LANGUAGES, type Language, type Texts } from './languages';
import pictures from './pictures/pictures.json';
import { RECORDS } from './research';

/** What the build knows and the pages want to know. */
export interface Site {
  /** the address of the site, with a slash at the end */
  home: string;
  /** where the site lies on its server; the page for lost visitors needs it, because it is shown at any address */
  base: string;
  version: string;
  /** the folders of its pages */
  pages: string[];
  /** what a file of ours is called once it is built, by its name in site/ */
  files: Record<string, string>;
  /** bytes of what can be taken home. The Android app is only offered if there is one. */
  html: number;
  apk: number | null;
}

let now: { site: Site; language: Language; path: string; lost: boolean };
/** Pages are written one after the other; this says which one it is now. */
export const enter = (site: Site, language: Language, path: string, lost = false) => (now = { site, language, path, lost });
export const page = () => now;
export const t = (): Texts => now.language.texts;

const REPO = SOURCE;
/** Places outside of the pages themselves, as the texts call them. */
const OUTSIDE: Record<string, string> = {
  source: REPO,
  issues: `${REPO}/issues`,
  tell: `${REPO}/issues/new/choose`,
  research: `${REPO}/blob/main/docs/rules-research.md`,
  licence: `${REPO}/blob/main/LICENSE`,
  android: `${REPO}/blob/main/docs/android.md`,
};

/** From the page that is being written to the root of the site. */
export const up = () => (now.lost ? now.site.base : '../'.repeat((now.language.path + now.path).split('/').length - 1) || './');
/** The address of a page, in this language unless another is asked for. */
export const to = (path: string, language = now.language) => (path.startsWith('#') ? path : up() + language.path + path);
/** The game, opened at one of its own pages. */
export const play = (at = 'game/new') => `${up()}play/#/${at}`;
export function file(name: string) {
  const built = now.site.files[name];
  if (!built) throw new Error(`There is no file ${name}`);
  return up() + built;
}
/** The address of what a text calls so: a place outside, a record of the research (@name), the game, or a page. */
export function lead(where: string) {
  if (!where.startsWith('@')) return OUTSIDE[where] ?? (/^https?:/.test(where) ? where : where.startsWith('play/') ? play(where.slice(5)) : to(where));
  const url = RECORDS[where.slice(1)];
  if (!url) throw new Error(`docs/rules-research.md does not know ${where}`);
  return url;
}

/** Text with links in it, written as [words](where). */
export const say = (text: string): ComponentChildren =>
  text.split(/(\[[^\]]+\]\([^)]+\))/).map((part) => {
    const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part);
    // A link of a few characters is not broken.
    return link ? <a class={link[1].length < 8 ? 'tail' : undefined} href={lead(link[2])}>{link[1]}</a> : part;
  });
/** As the language writes numbers, 5.6 or 5,6, and everywhere with the figures that are on the boards and in the texts. */
export const megabytes = (bytes: number) => new Intl.NumberFormat(locale(), { maximumFractionDigits: 1, numberingSystem: 'latn' }).format(bytes / 1e6);
/** The styles of a language: its fonts, and for Arabic everything the other way round. */
export const styles = ({ script }: Language) => (script ? `site-${script}.css` : 'site.css');
/** What a page says of its language: the styles ask how it is written and never which it is, the program its name in the game. */
export const spoken = ({ tag, id, dense, rtl, script }: Language) => ({ lang: tag, dir: rtl ? ('rtl' as const) : undefined, 'data-lang': id, 'data-words': dense ? 'dense' : 'spaced', 'data-script': script });

// ---- pictures ----

interface Shot {
  size: number[];
  widths: number[];
  sheet?: number[];
  places?: Record<string, { at: number[]; sheet: number[]; frames?: number }>;
}
export type ShotName = keyof typeof pictures;
export const SHOTS = pictures as Record<ShotName, Shot>;
export const srcset = (name: ShotName) => SHOTS[name].widths.map((w) => `${file(`pictures/${name}-${w}.webp`)} ${w}w`).join(', ');

/** A photograph. `sizes` says how wide it is on the page. Phones get another one, if there is one. */
export function Photo({ name, tall, alt, sizes, soon }: { name: ShotName; tall?: ShotName; alt: string; sizes: string; soon?: boolean }) {
  const { size, widths } = SHOTS[name];
  const small = Math.min(...widths);
  const img = <img src={file(`pictures/${name}-${small}.webp`)} srcset={srcset(name)} sizes={sizes} width={size[0]} height={size[1]} alt={alt} loading={soon ? undefined : 'lazy'} decoding="async" />;
  if (!tall) return img;
  const other = SHOTS[tall];
  return (
    <picture>
      <source media="(max-width: 599px)" srcset={srcset(tall)} sizes="100vw" width={other.size[0]} height={other.size[1]} />
      {img}
    </picture>
  );
}

const percent = (v: number) => `${+(v * 100).toFixed(3)}%`;
/** Where the things of a picture lie on it, as rules for elements that have their names as classes. */
export function placing(name: ShotName, scope: string) {
  const { size, sheet, places } = SHOTS[name];
  const [w, h] = size;
  const [sw, sh] = sheet!;
  const rules = Object.entries(places!).map(([thing, { at, sheet: s, frames = 1 }]) => {
    const [x, y, tw, th] = at;
    const over = (all: number, one: number, from: number) => (all === one ? '0' : percent(from / (all - one)));
    // The frames of one thing lie side by side, and are gone through from the first to the last.
    const last = frames > 1 ? `;--x0:${over(sw, tw, s[0])};--x1:${over(sw, tw, s[0] + (frames - 1) * tw)}` : '';
    return `${scope} .${thing}{left:${percent(x / w)};top:${percent(y / h)};width:${percent(tw / w)};height:${percent(th / h)};background-size:${percent(sw / tw)} ${percent(sh / th)};background-position:${over(sw, tw, s[0] + (frames - 1) * tw)} ${over(sh, th, s[1])}${last}}`;
  });
  return `${scope} .thing{background-image:url(${file(`pictures/${name}-things.webp`)})}${rules.join('')}`;
}
/** Where a point of the board is on a picture, by the stone or the mark that lies on it. */
export function placeOf(name: ShotName, thing: string) {
  const { size, places } = SHOTS[name];
  const { at } = places![thing];
  return { left: percent((at[0] + at[2] / 2) / size[0]), top: percent((at[1] + at[3] / 2) / size[1]) };
}
export { LANGUAGES };
