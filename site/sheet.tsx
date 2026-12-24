import { qr } from '../src/net/qr';
import { presetById } from '../src/engine/rules';
import { Drawing, around, pebble } from './board';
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
          <b lang="zh-CN">丢方</b>
          {name !== '丢方' && <i class="d">{name}</i>}
          <p class="d">{sheet.line}</p>
        </header>
        <figure>
          <Shape cells={[5, 6, 9, 10]} />
          <figcaption class="d">{sheet.one}</figcaption>
        </figure>
        <figure>
          <Shape cells={[4, 5, 6, 8, 9, 10]} />
          <figcaption class="d">{sheet.two}</figcaption>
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
