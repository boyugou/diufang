import { NAMES, recorded } from '../../src/content/tradition';
import { lang, tr } from '../../src/i18n';
import { SPOKEN } from '../languages';
import { widthOf } from '../measure';
import { Onward, Quotes, Seal, Shell, Slip } from '../parts';
import { LANGUAGES, Photo, SHOTS, file, megabytes, page, placeOf, placing, play, say, srcset, t, to, up } from '../site';

/** Which photograph of the ground fits a window: how wide it may be for its height. */
const HEROES = [
  ['hero-tall', '(max-aspect-ratio: 3/5)'],
  ['hero-middle', '(min-aspect-ratio: 3/5) and (max-aspect-ratio: 1/1)'],
  ['hero-wide', '(min-aspect-ratio: 1/1)'],
] as const;

export function Front() {
  const { site } = page();
  const { front } = t();
  return (
    <Shell
      title={front.title}
      about={front.about}
      open
      css={[...HEROES.map(([name, media]) => `@media ${media}{${placing(name, '.scene')}}`), placing('try', '.board')].join('')}
      data={{
        '@context': 'https://schema.org',
        '@type': 'WebApplication',
        name: '丢方',
        alternateName: [...new Set(LANGUAGES.map((l) => l.texts.name.replace('\u00a0', ' ')))].slice(1),
        description: front.about,
        applicationCategory: 'GameApplication',
        operatingSystem: 'Any',
        browserRequirements: 'WebAssembly, WebGL',
        inLanguage: SPOKEN.map((l) => l.tag),
        isAccessibleForFree: true,
        offers: { '@type': 'Offer', price: 0, priceCurrency: 'CNY' },
        url: `${site.home}play/`,
      }}
    >
      <Hero />
      <How />
      <Story />
      <Places />
      <Take />
      <Yours />
    </Shell>
  );
}

/** What comes down on the ground while the page opens: four stones that make a square, and the twig that it takes. */
const Things = () => (
  <>
    {['first-shadow', 'second-shadow', 'third-shadow', 'taken-shadow', 'ring', 'first', 'second', 'third', 'taken', 'thread'].map((x) => (
      <i class={`thing ${x}`} />
    ))}
  </>
);
function Hero() {
  const { front, name, play: start, resume } = t();
  return (
    <section class="hero">
      <div class="scene" role="img" aria-label={front.picture}>
        <div class="layers">
          <picture>
            {HEROES.slice(0, 2).map(([name, media]) => (
              <source media={media} srcset={srcset(name)} width={SHOTS[name].size[0]} height={SHOTS[name].size[1]} />
            ))}
            <img src={file('pictures/hero-wide-1600.webp')} srcset={srcset('hero-wide')} sizes="max(100vw, 190vh)" width={SHOTS['hero-wide'].size[0]} height={SHOTS['hero-wide'].size[1]} alt="" />
          </picture>
          <Things />
        </div>
      </div>
      <div class="plaque stele">
        <h1 class="d">{name}</h1>
        <a class="cell first d" href={play()} data-play data-resume={resume}>
          <span>{start}</span>
        </a>
        <a class="cell d" href="#how">
          <span>{front.see}</span>
        </a>
        <p class="colophon d">
          {front.lines.map((l) => (
            <span>{l}</span>
          ))}
        </p>
      </div>
    </section>
  );
}

function How() {
  const { how } = t().front;
  const step = (name: 'place' | 'exchange' | 'move' | 'end', sizes: string) => (
    <figure class={`step ${name}`}>
      <div class="shot">
        <Photo name={name} alt={how[name].picture} sizes={sizes} />
        <Slip>{how[name].title}</Slip>
      </div>
      <figcaption>{how[name].text}</figcaption>
    </figure>
  );
  return (
    <section class="how wrap" id="how">
      <div class="lead">
        <h2 class="big">{how.title}</h2>
        <p>{how.lead}</p>
      </div>
      {step('place', '(min-width: 900px) 46vw, 100vw')}
      <figure class="step form">
        <Try />
        <figcaption>{how.form.text}</figcaption>
      </figure>
      {step('exchange', '(min-width: 900px) 30vw, 100vw')}
      {step('move', '(min-width: 900px) 30vw, 100vw')}
      {step('end', '(min-width: 900px) 30vw, 100vw')}
      <p class="more">
        <Onward href={to('how/')}>{how.more}</Onward>
      </p>
    </section>
  );
}

/** The three that may be taken, by their points. */
const TWIGS = [6, 13, 22];
/** A board to be touched: the stone that closes a square, and the twig it takes. */
function Try() {
  const { form } = t().front.how;
  const at = (thing: string) => placeOf('try', thing);
  return (
    <div class="try" data-step="1">
      <div class="board">
        <Photo name="try" alt={form.picture} sizes="(min-width: 900px) 56vw, 100vw" />
        <Slip>{form.title}</Slip>
        <i class="thing light" />
        {TWIGS.map((p) => (
          <i class={`thing twig-${p}-shadow`} />
        ))}
        {TWIGS.map((p) => (
          <i class={`thing new mark ring-${p}`} />
        ))}
        {TWIGS.map((p) => (
          <i class={`thing twig-${p}`} />
        ))}
        <i class="thing new stone-shadow" />
        <i class="thing new stone" />
        <i class="thing new thread" />
        <button type="button" class="spot corner" style={at('stone')} aria-label={form.corner} hidden />
        {TWIGS.map((p) => (
          <button type="button" class="spot twig" style={at(`ring-${p}`)} data-twig={p} aria-label={form.twig} hidden />
        ))}
      </div>
      <div class="plaque says" aria-live="polite" hidden>
        <p data-say="0">{form.first}</p>
        <p data-say="1">{form.then}</p>
        <p data-say="2">{form.done}</p>
        <button type="button" class="cell again d">
          {form.again}
        </button>
      </div>
    </div>
  );
}

function Story() {
  const { story } = t().front;
  return (
    <section class="black story">
      <div class="wrap">
        <div class="lead">
          <h2 class="big">{story.title}</h2>
          <p>{story.lead}</p>
        </div>
        <Quotes of={story.quotes} />
        <p class="more">
          <Onward href={to('story/')}>{story.more}</Onward>
        </p>
      </div>
    </section>
  );
}

function Places() {
  const { front } = t();
  const where = NAMES.map((n) => tr(n.where).split(/[、،,] ?/));
  /** Whether seven of them fit in a row, by the longest word below them. */
  const few = Math.max(...where.flat(2).flatMap((w) => w.split(' ')).map((word) => widthOf(word, 'sans', page().language.script))) > 5.4;
  return (
    <section class="places wrap">
      <div class="lead">
        <h2 class="big">{front.rules.title}</h2>
        <p>{front.rules.lead}</p>
      </div>
      <ul class={few ? 'names few' : 'names'}>
        {NAMES.map(({ name, sound }, i) => {
          const [written, tag] = recorded(name);
          return (
            <li>
              <b class="slip d" lang={tag}>
                <span>{written}</span>
              </b>
              {lang.value !== 'zh' && <i>{sound}</i>}
              {where[i].map((w) => (
                <span>{w}</span>
              ))}
            </li>
          );
        })}
      </ul>
      <p class="more">
        <Onward href={to('rules/')}>{front.rules.more}</Onward>
      </p>
    </section>
  );
}

/** The languages of the game in which there are no pages here. */
const MORE = SPOKEN.filter((l) => !LANGUAGES.some(({ id }) => id === l.id));
/** A file is saved under the name that stands on its button, wherever a language has it there. */
const saved = (button: string) => ({ download: /[^\s\u2060]+\.(?:html|apk)/.exec(button)![0] });

function Take() {
  const { site } = page();
  const { take } = t().front;
  const rows = [
    { ...take.web, href: play(), more: { 'data-play': true } },
    { ...take.file, text: take.file.text.replace('{size}', megabytes(site.html)), href: file('diufang.html'), more: saved(take.file.link) },
    site.apk ? { ...take.apk, text: take.apk.text.replace('{size}', megabytes(site.apk)), href: file('diufang.apk'), more: saved(take.apk.link) } : take.android,
    take.apple,
    { ...take.mac, href: 'https://github.com/boyugou/diufang/releases/download/v1.1.0/diufang.dmg' },
    { ...take.paper, href: to('how/#sheet'), more: {} },
  ] as { title: string; text: string; tongues?: string; link?: string; href?: string; more?: Record<string, unknown> }[];
  return (
    <section class="take wrap" id="take">
      <div class="lead">
        <h2 class="big">{take.title}</h2>
        <p>{take.lead}</p>
      </div>
      <ul class="ledger">
        {rows.map(({ title, text, tongues, link, href, more }) => (
          <li>
            <h3>{title}</h3>
            <div>
              <p>{say(text)}</p>
              {tongues && MORE.length > 0 && (
                <p class="speech">
                  <span>{tongues}</span>
                  {MORE.map(({ id, name, tag }) => (
                    <a class="own-name" href={`${up()}play/`} lang={tag} data-tongue={id}>
                      {name}
                    </a>
                  ))}
                </p>
              )}
            </div>
            {href && (
              <a class="plaque cell d" href={href} {...more}>
                {link}
              </a>
            )}
          </li>
        ))}
      </ul>
      <p class="note">{take.wechat}</p>
    </section>
  );
}

function Yours() {
  const { yours } = t().front;
  return (
    <section class="night">
      <Photo name="lamp-wide" tall="lamp-tall" alt={yours.picture} sizes="100vw" />
      <div class="plaque ask">
        <h2>{yours.title}</h2>
        <p>{yours.text}</p>
        <Seal href={to('yours/')}>{yours.link}</Seal>
      </div>
    </section>
  );
}

/** What a chat shows for a link to the site: this page as it looks once the stones have come down, with letters that can be read in a small picture. */
export function Card() {
  const { name, front } = t();
  const { dense } = page().language;
  return (
    <div class="link">
      <style dangerouslySetInnerHTML={{ __html: placing('hero-wide', '.link') }} />
      <div class="layers">
        <img src={file('pictures/hero-wide-2560.webp')} alt="" />
        <Things />
      </div>
      <div class="plaque">
        <div class="words d">
          {!dense && <h1>{name}</h1>}
          {(dense ? front.lines : front.lines.slice(0, 1)).map((l) => (
            <p>{l}</p>
          ))}
        </div>
      </div>
    </div>
  );
}
