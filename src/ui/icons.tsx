// Icons cut like the strokes of a stele inscription: every line starts with the slanted,
// heavier bite of the chisel and thins out. Each is a list of strokes on a 24 grid.

type P = [x: number, y: number];

/** The outline of one chiselled stroke through `pts`, `a` wide at the start and `b` at the end. */
function cut(pts: P[], a = 2.7, b = 1.7): string {
  const n = pts.length;
  const left: P[] = [];
  const right: P[] = [];
  let run = 0;
  const lengths = pts.map((p, i) => (i ? (run += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1])) : 0));
  pts.forEach((p, i) => {
    const q0 = pts[Math.max(0, i - 1)];
    const q1 = pts[Math.min(n - 1, i + 1)];
    let dx = q1[0] - q0[0];
    let dy = q1[1] - q0[1];
    const l = Math.hypot(dx, dy) || 1;
    dx /= l;
    dy /= l;
    const w = (a + (b - a) * (lengths[i] / (run || 1))) / 2;
    // The ends are slanted, as the blade enters and leaves at an angle.
    const slant = i === 0 ? -w * 0.7 : i === n - 1 ? w * 0.7 : 0;
    left.push([p[0] - dy * w + dx * (i === 0 ? slant : -slant * 0.2), p[1] + dx * w + dy * (i === 0 ? slant : -slant * 0.2)]);
    right.push([p[0] + dy * w + dx * (i === 0 ? -slant * 0.2 : slant), p[1] - dx * w + dy * (i === 0 ? -slant * 0.2 : slant)]);
  });
  const f = (p: P) => p.map((v) => +v.toFixed(2)).join(' ');
  return `M${[...left, ...right.reverse()].map(f).join('L')}Z`;
}
const arc = (cx: number, cy: number, r: number, from: number, to: number, n = 14): P[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const t = ((from + ((to - from) * i) / n) * Math.PI) / 180;
    return [cx + Math.cos(t) * r, cy + Math.sin(t) * r];
  });
const dot = (x: number, y: number, r: number) => `M${x - r} ${y}L${x - r * 0.2} ${y - r}L${x + r} ${y - r * 0.15}L${x + r * 0.15} ${y + r}Z`;
const fill = (...p: P[]) => `M${p.map((q) => q.join(' ')).join('L')}Z`;

/** 正, the way things are counted in fives: one stroke at a time. */
const TALLY = [
  cut([[3.4, 5], [20.6, 4.6]], 2.4, 1.9),
  cut([[12, 5], [12, 19.6]], 2.4, 1.9),
  cut([[12.4, 11.8], [18.8, 11.5]], 2.2, 1.8),
  cut([[6.4, 10.4], [6.4, 19.6]], 2.4, 1.9),
  cut([[2.6, 20], [21.4, 19.6]], 2.4, 2),
];

const ICONS = {
  close: [cut([[6, 6], [18.4, 18.4]]), cut([[18, 6], [5.6, 18.4]])],
  back: [cut([[20, 12], [5, 12]], 2.4, 1.7), cut([[11, 5.4], [4.4, 12], [11.4, 18.8]])],
  forward: [cut([[4, 12], [19, 12]], 2.4, 1.7), cut([[13, 5.4], [19.6, 12], [12.6, 18.8]])],
  menu: [cut([[4, 6.6], [20.4, 6.6]]), cut([[4, 12], [16.6, 12]]), cut([[4, 17.4], [19, 17.4]])],
  edit: [cut([[18.2, 3.6], [7.2, 16]], 3.6, 2.6), fill([4.6, 20.6], [5.4, 15.4], [9.2, 18.6]), cut([[12, 20.4], [20, 20.4]], 1.7, 1.4)],
  undo: [cut(arc(12.4, 13, 6.6, -150, 118)), cut([[4.6, 4.8], [5.9, 10.4], [11.8, 9.6]], 2.4, 1.6)],
  hint: [cut([[12.2, 3], [8, 9.4], [6.8, 14], [8.6, 18.4], [12, 20.4], [15.6, 18.4], [17.2, 14], [15.8, 9.8], [12.2, 3]], 1.9, 1.9), cut([[12, 17.8], [11.2, 14.8], [12.6, 11.6]], 2, 1.3)],
  flag: [cut([[6.4, 3.4], [6.4, 21]]), cut([[7.4, 5], [18.8, 7.6], [14.8, 10.2], [18.2, 14], [7.4, 13]], 1.8, 1.8)],
  settings: [cut([[3.6, 8], [20.4, 8]], 2, 1.5), cut([[3.6, 16], [20.4, 16]], 2, 1.5), dot(15, 8, 3.4), dot(8.4, 16, 3.4)],
  sound: [fill([3.6, 9.4], [7.4, 9.2], [12.4, 4.8], [12.4, 19.4], [7.4, 14.9], [3.6, 14.7]), cut(arc(11.5, 12, 5.4, -42, 42, 8), 2, 1.4), cut(arc(11.5, 12, 9, -42, 42, 10), 2, 1.4)],
  mute: [fill([3.6, 9.4], [7.4, 9.2], [12.4, 4.8], [12.4, 19.4], [7.4, 14.9], [3.6, 14.7]), cut([[15.4, 9.2], [21, 15]], 2.1, 1.5), cut([[21, 9.2], [15.2, 15]], 2.1, 1.5)],
  play: [fill([6.6, 4], [19.6, 12], [6.6, 20.2], [7.6, 12])],
  pause: [cut([[8.4, 4.6], [8.4, 19.8]], 3.6, 2.8), cut([[15.8, 4.6], [15.8, 19.8]], 3.6, 2.8)],
  prev: [cut([[15.4, 4.8], [7.8, 12], [15.8, 19.4]], 2.8, 1.9)],
  next: [cut([[8.6, 4.8], [16.2, 12], [8.2, 19.4]], 2.8, 1.9)],
  slow: [cut([[8.6, 4.8], [16.2, 12], [8.2, 19.4]], 2.8, 1.9)],
  normal: [cut([[4.4, 5.2], [11, 12], [4, 19]], 2.6, 1.8), cut([[12.6, 5.2], [19.2, 12], [12.2, 19]], 2.6, 1.8)],
  fast: [cut([[2.4, 6], [8, 12], [2, 18.2]], 2.4, 1.7), cut([[9.2, 6], [14.8, 12], [8.8, 18.2]], 2.4, 1.7), cut([[16, 6], [21.6, 12], [15.6, 18.2]], 2.4, 1.7)],
  down: [cut([[4.8, 8.4], [12, 16], [19.4, 8]], 2.8, 1.9)],
  first: [cut([[6, 4.8], [6, 19.6]]), cut([[18, 4.8], [10.4, 12], [18.4, 19.4]], 2.8, 1.9)],
  last: [cut([[18.4, 4.8], [18.4, 19.6]]), cut([[6, 4.8], [13.6, 12], [5.6, 19.4]], 2.8, 1.9)],
  check: [cut([[4.6, 12.4], [9.8, 18], [20, 5.4]], 2.2, 2.8)],
  copy: [cut([[8.4, 8], [20, 8], [20, 20.4], [8.4, 20.4], [8.4, 7.4]], 1.8, 1.8), cut([[15.6, 3.6], [4, 3.6], [4, 15.6]], 1.8, 1.8)],
  share: [cut([[12, 15.4], [12, 3.6]], 1.7, 2.4), cut([[6.8, 8.6], [12, 3.2], [17.4, 8.8]], 2, 1.8), cut([[5, 12.8], [5, 20.4], [19.2, 20.4], [19.2, 12.4]], 2, 1.8)],
  save: [cut([[12, 3.4], [12, 15.2]], 2.4, 1.7), cut([[6.6, 10], [12, 15.8], [17.6, 9.8]], 2, 1.8), cut([[5, 15.4], [5, 20.4], [19.2, 20.4], [19.2, 15]], 2, 1.8)],
  plus: [cut([[12, 4.6], [12, 19.6]]), cut([[4.6, 12], [19.6, 12]])],
  minus: [cut([[4.6, 12], [19.6, 12]])],
  swap: [cut([[4, 8.2], [19, 8.2]], 2.2, 1.6), cut([[14.8, 3.8], [19.6, 8.2], [14.8, 12.4]], 1.9, 1.6), cut([[20, 16], [5, 16]], 2.2, 1.6), cut([[9.2, 11.8], [4.4, 16], [9.2, 20.4]], 1.9, 1.6)],
  whole: [cut([[4.2, 9.2], [4, 4], [9.4, 4]], 2, 1.6), cut([[14.8, 4], [20, 4], [20, 9.4]], 2, 1.6), cut([[19.8, 14.8], [20, 20], [14.6, 20]], 2, 1.6), cut([[9.2, 20], [4, 20], [4, 14.6]], 2, 1.6), dot(12, 12, 2.4)],
  more: [dot(5.4, 12, 2.1), dot(12, 12, 2.1), dot(18.6, 12, 2.1)],
  link: [cut([[10, 14.2], [14.4, 9.8]], 2, 1.8), cut([[11.4, 7.2], [14.2, 4.4], [19.6, 4.6], [19.8, 9.8], [16.8, 12.8]], 2, 1.8), cut([[12.8, 16.8], [9.8, 19.8], [4.4, 19.6], [4.2, 14.4], [7.2, 11.4]], 2, 1.8)],
  bin: [cut([[4, 6.8], [20.2, 6.8]], 2.2, 1.7), cut([[9, 6], [9.6, 3.6], [14.6, 3.6], [15.2, 6]], 1.8, 1.6), cut([[6, 8], [7, 20.4], [17, 20.4], [18.2, 8]], 2, 1.7), cut([[12, 10.6], [12, 17.4]], 1.9, 1.4)],
  keep: [cut([[6, 3.6], [15, 3.6], [19, 7.8], [19, 20.4], [6, 20.4], [6, 3]], 1.9, 1.8), fill([14.2, 3.2], [19.6, 8.8], [14, 9])],
  write: [cut([[19.8, 3.4], [9.4, 14]], 2.6, 4), fill([7.4, 12.4], [11, 16], [4, 20.4]), cut([[11.6, 20.4], [20.6, 20.4]], 1.9, 1.4)],
  say: [cut([[7.4, 16.6], [3.6, 13.4], [3.8, 7], [8, 4], [16.4, 4], [20.6, 7.2], [20.4, 13.2], [16, 16.4], [11.6, 16.4], [6.2, 21], [7.6, 15.8]], 2, 1.7), dot(8.4, 10.2, 1.4), dot(12.2, 10.2, 1.4), dot(16, 10.2, 1.4)],
  answer: [cut([[12, 6.8], [8.6, 4.8], [3.4, 4.6], [3.4, 17.4], [8.6, 17.6], [12, 19.8]], 1.9, 1.7), cut([[12, 6.8], [15.4, 4.8], [20.6, 4.6], [20.6, 17.4], [15.4, 17.6], [12, 19.8]], 1.9, 1.7), cut([[12, 7], [12, 19]], 2, 1.3)],
  // 文 and A, the sign for languages everywhere
  tongues: [cut([[7.4, 2.2], [9, 4.8]], 2, 1.7), cut([[2.2, 6.2], [14.6, 5.9]], 2, 1.6), cut([[11.2, 6.6], [8.4, 11.2], [2.8, 15.4]], 1.9, 1.5), cut([[5, 7.4], [7.6, 11.2], [11.6, 14]], 1.8, 1.5), cut([[16.9, 9.8], [12.2, 21.6]], 1.9, 1.8), cut([[16.5, 9.8], [21.6, 21.6]], 2, 1.8), cut([[13.8, 17.7], [20, 17.6]], 1.7, 1.5)],
} satisfies Record<string, string[]>;

export type IconName = keyof typeof ICONS;

/** They lead from page to page, take something back or are a page, and turn round where one reads from right to left. Those that wind a game do not. */
const TURNS: IconName[] = ['back', 'forward', 'undo', 'keep'];

export function Icon({ name, size = 24 }: { name: IconName; size?: number }) {
  return (
    <svg class="icon" viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" data-turns={TURNS.includes(name) || undefined}>
      <path d={ICONS[name].join('')} />
    </svg>
  );
}

/** Up to five strokes of a 正, which is how things are counted on a wall. Those still to come are faint, or the first one would pass for a dash. */
export const Tallied = ({ n, size = 22 }: { n: number; size?: number }) => (
  <svg class="icon" viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
    <path d={TALLY.slice(0, n).join('')} />
    <path d={TALLY.slice(n).join('')} opacity="0.2" />
  </svg>
);
