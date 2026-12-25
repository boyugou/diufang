import type { ComponentChildren } from 'preact';
import { lettersOf } from '../src/content/credits';
import { fill, L } from '../src/i18n';
import { Icon } from '../src/ui/icons';
import { inOrder } from './languages';
import { longest, thai, widthOf, widthOfName } from './measure';
import { close, lengthOf, together } from './render';
import { LANGUAGES, Photo, file, page, play, say, spoken, styles, t, to, up, type ShotName } from './site';

/** The pages that the menu names, in its order. */
const MENU = [
  ['how/', 'how'],
  ['rules/', 'rules'],
  ['story/', 'story'],
  ['yours/', 'yours'],
] as const;

interface Head {
  title: string;
  about: string;
  /** over a photograph that reaches to the top of the window */
  open?: boolean;
  /** fonts and pictures the first look needs */
  early?: ComponentChildren;
  /** what search engines may want to know, as JSON-LD */
  data?: Record<string, unknown>;
  css?: string;
  children: ComponentChildren;
}

/** How much room a text takes in one line of the display face, in the size it is written in. `apart` is what the styles put between its letters. */
export const wide = (text: string, apart = 0) => widthOf(text, 'display', page().language.script) + apart * [...text].length;
/** And how much its longest piece that no line can part. */
export const unbroken = (text: string) => longest(close(text, page().language.tag), page().language.script);

/**
 * From which width of a window on the four pages have room beside each other at the top, and the name of the language
 * beside its sign. All sizes are those of .strip in site.css. Some browsers count the bar for scrolling as well.
 */
function strip(): string {
  const { language, path } = page();
  const cell = (text: string, size: number, around: number) => wide(text, 0.03) * size + around;
  const name = widthOfName(language.name);
  const all = 52 + 88 + 24 + 12 + MENU.reduce((sum, [, id]) => sum + cell(t().pages[id], 18.5, 28), 0) + 57 + name * 17 + 17;
  const named = 28 + (path ? 90 : 0) + 9 + cell(t().menu, 17.5, 22) + 51 + name * 16;
  return [
    all > 900 && `@media (min-width:900px) and (max-width:${Math.ceil(all) - 1}px){.strip .wide{display:none}.strip .narrow{display:inline-flex}}`,
    named > 280 && `@media (max-width:${Math.ceil(named) - 1}px){.strip b{display:none}}`,
  ]
    .filter(Boolean)
    .join('');
}

/** What every page says of itself, whatever it is about. */
export const Common = () => (
  <>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    {/* Some browsers darken a page by themselves. The writing would turn white, and the paper, being a picture, stay as it is. */}
    <meta name="color-scheme" content="only light" />
    <meta name="format-detection" content="telephone=no" />
    <link rel="icon" type="image/svg+xml" href={`${up()}play/icons/favicon.svg`} />
    <link rel="icon" type="image/png" sizes="32x32" href={`${up()}play/icons/favicon-32.png`} />
    <link rel="apple-touch-icon" href={`${up()}play/icons/icon-180.png`} />
    <script dangerouslySetInnerHTML={{ __html: "document.documentElement.classList.add('js')" }} />
    <script type="module" src={file('client.js')} />
  </>
);

/** A page of the site with everything around it. */
export function Shell({ title, about, open, early, data, css, children }: Head) {
  const { site, language, path } = page();
  const address = (l = language) => site.home + l.path + path;
  /** For those who read none of the languages: most of them know some English. */
  const others = LANGUAGES.find((l) => l.id === 'en')!;
  const own = strip() + (css ?? '');
  return (
    <html {...spoken(language)}>
      <head>
        <Common />
        <title>{title}</title>
        <meta name="description" content={about} />
        <meta name="theme-color" content={open ? '#8d7455' : '#15120f'} />
        <link rel="canonical" href={address()} />
        {LANGUAGES.map((l) => (
          <link rel="alternate" hreflang={l.readers} href={address(l)} />
        ))}
        <link rel="alternate" hreflang="x-default" href={address(others)} />
        <meta property="og:type" content="website" />
        <meta property="og:site_name" content={LANGUAGES[0].texts.name} />
        <meta property="og:locale" content={language.locale} />
        <meta property="og:title" content={title} />
        <meta property="og:description" content={about} />
        <meta property="og:url" content={address()} />
        <meta property="og:image" content={`${site.home + language.path}card.jpg`} />
        <meta property="og:image:width" content="1200" />
        <meta property="og:image:height" content="630" />
        <meta name="twitter:card" content="summary_large_image" />
        {early}
        <link rel="stylesheet" href={file(styles(language))} />
        {own && <style dangerouslySetInnerHTML={{ __html: own }} />}
        {data && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }} />}
      </head>
      <body>
        {/* WeChat takes the first picture of a page that is large enough for its card. */}
        <div class="card" aria-hidden="true">
          <img src={file('pictures/card.jpg')} width="320" height="320" alt="" />
        </div>
        <a class="skip" href="#text">
          {t().skip}
        </a>
        <header class={open ? 'top open' : 'top'}>
          {path ? <Home /> : null}
          <div class="plaque strip">
            <nav aria-label={t().menu}>
              {MENU.map(([where, name]) => (
                <a class="cell wide d" href={to(where)} aria-current={path === where ? 'page' : path.startsWith(where) ? 'true' : undefined}>
                  <span>{t().pages[name]}</span>
                </a>
              ))}
              <a class="cell narrow d" href="#menu">
                <span>{t().menu}</span>
              </a>
            </nav>
            <Tongues />
          </div>
        </header>
        <main id="text" tabindex={-1}>
          {children}
        </main>
        <Foot />
      </body>
    </html>
  );
}

export const Home = () => (
  <a class="plaque home" href={to('')} aria-label={t().name}>
    <span class="earth">丢方</span>
  </a>
);

/** This page in all its languages, each by its own name and in its own letters. */
function Languages() {
  const { language, path, lost } = page();
  return (
    <>
      {inOrder(LANGUAGES).map((l) => (
        <li>
          {l === language && !lost ? (
            <span class="cell own-name" aria-current="true" lang={l.tag}>
              {l.name}
            </span>
          ) : (
            <a class="cell own-name" href={to(lost ? '' : path, l)} lang={l.tag} hreflang={l.tag}>
              {l.name}
            </a>
          )}
        </li>
      ))}
    </>
  );
}
/** The way to another language. It opens without a program, and says in every one that it is the one for languages. */
export function Tongues() {
  const { language, lost } = page();
  const all = LANGUAGES.length;
  return (
    <details class="tongues">
      <summary class="cell" aria-label={lost ? '语言 / Language' : `${L('语言', 'Language')}: ${language.name}`}>
        <span>
          <Icon name="tongues" size={22} />
          {!lost && <b class="own-name">{language.name}</b>}
        </span>
      </summary>
      <ul class="plaque" style={Object.fromEntries([2, 3, 4, 5].map((columns) => [`--in-${columns}`, Math.ceil(all / columns)]))}>
        <Languages />
      </ul>
    </details>
  );
}

/** All of them are under the SIL Open Font License. */
const FONTS = ['ZCOOL XiaoWei', 'Ma Shan Zheng', 'Noto Sans SC'];
function Foot() {
  const { site, language, path } = page();
  const { footer, pages, play: start, menu } = t();
  const names = [t().name, ...MENU.map(([, name]) => pages[name]), pages.take, start].map((name) => wide(name));
  return (
    <footer class="foot" id="menu">
      <div class="wrap">
        {/* on paper, the address stands below */}
        <p class="last d" data-at={(site.home + language.path).replace('https://', '')}>
          {footer.line}
        </p>
        <nav aria-label={menu} style={`--sum:${names.reduce((a, b) => a + b).toFixed(1)};--widest:${Math.max(...names).toFixed(1)}`}>
          <a class="d" href={to('')}>
            {t().name}
          </a>
          {MENU.map(([where, name]) => (
            <a class="d" href={to(where)}>
              {pages[name]}
            </a>
          ))}
          <a class="d" href={path ? `${to('')}#take` : '#take'}>
            {pages.take}
          </a>
          <a class="d" href={play()} data-play>
            {start}
          </a>
        </nav>
        <div class="small">
          <p>{say(footer.tell)}</p>
          <p>{say(fill(footer.source, { fonts: [...FONTS, ...lettersOf([language.id])] }, language.id))}</p>
          <p>{footer.pictures}</p>
        </div>
        <ul id="languages">
          <Languages />
        </ul>
      </div>
    </footer>
  );
}

/** How an inner page begins: a photograph of its own ground, the title on a rubbing that lies over its edge, and what is said first. */
export function Opening({ name, alt, title, children }: { name: 'brick' | 'slate' | 'snow' | 'lamp'; alt: string; title: string; children: ComponentChildren }) {
  return (
    <section class="opening">
      <Photo name={`${name}-wide` as ShotName} tall={`${name}-tall` as ShotName} alt={alt} sizes="100vw" soon />
      <div class="under wrap">
        <div class={title.length > 3 ? 'plaque long' : 'plaque'}>
          <h1>{title}</h1>
        </div>
        <div class="begin">{children}</div>
      </div>
    </section>
  );
}

/**
 * A name in two lines that come out as even as they can, without a short word such as «из» at the end of the first; none
 * if it is a single word. One without spaces is divided at its hyphen, or between two words of Thai. What stands between
 * the lines comes last.
 */
export function halves(name: string): [first: string, second: string, between: string] | undefined {
  const [words, within, between] = name.includes(' ') ? [name.split(' '), '\u00a0', ' '] : /\p{Script=Thai}/u.test(name) ? [thai(name), '\u2060', '\u200b'] : [name.split(/(?<=-)(?!\u2060)/), '', ''];
  const half = (some: string[]) => some.join(within).replace(/-(?=\p{L})/gu, '-\u2060');
  const all = words.slice(0, -1).flatMap((word, i): [string, string, string][] => (lengthOf(word) > 2 ? [[half(words.slice(0, i + 1)), half(words.slice(i + 1)), between]] : []));
  const uneven = ([a, b]: string[]) => Math.abs(wide(a) - wide(b));
  return all.sort((a, b) => uneven(a) - uneven(b))[0];
}
/** How wide a slip is at least. */
export const least = (name: string) => Math.max(...(halves(name)?.slice(0, 2) ?? [name]).map(unbroken));
/**
 * A name on a strip of its own. Where there is no room for one line it is set in two. The styles know how much room
 * there is, and are told what one line needs.
 */
export function Slip({ on: Tag = 'h3', id, children: name }: { on?: 'b' | 'h2' | 'h3'; id?: string; children: string }) {
  const even = halves(name);
  return (
    <Tag class={even ? 'slip two' : 'slip'} id={id} style={even && `--wide:${wide(name, 0.02).toFixed(1)}`}>
      <span class={Tag === 'b' ? 'd' : undefined}>{even ? even[0] + even[2] + even[1] : name}</span>
    </Tag>
  );
}

/** A sheet of A4, to be printed or kept as a picture. */
export const Printed = ({ name, words }: { name: 'board' | 'ask'; words: Record<'title' | 'lead' | 'link' | 'save' | 'file' | 'picture', string> }) => (
  <section class="black printed" id="sheet">
    <div class="wrap">
      <div class="lead">
        <h2 class="big">{words.title}</h2>
        <div>
          <p>{words.lead}</p>
          <p class="press">
            <a class="plaque cell d" href={to(`${name}.pdf`)} download={`${words.file}.pdf`}>
              {words.link}
            </a>
          </p>
          <small>{words.save}</small>
        </div>
      </div>
      <img class="preview" src={to(`${name}.png`)} width="1588" height="2246" alt={words.picture} loading="lazy" decoding="async" />
    </div>
  </section>
);

/**
 * Chinese is quoted upright, in columns that end with a comma or, if the text has any, where there is a |. Upright
 * writing has quotation marks of its own, and its commas stand at the upper right.
 */
const columns = (text: string) =>
  text
    .replace(/“/g, '『')
    .replace(/”/g, '』')
    .split(text.includes('|') ? '|' : /(?<=，)/);
const Upright = ({ text }: { text: string }) => <span>{text.split(/([，、])/).map((part, i) => (i % 2 ? <i class="comma">{part}</i> : part))}</span>;
/** What somebody said, and who. */
export const Quote = ({ text, from }: { text: string; from: string }) => (
  <figure>
    <blockquote class="d">{page().language.dense ? columns(text).map((column) => <Upright text={column} />) : <span>{text}</span>}</blockquote>
    <figcaption>{say(from)}</figcaption>
  </figure>
);
/** Several of them beside each other. Upright ones know how many columns have to find room. */
export const Quotes = ({ of }: { of: { text: string; from: string }[] }) => (
  <div class="quotes" style={page().language.dense ? `--columns:${of.flatMap((q) => columns(q.text)).length}` : undefined}>
    {of.map((q) => (
      <Quote {...q} />
    ))}
  </div>
);

/** The one thing to press in a view, printed in magenta. */
export const Seal = ({ href, children, ...rest }: { href: string; children: ComponentChildren; [name: string]: unknown }) => (
  <a class="seal d" href={href} {...rest}>
    <span>{children}</span>
  </a>
);

/**
 * The end of a page: the one thing to do now, and on both sides of it where else one may go. In windows of no great
 * width it stands below them where a language has no short words for it.
 */
export function Now({ seal, title, children: [before, now, after] }: { seal: string; title: string; children: ComponentChildren[] }) {
  const { dense } = page().language;
  const long = wide(seal, dense ? 0.14 : 0.02);
  // What is left at its sides in the narrowest window with three columns, see .now in site.css.
  const beside = (786 - 80 - 76 - long * 32) / 2;
  return (
    <section class={beside < 200 || (!dense && unbroken(title) * 27 > beside) ? 'now low wrap' : 'now wrap'} style={`--seal:${long.toFixed(1)}`}>
      {before}
      {now}
      {after}
    </section>
  );
}

/** Where one goes on: to the right, or the way the language runs. */
export const Arrow = () => (
  <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
    <path transform={page().language.rtl && 'matrix(-1 0 0 1 24 0)'} d="M4 10.7L19.6 11.3L13.2 5.9L14.6 4.4L22 12L13.4 20.1L12.1 18.7L18.4 12.9L4.6 13.2Z" />
  </svg>
);

/** A link that leads on, with an arrow. */
export const Onward = ({ href, children, ...rest }: { href: string; children: ComponentChildren; [name: string]: unknown }) => (
  <a class="onward d" href={href} {...rest}>
    <span>{together(children)}</span>
    <Arrow />
  </a>
);
