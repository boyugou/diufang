// Takes a rubbing (拓片) of a finished board: a sheet of paper, the ink dabbed onto it, a line of
// writing below, and a seal. Everything is drawn here; the only pictures used are the interface's own
// ink texture and the portraits of the pieces.
import field from '../assets/ui/field.webp';
import type { RuleSpec } from '../engine/rules';
import type { PieceId } from '../scene/types';
import { portrait } from './portrait';

export const WIDE = 1080;
export const HIGH = 1440;
const BLOCK = { x: 54, y: 54, w: 972, h: 1098 };
const INK = '#000';
/** As in ui.css. */
const HAND = "'Own Display', Display, serif";

/** Pieces that ink leaves mostly white; the others stay dark inside a white rim. */
const PALE: Record<PieceId, [boolean, boolean]> = {
  stone: [true, true],
  pit: [true, false],
  reed: [false, true],
  corn: [true, false],
  date: [false, true],
  cap: [false, true],
  coin: [false, true],
  yunzi: [false, true],
  jade: [false, true],
};

export interface Subject {
  rule: RuleSpec;
  /** 0 empty, 1 and 2 the two sides, 3 and 4 their dead stones, seen from whoever sits below */
  cells: ArrayLike<number>;
  pieces: PieceId;
  writing: [string, string, string];
  /** It is written from right to left, and the seal comes at the end of it. */
  rtl: boolean;
  /** Its letters have marks above and below them, and lines need more room. */
  high: boolean;
  /** the same number always gives the same hand */
  seed: number;
}

type Pen = CanvasRenderingContext2D;
/** Breaks a line in two that are as long as each other: Chinese anywhere, as on a stone, all else between words. */
function halves(text: string, long: (s: string) => number): [string, string] {
  const all = [...text];
  const may = (before: string, after: string) => before === ' ' || /^(\p{Script=Han}[\p{L}\p{N}]|.\p{Script=Han})$/u.test(before + after);
  const cuts = all.flatMap((c, i): [string, string][] => (i && may(all[i - 1], c) ? [[all.slice(0, i).join('').trim(), all.slice(i).join('')]] : []));
  const worth = ([a, b]: [string, string]) => Math.max(long(a), long(b));
  return cuts.reduce((a, b) => (worth(b) < worth(a) ? b : a), [text, '']);
}

function sheet(w = WIDE, h = HIGH): Pen {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c.getContext('2d', { willReadFrequently: true })!;
}
const load = async (url: string) => {
  const img = new Image();
  img.src = url;
  await img.decode();
  return img;
};
const smooth = (a: number, b: number, x: number) => {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
const dice = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const N = 256;
/** A tile of noise from -1 to 1 that repeats without a seam: the first grain is the strongest. */
function noise(seed: number, ...grains: number[]): Float32Array {
  const roll = dice(seed);
  const out = new Float32Array(N * N);
  const total = grains.reduce((s, _, i) => s + 0.6 ** i, 0);
  grains.forEach((cell, order) => {
    const n = N / cell;
    const knots = Float32Array.from({ length: n * n }, () => roll() * 2 - 1);
    const weight = 0.6 ** order / total;
    for (let y = 0; y < N; y++) {
      const v = y / cell;
      const g = smooth(0, 1, v % 1);
      const [j, k] = [Math.floor(v) * n, ((Math.floor(v) + 1) % n) * n];
      for (let x = 0; x < N; x++) {
        const u = x / cell;
        const f = smooth(0, 1, u % 1);
        const [a, b] = [Math.floor(u), (Math.floor(u) + 1) % n];
        out[y * N + x] += weight * ((knots[j + a] * (1 - f) + knots[j + b] * f) * (1 - g) + (knots[k + a] * (1 - f) + knots[k + b] * f) * g);
      }
    }
  });
  return out;
}

/** What was drawn comes out as a print: its edges fray with the grain of the paper, and flecks are missing. */
function press(drawn: Pen, colour: Pen, grain: [Float32Array, Float32Array, Float32Array], flecks: number): HTMLCanvasElement {
  const from = drawn.getImageData(0, 0, WIDE, HIGH).data;
  const out = colour.getImageData(0, 0, WIDE, HIGH);
  const [across, down, fine] = grain;
  for (let y = 0, i = 3; y < HIGH; y++) {
    // Writing with a brush frays far less than stone does.
    const rough = y < BLOCK.y + BLOCK.h + 24 || flecks < 0.6 ? 4 : 1.1;
    for (let x = 0; x < WIDE; x++, i += 4) {
      const n = (y % N) * N + (x % N);
      const u = Math.min(WIDE - 1, Math.max(0, Math.round(x + across[n] * rough)));
      const v = Math.min(HIGH - 1, Math.max(0, Math.round(y + down[n] * rough)));
      const a = from[(v * WIDE + u) * 4 + 3] / 255;
      const worn = a > 0 && fine[n] > flecks ? 0.45 : 1;
      out.data[i] = 255 * smooth(0.2, 0.8, a + fine[n] * 0.35 * (a > 0 && a < 1 ? 1 : 0)) * worn;
    }
  }
  colour.putImageData(out, 0, 0);
  return colour.canvas;
}

/** A piece as the ink shows it: the outline, and what of its relief takes ink. */
async function relief(id: PieceId, side: 0 | 1) {
  const S = 240;
  const shape = sheet(S, S);
  shape.drawImage(await load(portrait(id, side)), 0, 0, S, S);
  const img = shape.getImageData(0, 0, S, S);
  const px = img.data;
  const light: number[] = [];
  const at = (i: number) => (px[i] * 0.3 + px[i + 1] * 0.59 + px[i + 2] * 0.11) / 255;
  for (let i = 0; i < px.length; i += 4) if (px[i + 3] > 200) light.push(at(i));
  light.sort((a, b) => a - b);
  const [low, high] = [light[Math.floor(light.length * 0.03)], light[Math.floor(light.length * 0.97)]];
  const pale = PALE[id][side];
  const ink = sheet(S, S);
  const dark = ink.createImageData(S, S);
  for (let i = 0; i < px.length; i += 4) {
    const k = (at(i) - low) / (high - low);
    dark.data[i + 3] = px[i + 3] * (1 - (pale ? smooth(0.1, 0.46, k) : smooth(0.7, 0.96, k)));
    px[i] = px[i + 1] = px[i + 2] = 0;
  }
  ink.putImageData(dark, 0, 0);
  shape.putImageData(img, 0, 0);
  return { shape: shape.canvas, ink: ink.canvas, pale };
}

export interface Rubbing {
  paper: HTMLCanvasElement;
  ink: HTMLCanvasElement;
  seal: HTMLCanvasElement;
  rtl: boolean;
}

export async function rub({ rule, cells, pieces, writing, rtl, high, seed }: Subject): Promise<Rubbing> {
  const roll = dice(seed);
  const [texture, first, second] = await Promise.all([load(field), relief(pieces, 0), relief(pieces, 1), document.fonts.load('40px Display', writing.join('')), document.fonts.load('40px Earth', '丢方')]);

  const d = sheet();
  d.fillStyle = d.strokeStyle = INK;
  // The pad stops a little short of a straight edge.
  const { x: X, y: Y, w, h } = BLOCK;
  const side = (x: number, y: number, dx: number, dy: number, n: number) => {
    for (let i = 0; i < n; i++) d.lineTo(x + (dx * i) / n + (roll() - 0.5) * 7, y + (dy * i) / n + (roll() - 0.5) * 7);
  };
  d.beginPath();
  side(X, Y, w, 0, 30);
  side(X + w, Y, 0, h, 34);
  side(X + w, Y + h, -w, 0, 30);
  side(X, Y + h, 0, -h, 34);
  d.fill();

  const { cols, rows } = rule;
  const step = Math.min(760 / (cols - 1), 752 / (rows - 1), 190);
  /** With more than eight lines everything is finer, and the lines more so than the stones, or twigs would be lost among them. */
  const fine = Math.min(1, step / (752 / 7));
  const cut = fine ** 1.4;
  const left = WIDE / 2 - (step * (cols - 1)) / 2;
  const top = 322 + (752 - step * (rows - 1)) / 2;
  const [ox, oy] = [left, top];
  const spot = (c: number, r: number): [number, number] => [ox + c * step, oy + r * step];

  // Carved: whatever is cut into the stone stays white.
  d.globalCompositeOperation = 'destination-out';
  d.font = '176px Earth';
  d.textAlign = 'center';
  d.textBaseline = 'middle';
  ['丢', '方'].forEach((c, i) => d.fillText(c, WIDE / 2 + (i ? 104 : -104), 182));
  d.lineCap = d.lineJoin = 'round';
  const line = (a: [number, number], b: [number, number], width: number) => {
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const [ux, uy] = [(b[0] - a[0]) / long, (b[1] - a[1]) / long];
    const bits = Math.ceil(long / 34);
    for (let i = 0; i < bits; i++) {
      d.lineWidth = width * (0.82 + roll() * 0.36);
      d.beginPath();
      d.moveTo(a[0] + ux * ((long * i) / bits), a[1] + uy * ((long * i) / bits));
      d.lineTo(a[0] + ux * ((long * (i + 1)) / bits), a[1] + uy * ((long * (i + 1)) / bits));
      d.stroke();
    }
  };
  const over = () => step * (0.05 + roll() * 0.09);
  const lean = () => (roll() - 0.5) * step * 0.05;
  for (let c = 0; c < cols; c++) {
    const [x] = spot(c, 0);
    line([x + lean(), oy - over()], [x + lean(), oy + step * (rows - 1) + over()], 9 * cut);
  }
  for (let r = 0; r < rows; r++) {
    const [, y] = spot(0, r);
    line([ox - over(), y + lean()], [ox + step * (cols - 1) + over(), y + lean()], 9 * cut);
  }
  if (rule.palace) {
    const [c, r] = [(cols - 1) / 2, (rows - 1) / 2];
    line(spot(c - 1, r - 1), spot(c + 1, r + 1), 7 * cut);
    line(spot(c - 1, r + 1), spot(c + 1, r - 1), 7 * cut);
  }

  const size = Math.min(step * (fine < 1 ? 1.12 : 0.98), 172);
  Array.from(cells).forEach((cell, p) => {
    if (!cell) return;
    const { shape, ink, pale } = [first, second][(cell - 1) % 2];
    const dead = cell > 2;
    const [x, y] = spot(p % cols, Math.floor(p / cols));
    d.save();
    d.translate(x + (roll() - 0.5) * step * 0.07, y + (roll() - 0.5) * step * 0.07);
    d.rotate((roll() - 0.5) * 1.1);
    const put = (pic: CanvasImageSource) => d.drawImage(pic, -size / 2, -size / 2, size, size);
    /** The outline, that much wider all round. */
    const wide = (by: number) => {
      for (let i = 0; i < 20; i++) {
        d.save();
        d.translate(Math.cos((i * Math.PI) / 10) * by, Math.sin((i * Math.PI) / 10) * by);
        put(shape);
        d.restore();
      }
    };
    d.globalCompositeOperation = 'source-over';
    wide((pale && !dead ? 9 : 15) * fine);
    d.globalCompositeOperation = 'destination-out';
    if (pale && !dead) put(shape);
    else wide(6 * fine);
    d.globalCompositeOperation = 'source-over';
    put(dead ? shape : ink);
    d.restore();
  });

  // Written below by hand, once the ink is dry.
  d.globalCompositeOperation = 'source-over';
  d.textAlign = rtl ? 'right' : 'left';
  d.direction = rtl ? 'rtl' : 'ltr';
  d.textBaseline = 'alphabetic';
  const ROOM = 730;
  /** As large as the longest of these lines allows. */
  const write = (px: number, ...lines: [text: string, y: number][]) => {
    d.font = `${px}px ${HAND}`;
    d.font = `${Math.min(px, (px * ROOM) / Math.max(...lines.map(([text]) => d.measureText(text).width)))}px ${HAND}`;
    for (const [text, y] of lines) d.fillText(text, rtl ? WIDE - 62 : 62, y);
  };
  const [said, ...rest] = writing;
  d.font = `46px ${HAND}`;
  const long = (s: string) => d.measureText(s).width;
  // Long names take two lines, and the rest gives way a little.
  const two = long(said) > ROOM;
  if (two) {
    const [a, b] = halves(said, long);
    if (high) write(42, [a, 1222], [b, 1283]);
    else write(46, [a, 1236], [b, 1288]);
  } else write(66, [said, high ? 1256 : 1262]);
  const [under, on] = high ? [two ? 1338 : 1327, 51] : two ? [1338, 48] : [1324, 52];
  rest.forEach((text, i) => write(35, [text, under + i * on]));

  const grain: [Float32Array, Float32Array, Float32Array] = [noise(seed + 1, 32, 8, 2), noise(seed + 2, 32, 8, 2), noise(seed + 3, 2, 4)];
  const black = sheet();
  black.fillStyle = black.createPattern(texture, 'repeat')!;
  black.fillRect(0, 0, WIDE, HIGH);
  const ink = press(d, black, grain, 0.72);

  const stamp = sheet();
  const [sx, sy, s] = [rtl ? 54 : 876, 1206, 150];
  stamp.fillStyle = INK;
  stamp.fillRect(sx, sy, s, s);
  stamp.globalCompositeOperation = 'destination-out';
  stamp.font = '74px Earth';
  stamp.textAlign = 'center';
  stamp.textBaseline = 'middle';
  stamp.fillText('丢', sx + s / 2, sy + 42);
  stamp.fillText('方', sx + s / 2, sy + 110);
  const red = sheet();
  red.fillStyle = '#c9155a';
  red.fillRect(0, 0, WIDE, HIGH);
  const seal = press(stamp, red, grain, 0.5);

  const paper = sheet();
  const plain = paper.createImageData(WIDE, HIGH);
  const cloud = noise(seed + 4, 8, 4, 2);
  for (let y = 0, i = 0; y < HIGH; y++)
    for (let x = 0; x < WIDE; x++, i += 4) {
      const k = 1 + cloud[(y % N) * N + (x % N)] * 0.03;
      plain.data[i] = 247 * k;
      plain.data[i + 1] = 242 * k;
      plain.data[i + 2] = 231 * k;
      plain.data[i + 3] = 255;
    }
  paper.putImageData(plain, 0, 0);
  return { paper: paper.canvas, ink, seal, rtl };
}

/** All of it on one sheet, ready to be sent. */
export function flat({ paper, ink, seal }: Rubbing): HTMLCanvasElement {
  const c = sheet();
  c.drawImage(paper, 0, 0);
  c.drawImage(ink, 0, 0);
  c.globalCompositeOperation = 'multiply';
  c.drawImage(seal, 0, 0);
  return c.canvas;
}
