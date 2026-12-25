import { qr } from '../src/net/qr';
import { presetById } from '../src/engine/rules';
import { Drawing, around, pebble } from './board';
import { thai } from './measure';
import { ASKED } from './pages/yours';
import { page, t } from './site';

/** The small board: it fits on a sheet of paper with room for a bottle cap on every point, and a game takes minutes. */
export const SMALL = presetById('wufang')!;

/** A code for a telephone, drawn as squares of one unit. */
function Code({ text }: { text: string }) {
  const rows = qr(text);
  const d = rows.flatMap((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : ''))).join('');
  return (
    <svg class="code" viewBox={`0 0 ${rows.length} ${rows.length}`} aria-hidden="true" shape-rendering="crispEdges">
      <path d={d} />
    </svg>
  );
}

/** A square, or two at once, as they are drawn beside the board. */
function Shape({ cells }: { cells: number[] }) {
  return (
    <Drawing rule={{ cols: 4, rows: 4, palace: 0 }} wide={0.04} step={0.06} pad={0.5}>
      <path class="tie" d={around(cells, 4)} />
      {cells.map((p) => (
        <path d={pebble(p % 4, Math.floor(p / 4), p)} />
      ))}
    </Drawing>
  );
}

/** Points as faint as they may be, for lines that somebody is going to draw. Fifteen are the most that anybody has told us of; every other one gives the usual boards. */
const Dots = ({ count }: { count: number }) => (
  <svg viewBox={`-1 -1 ${count + 1} ${count + 1}`} aria-hidden="true">
    {Array.from({ length: count * count }, (_, i) => (
      <circle cx={i % count} cy={Math.floor(i / count)} r="0.05" />
    ))}
  </svg>
);

/** The questions of the website on paper: boxes to tick, lines to write on, and room for the board. */
export function Asking() {
  const { yours } = t();
  const { sheet } = yours;
  const questions = yours.questions as Record<string, { ask: string; hint: string; answers: string[] }>;
  return (
    <article class="sheet asking">
      <header>
        <b class="earth" lang="zh-CN">丢方</b>
        <div>
          <h1>{sheet.head}</h1>
          <p>{sheet.line}</p>
        </div>
        <small>
          {sheet.when}
          <hr />
        </small>
      </header>
      <div class="fits">
        {Object.values(ASKED)
          .flatMap((group) => Object.keys(group))
          .map((id) => {
            const { ask, hint, answers } = questions[id];
            return (
              <section>
                <h2>{ask}</h2>
                {hint && <small>{hint}</small>}
                {id === 'board' ? (
                  <figure>
                    <Dots count={15} />
                    <figcaption>{sheet.draw}</figcaption>
                  </figure>
                ) : (
                  answers.length > 0 && (
                    <ul>
                      {answers.map((a) => (
                        <li>
                          <span>{a}</span>
                        </li>
                      ))}
                    </ul>
                  )
                )}
                <hr />
                {id === 'more' && <hr />}
              </section>
            );
          })}
      </div>
      <footer>
        <Code text={`${page().site.home + page().language.path}yours/`} />
        <div>
          <b class="d">{sheet.done}</b>
          <p>{sheet.scan}</p>
        </div>
      </footer>
    </article>
  );
}

/** What a shape is worth, below its drawing. The first line ends at the sign in the middle, in Thai at the space, or wherever both are even. */
const Worth = ({ children: said }: { children: string }) => (
  <figcaption>
    <div class="d">
      {/\p{Script=Thai}/u.test(said)
        ? said
            .split(' ')
            .map((part) => thai(part).join('\u2060'))
            .join(' ')
        : said.replace(/ (?=[^:,]*[:,])/g, '\u00a0')}
    </div>
  </figcaption>
);

/** A sheet of A4 to lay on the table: a board large enough to play on, and under it everything one has to know. */
export function Sheet() {
  const { name, how } = t();
  const { sheet } = how;
  const address = page().site.home + page().language.path;
  return (
    <article class="sheet">
      <div class="ground">
        <Drawing rule={SMALL.engine} wide={0.036} step={0.035} pad={0.16} />
      </div>
      <div class="beside">
        <header>
          <b class="earth" lang="zh-CN">丢方</b>
          {!/^\p{Script=Han}+$/u.test(name) && <i class="d">{name}</i>}
          <div class="line d">{sheet.line}</div>
        </header>
        <figure>
          <Shape cells={[5, 6, 9, 10]} />
          <Worth>{sheet.one}</Worth>
        </figure>
        <figure>
          <Shape cells={[4, 5, 6, 8, 9, 10]} />
          <Worth>{sheet.two}</Worth>
        </figure>
      </div>
      <div class="rules">
        <p>{sheet.kit}</p>
        {sheet.rules.map(([title, text]) => (
          <p>
            <b class="d">{title}</b>
            {text}
          </p>
        ))}
      </div>
      <footer>
        <Code text={address} />
        <div>
          <b class="d">{sheet.yours}</b>
          <p>{sheet.scan}</p>
          <small>{address.replace(/^https:..|.$/g, '')}</small>
        </div>
      </footer>
    </article>
  );
}
