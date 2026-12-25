import type { ComponentChildren } from 'preact';
import { lettersOf } from '../src/content/credits';
import { fill, L } from '../src/i18n';
import { Icon } from '../src/ui/icons';
import { inOrder } from './languages';
import { together } from './render';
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
        {css && <style dangerouslySetInnerHTML={{ __html: css }} />}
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
            <a class="cell own-name" href={to(lost ? '' : path, l)} lang={l.tag} dir={l.rtl && 'rtl'} hreflang={l.tag}>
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
  return (
    <footer class="foot" id="menu">
      <div class="wrap">
        {/* on paper, the address stands below */}
        <p class="last d" data-at={(site.home + language.path).replace('https://', '')}>
          {footer.line}
        </p>
        <nav aria-label={menu}>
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

/** About how much room a line of the display face takes, in letters of the usual width: some have half of it, some half as much again. */
const wide = (line: string) => [...line].reduce((sum, c) => sum + (/[\s,.’ifjltI]/.test(c) ? 0.5 : /[mwMWжмфшщыюЖМФШЩЫЮ]/.test(c) ? 1.5 : 1), 0);

/**
 * A name on a strip of its own. Where there is no room for one line it is set in two that come out as even as they can,
 * without a short word such as «из» at the end of the first. The styles know how much room there is, and are told what
 * one line needs.
 */
export function Slip({ on: Tag = 'h3', id, children: name }: { on?: 'b' | 'h2' | 'h3'; id?: string; children: string }) {
  const words = name.split(' ');
  const halves = words.slice(0, -1).flatMap((word, i) => (word.length > 2 ? [[words.slice(0, i + 1), words.slice(i + 1)].map((half) => half.join('\u00a0'))] : []));
  const [even] = halves.sort(([a, b], [c, d]) => Math.abs(a.length - b.length) - Math.abs(c.length - d.length));
  return (
    <Tag class={even ? 'slip two' : 'slip'} id={id} style={even && `--wide:${wide(name)}`}>
      <span class={Tag === 'b' ? 'd' : undefined}>{even ? even.join(' ') : name}</span>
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
    .split(text.includes('|') ? '|' : /(?<=，)/)
    .map((column) => <span>{column.split(/([，、])/).map((part, i) => (i % 2 ? <i class="comma">{part}</i> : part))}</span>);
/** What somebody said, and who. */
export const Quote = ({ text, from }: { text: string; from: string }) => (
  <figure>
    <blockquote class="d">{page().language.dense ? columns(text) : <span>{text}</span>}</blockquote>
    <figcaption>{say(from)}</figcaption>
  </figure>
);

/** The one thing to press in a view, printed in magenta. */
export const Seal = ({ href, children, ...rest }: { href: string; children: ComponentChildren; [name: string]: unknown }) => (
  <a class="seal d" href={href} {...rest}>
    <span>{children}</span>
  </a>
);

export const Arrow = () => (
  <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
    <path d="M4 10.7L19.6 11.3L13.2 5.9L14.6 4.4L22 12L13.4 20.1L12.1 18.7L18.4 12.9L4.6 13.2Z" />
  </svg>
);

/** A link that leads on, with an arrow. */
export const Onward = ({ href, children, ...rest }: { href: string; children: ComponentChildren; [name: string]: unknown }) => (
  <a class="onward d" href={href} {...rest}>
    <span>{together(children)}</span>
    <Arrow />
  </a>
);
