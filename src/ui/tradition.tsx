import { effect } from '@preact/signals';
import { useEffect, useState } from 'preact/hooks';
import { BEGIN, CALLED, columns, DIG, EVENING, LEAD, MISSING, recorded, SOURCES, VOICES, type Saying, type Trace } from '../content/tradition';
import { depart, visit } from '../game/past';
import { takeBoard } from '../game/world';
import { dense, L, lang, tr } from '../i18n';
import { useView } from './app';
import { Chapter, Chapters, useReading } from './book';
import { useCard } from './card';
import { useEscape } from './keys';
import { Cell, IconCell, Scroll, SealLink } from './kit';
import { back, go, later, route } from './route';
import './rules.css';
import { yours } from './tell';
import './tradition.css';

/** The page that was here before stays for a moment. */
const ARRIVE = 330;
/** ms until the eye has come to rest */
const REST = 420;

/** Where the pebble hangs in the shaft, and what is beside it is being read. The same number stands in tradition.css. */
const LINE = 0.36;

/**
 * Where the game comes from: down through the years, what it is called, what people say, and what is missing.
 * What the record tells that is being read lies on the ground: its board, its pieces, its place.
 */
export function StoryPage() {
  useView('game');
  useEscape(back);
  useCard('story', undefined, L('丢方的来历', 'Where Diufang comes from'));
  const { at, jump, page } = useReading<string>('top', LINE);
  const [part, item = ''] = at.split(':');
  const [ours, setOurs] = useState(false);
  useEffect(() => later('story', () => setOurs(takeBoard()), ARRIVE), []);
  useEffect(() => (ours ? later('story', () => visit(item), REST) : undefined), [ours, item]);
  // Before the next page asks who is at the board.
  useEffect(() => effect(() => void (route.value.page !== 'story' && depart())), []);

  const parts: [string, string][] = [
    ['dig', L('往下挖', 'Digging')],
    ['names', L('叫法', 'Names')],
    ['voices', L('原话', 'Voices')],
    ['missing', L('还差啥', 'Missing')],
  ];
  return (
    <section class="panel plaque rules read past" aria-label={L('来历', 'Origins')} data-inset="right">
      <header>
        <h1>{L('来历', 'Origins')}</h1>
        <IconCell icon="close" label={L('关上', 'Close')} onClick={back} />
      </header>
      <Chapters parts={parts} at={part === 'top' ? 'dig' : part} onJump={jump} />
      <Scroll class="book" {...page} tabIndex={0} role="region" aria-label={L('来历', 'Origins')}>
        <div class="lead">
          <p>{tr(BEGIN)}</p>
          <small>{tr(LEAD)}</small>
        </div>
        <Chapter part="dig" title={tr(DIG.title)}>
          <p>{tr(DIG.lead)}</p>
          <div class="shaft">
            <div class="ride" aria-hidden="true">
              <i class="pebble" />
            </div>
            <ol>
              {DIG.layers.map((l, i) => (
                <Layer key={l.id} {...l} ink={1 - i * 0.07} />
              ))}
            </ol>
            <h3 class="then" data-part="dig:legends">
              {tr(DIG.then)}
            </h3>
            <ol class="legends">
              {DIG.legends.map((l) => (
                // One after the other they are read over the same bare ground.
                <Layer key={l.id} {...l} id="legends" ink={0.42} />
              ))}
            </ol>
            <p>{linked(tr(DIG.rest))}</p>
            <p class="end">{tr(DIG.end)}</p>
          </div>
        </Chapter>
        <Chapter part="names" title={tr(CALLED.title)}>
          <p>{tr(CALLED.lead)}</p>
          <p>{tr(CALLED.reach)}</p>
          {CALLED.lands.map(({ land, names }) => (
            <section class="land" key={land.en}>
              <h3>{tr(land)}</h3>
              <ul class="aliases">
                {names.map(({ name, sound, where }) => {
                  const [written, tag] = recorded(name);
                  return (
                    <li key={name}>
                      <b lang={tag}>{written}</b>
                      <small>
                        {lang.value !== 'zh' && <i>{sound}</i>}
                        {tr(where)}
                      </small>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </Chapter>
        <Chapter part="voices" title={L('原话', 'Voices')}>
          <p>{L('书上没几行，人嘴里有的是。报上、书上、博客里怎么写的，就怎么抄。', 'The books have only a few lines, the people have a lot to say. Copied as it stands in newspapers, books and blogs. The translation is ours.')}</p>
          {VOICES.map(({ title, quotes }) => (
            <section class="voices" key={title.en}>
              <h3>
                <span>{tr(title)}</span>
              </h3>
              {quotes.map((q) => (
                <Quote key={q.text.en} {...q} />
              ))}
            </section>
          ))}
          <section class="voices last">
            <Quote {...EVENING} />
          </section>
        </Chapter>
        <Chapter part="missing" title={L('还差啥', 'What is missing')}>
          <p>{L('有的书我们没见着，有的事书上没说全。哪一条你晓得，给我们说一声。', 'Some books we have not seen, and some things the books leave out. If you know about any of these, tell us.')}</p>
          <ul class="wanted">
            {MISSING.map(({ id, what, text }) => (
              <li key={id} data-part={`missing:${id}`}>
                <h3>{tr(what)}</h3>
                <p>{linked(tr(text))}</p>
              </li>
            ))}
          </ul>
        </Chapter>
      </Scroll>
      <footer>
        <SealLink href={yours()}>{L('说给我们听', 'Tell us')}</SealLink>
        <Cell onClick={() => go('rules')}>{L('各地规矩', 'Local rules')}</Cell>
      </footer>
    </section>
  );
}

/** The figures of a year stand out, whatever a language writes around them. */
const large = (when: string) => when.split(/(\d+(?:–\d+)?)/).map((part, i) => (i % 2 ? <b key={i}>{part}</b> : part));

/** `ink` is what is left of it: the deeper, the less there is to go by. */
const Layer = ({ id, when, where, text, from, ink }: Trace & { ink: number }) => (
  <li data-part={`dig:${id}`}>
    <h3>
      <span style={{ opacity: ink.toFixed(2) }}>{large(tr(when))}</span> <span>{tr(where)}</span>
    </h3>
    <p>{linked(tr(text))}</p>
    <small>{linked(tr(from))}</small>
  </li>
);

/**
 * What was said. Where words have no spaces between them it stands upright. Such writing has quotation marks of its own,
 * and in Chinese its commas stand at the upper right, which our font does not know.
 */
function Quote({ text, from }: Saying) {
  const said = tr(text);
  const upright = () => columns(said.replace(/“/g, '『').replace(/”/g, '』'));
  return (
    <figure>
      <blockquote>
        {dense() ? upright().map((column) => <span key={column}>{column.split(/([，、])/).map((c, i) => (i % 2 ? <i key={i}>{c}</i> : c))}</span>) : L('“{text}”', '“{text}”', { text: said })}
      </blockquote>
      <figcaption>{linked(tr(from))}</figcaption>
    </figure>
  );
}

/** Turns `[words](@name)` into a link to the source of that name. */
const linked = (text: string) =>
  text.split(/(\[[^\]]+\]\(@\w+\))/).map((part, i) => {
    const [, words, name] = /^\[([^\]]+)\]\(@(\w+)\)$/.exec(part) ?? [];
    if (!name) return part;
    return (
      <a key={i} href={SOURCES[name]} target="_blank" rel="noopener noreferrer">
        {words}
      </a>
    );
  });
