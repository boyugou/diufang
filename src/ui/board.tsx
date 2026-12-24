import type { RuleSpec } from '../engine/rules';

/** On which sides a part of a board was cut off, where its lines go on: left, right, above, below. */
export type Cut = readonly [boolean, boolean, boolean, boolean];
const WHOLE: Cut = [false, false, false, false];

/**
 * The part of a board that is drawn to show some of its points. On a large one a square would be a speck, so there it is
 * the seven by seven points around them, if they fit in.
 */
export function closeUp(rule: RuleSpec, points: number[]) {
  const { cols, rows } = rule;
  const span = (all: number[], n: number) => {
    const [least, most] = [Math.min(...all), Math.max(...all)];
    const long = Math.min(n, 7);
    return { long, from: Math.max(0, Math.min(least - Math.floor((long - 1 - most + least) / 2), n - long)), fits: most - least < long };
  };
  const x = span(points.map((p) => p % cols), cols);
  const y = span(points.map((p) => Math.floor(p / cols)), rows);
  if (Math.max(cols, rows) <= 8 || !x.fits || !y.fits) return { rule, at: (p: number) => p, cut: WHOLE };
  const mid = x.from * 2 + x.long === cols && y.from * 2 + y.long === rows;
  return {
    rule: { ...rule, cols: x.long, rows: y.long, palace: mid ? rule.palace : 0 },
    at: (p: number) => (Math.floor(p / cols) - y.from) * x.long + (p % cols) - x.from,
    cut: [x.from > 0, x.from + x.long < cols, y.from > 0, y.from + y.long < rows] as Cut,
  };
}

/** A small drawing of a board's lines, with stones if wanted. Where it was cut out of a larger one, the lines go on to the edge of the picture. */
export function MiniBoard({ rule, cells, size = 52, cut = WHOLE }: { rule: RuleSpec; cells?: ArrayLike<number>; size?: number; cut?: Cut }) {
  const { cols, rows } = rule;
  const n = Math.max(cols, rows);
  const pad = 0.55;
  const w = cols - 1 + pad * 2;
  const h = rows - 1 + pad * 2;
  const mid = [(cols - 1) / 2, (rows - 1) / 2];
  const lines: string[] = [];
  const [left, right, above, below] = cut.map((off) => (off ? pad : 0));
  for (let c = 0; c < cols; c++) lines.push(`M${c} ${-above}V${rows - 1 + below}`);
  for (let r = 0; r < rows; r++) lines.push(`M${-left} ${r}H${cols - 1 + right}`);
  if (rule.palace) lines.push(`M${mid[0] - 1} ${mid[1] - 1}l2 2m0 -2l-2 2`);
  /** The stones of one side in a single path: with so many of them each one is but a dot or a dash. */
  const all = (side: number, sign: (x: number, y: number) => string) => Array.from(cells ?? [], (c, p) => (c && c % 2 === side ? sign(p % cols, Math.floor(p / cols)) : '')).join('');
  return (
    <svg class="mini" data-fine={n > 8 || undefined} viewBox={`${-pad} ${-pad} ${w} ${h}`} width={size} height={(size * h) / (n - 1 + pad * 2)} aria-hidden="true">
      <path d={lines.join('')} />
      {n > 8 && <path class="a" d={all(1, (x, y) => `M${x} ${y}h0`)} />}
      {n > 8 && <path class="b" d={all(0, (x, y) => `M${x - 0.3} ${y + 0.2}l.6 -.4`)} />}
      {cells &&
        n <= 8 &&
        Array.from(cells, (c, p) => {
          if (!c) return null;
          const x = p % cols;
          const y = Math.floor(p / cols);
          return c % 2 ? <circle key={p} class="a" cx={x} cy={y} r="0.33" /> : <path key={p} class="b" d={`M${x - 0.32} ${y + 0.16}L${x + 0.32} ${y - 0.16}`} />;
        })}
    </svg>
  );
}

/** The same for a shape: its points with stones on them, close enough to be seen. */
export function ShapeBoard({ rule, points, size }: { rule: RuleSpec; points: number[]; size: number }) {
  const near = closeUp(rule, points);
  const filled = points.map(near.at);
  return <MiniBoard rule={near.rule} cut={near.cut} size={size} cells={Array.from({ length: near.rule.cols * near.rule.rows }, (_, p) => +filled.includes(p))} />;
}
