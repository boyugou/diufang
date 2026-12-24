import type { ComponentChildren } from 'preact';
import type { RuleSpec } from '../src/engine/rules';
import type { Cut } from '../src/ui/board';

/** The same numbers every time, or every build would draw every line anew. */
function hand(seed: number) {
  let s = Math.imul(seed + 1, 0x9e3779b1) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 0x100000000;
  };
}
type Point = [x: number, y: number];
const path = (points: Point[]) => `M${points.map(([x, y]) => `${+x.toFixed(3)} ${+y.toFixed(3)}`).join('L')}Z`;

/** Values between -1 and 1 that change gently, with a new direction after so many steps. */
function wave(r: () => number, steps: number) {
  let [from, to] = [0, 0];
  return (i: number) => {
    const k = (i / steps) % 1;
    if (i === 0 || k < 1 / steps) [from, to] = [i === 0 ? r() * 2 - 1 : to, r() * 2 - 1];
    return from + (to - from) * k * k * (3 - 2 * k);
  };
}

/** A line as a stick draws it: never quite straight, here wider and there narrower, with crumbs along its edges. */
function stroke([x0, y0]: Point, [x1, y1]: Point, wide: number, step: number, r: () => number) {
  const long = Math.hypot(x1 - x0, y1 - y0);
  const [dx, dy] = [(x1 - x0) / long, (y1 - y0) / long];
  const n = Math.max(5, Math.round(long / step));
  const sway = wave(r, Math.max(2, 0.7 / step));
  const edges = [0, 0].map(() => wave(r, Math.max(2, 0.17 / step)));
  const [left, right]: [Point[], Point[]] = [[], []];
  for (let i = 0; i <= n; i++) {
    const off = sway(i) * wide * 0.42;
    const end = 0.35 + 0.65 * Math.min(1, (Math.min(i, n - i) * step) / wide);
    const [x, y] = [x0 + dx * long * (i / n) - dy * off, y0 + dy * long * (i / n) + dx * off];
    const [a, b] = edges.map((edge) => (wide / 2) * (1 + 0.26 * edge(i) + 0.24 * (r() - 0.5)) * end);
    left.push([x - dy * a, y + dx * a]);
    right.unshift([x + dy * b, y - dx * b]);
  }
  return path([...left, ...right]);
}

/** The lines of a board, one unit apart. They run a little over their ends, as they do on the ground, and to the edge of the picture where it was cut. */
export function lines({ cols, rows, palace }: Pick<RuleSpec, 'cols' | 'rows' | 'palace'>, wide = 0.05, step = 0.12, cut?: Cut, pad = 0) {
  const r = hand(cols * 31 + rows);
  const over = (side: number) => (cut?.[side] ? pad : 0.05 + 0.09 * r());
  const out: string[] = [];
  for (let c = 0; c < cols; c++) out.push(stroke([c, -over(2)], [c, rows - 1 + over(3)], wide, step, r));
  for (let y = 0; y < rows; y++) out.push(stroke([-over(0), y], [cols - 1 + over(1), y], wide, step, r));
  if (palace) {
    const [x, y] = [(cols - 1) / 2, (rows - 1) / 2];
    out.push(stroke([x - 1, y - 1], [x + 1, y + 1], wide, step, r), stroke([x + 1, y - 1], [x - 1, y + 1], wide, step, r));
  }
  return out.join('');
}

/** A pebble and a twig, each a little different from the last. */
export function pebble(x: number, y: number, seed: number, size = 0.31) {
  const r = hand(seed + 100);
  const [wide, high, turn] = [size * (1 + 0.14 * r()), size * (0.8 + 0.12 * r()), r() * 3];
  const points: Point[] = Array.from({ length: 16 }, (_, i) => {
    const a = (i / 16) * Math.PI * 2;
    const k = 1 + 0.045 * Math.sin(2 * a + seed) + 0.03 * (r() - 0.5);
    const [u, v] = [Math.cos(a) * wide * k, Math.sin(a) * high * k];
    return [x + u * Math.cos(turn) - v * Math.sin(turn), y + u * Math.sin(turn) + v * Math.cos(turn)];
  });
  return path(points);
}
export function twig(x: number, y: number, seed: number, size = 0.36) {
  const r = hand(seed + 300);
  const turn = -0.75 + 0.9 * r();
  const [u, v] = [Math.cos(turn) * size, Math.sin(turn) * size];
  return stroke([x - u, y - v], [x + u, y + v], 0.17, 0.09, r);
}

/** A thread around the points of a shape. */
export function around(cells: number[], cols: number, off = 0.44) {
  const at = cells.map((p): Point => [p % cols, Math.floor(p / cols)]);
  const [xs, ys] = [at.map((p) => p[0]), at.map((p) => p[1])];
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const slant = [xs, ys].every((all) => new Set(all).size === at.length);
  if (!slant) {
    const c = 0.3;
    const [l, t, w, h] = [x0 - off, y0 - off, x1 - x0 + 2 * off, y1 - y0 + 2 * off];
    return `M${l + c} ${t}h${w - 2 * c}q${c} 0 ${c} ${c}v${h - 2 * c}q0 ${c} ${-c} ${c}h${-(w - 2 * c)}q${-c} 0 ${-c} ${-c}v${-(h - 2 * c)}q0 ${-c} ${c} ${-c}z`;
  }
  // A slanting line: from its first point to its last, and back on the other side.
  const [a, b] = [at[0], at[at.length - 1]];
  const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const [ux, uy] = [((b[0] - a[0]) / long) * off, ((b[1] - a[1]) / long) * off];
  const p = (x: number, y: number) => `${+x.toFixed(3)} ${+y.toFixed(3)}`;
  return `M${p(a[0] + uy, a[1] - ux)}L${p(b[0] + uy, b[1] - ux)}A${off} ${off} 0 0 1 ${p(b[0] - uy, b[1] + ux)}L${p(a[0] - uy, a[1] + ux)}A${off} ${off} 0 0 1 ${p(a[0] + uy, a[1] - ux)}Z`;
}

/** A board with whatever stands on it, or a part that was `cut` out of one. The drawing has no size of its own; the style sheet gives it one. */
export function Drawing({ rule, wide, step, children, label, pad = 0.6, cut }: { rule: Pick<RuleSpec, 'cols' | 'rows' | 'palace'>; wide?: number; step?: number; children?: ComponentChildren; label?: string; pad?: number; cut?: Cut }) {
  const { cols, rows } = rule;
  return (
    <svg class="drawing" viewBox={`${-pad} ${-pad} ${cols - 1 + 2 * pad} ${rows - 1 + 2 * pad}`} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : 'true'}>
      <path d={lines(rule, wide, step, cut, pad)} />
      {children}
    </svg>
  );
}
