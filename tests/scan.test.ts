import { describe, expect, test } from 'vitest';
import { PRESETS } from '../src/engine/rules';
import { findCode, toCode } from '../src/net/code';
import type { Note } from '../src/net/protocol';
import { qr } from '../src/net/qr';
import { read } from '../src/net/reader';
import type { Peer, Route } from '../src/net/sdp';

/** Random numbers that can be repeated. */
function dice(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}
type Dice = ReturnType<typeof dice>;

// ---- what our codes say ----

/** Invitations and replies, from the shortest to the longest that the game can write. */
function letters(random: Dice): string[] {
  const some = (signs: string, n: number) => Array.from({ length: n }, () => signs[Math.floor(random() * signs.length)]).join('');
  const hex = (n: number) => some('123456789abcdef', n);
  const v4 = (): Route => ({ address: `192.168.1.${Math.floor(random() * 255)}`, port: 50000, outer: false });
  const v6 = (): Route => ({ address: Array.from({ length: 8 }, () => hex(4)).join(':'), port: 50001, outer: true });
  const name = (): Route => ({ address: `${hex(8)}-${hex(4)}-${hex(4)}-${hex(4)}-${hex(12)}.local`, port: 50002, outer: false });
  const peer = (routes: Route[]): Peer => ({ user: some('abcXYZ019+/', 4), pass: some('abcXYZ019+/', 24), print: hex(64), routes });
  const note = (name: string): Note => ({ name, terms: { rule: PRESETS[0].engine, clock: { game: 1_800_000, turn: 60_000, byStones: true }, side: 0 } });
  const routes = [[v4()], [name()], [name(), name()], [v4(), v4(), v6()], [name(), name(), v6(), v4()], [v4(), v4(), v4(), v4(), name(), name(), v6(), v6(), v4()]];
  return routes.flatMap((r) => {
    const invite = toCode(peer(r));
    const codes = [invite, toCode(peer(r), invite), toCode(peer(r), undefined, note('')), toCode(peer(r), undefined, note('𠮷'.repeat(16)))];
    // Where the game has an address of its own the code is a link.
    return codes.flatMap((code) => [code, `https://someone.github.io/diufang/#/online/${code}`]);
  });
}

// ---- a camera ----

interface Shot {
  /** pixels a module */
  px?: number;
  /** degrees: turned in its plane, tilted away from the camera, and to which side */
  turn?: number;
  tilt?: number;
  side?: number;
  /** how far the lens and the hand spread a point, in modules */
  blur?: number;
  shake?: number;
  /** sigma of the noise, of 256 steps of grey */
  noise?: number;
  /** share of the light that is lost from one side of the code to the other */
  shade?: number;
  /** strength of a pattern of stripes, and modules from one to the next */
  stripes?: number;
  every?: number;
  /** width of a reflection, as a share of the code's */
  glare?: number;
  mirrored?: boolean;
  /** light on dark */
  negative?: boolean;
  size?: [width: number, height: number];
}

const rad = (degrees: number) => (degrees * Math.PI) / 180;

/** What a camera sees of a code on a dark screen with some paper around it. */
function shoot(code: boolean[][], shot: Shot, random: Dice): [grey: Uint8Array, width: number, height: number] {
  const { px = 4, turn = 0, tilt = 0, side = 0, blur = 0.25, shake = 0, noise = 4, shade = 0, stripes = 0, every = 5, glare = 0, mirrored, negative } = shot;
  const n = code.length;
  // Tilted, one corner comes nearer and looks larger.
  const room = Math.ceil((n + 6) * px * (1.45 + tilt / 200));
  const [width, height] = shot.size ?? [room, room];
  const [ct, st, cs, ss, c, s] = [turn, side, tilt].flatMap((a) => [Math.cos(rad(a)), Math.sin(rad(a))]);
  const far = 2.5 * n;
  const [light, dark] = negative ? [35, 215] : [215, 35];
  /** the light from a place of the picture, in modules from the middle of the code */
  const glow = (x: number, y: number) => {
    const a = x * cs + y * ss, b = y * cs - x * ss, z = far * c - b * s;
    const u = (a * far * c) / z, v = (b * far) / z;
    const p = u * cs - v * ss, q = u * ss + v * cs;
    const i = (p * ct + q * st) * (mirrored ? -1 : 1) + n / 2, j = q * ct - p * st + n / 2;
    if (Math.min(i, j) < -3 || Math.max(i, j) > n + 3) return negative ? light + 20 : dark - 10;
    return code[Math.floor(j)]?.[Math.floor(i)] ? dark : light;
  };
  let image = new Float32Array(width * height);
  for (let y = 0.25, i = 0; y < height; y++) {
    for (let x = 0.25; x < width; x++, i++) {
      const [a, b, c, d] = [x - width / 2, y - height / 2, x + 0.5 - width / 2, y + 0.5 - height / 2];
      image[i] = (glow(a / px, b / px) + glow(c / px, b / px) + glow(a / px, d / px) + glow(c / px, d / px)) / 4;
    }
  }
  /** Mixes each pixel with those around it along a line. */
  const spread = (r: number, weight: (k: number) => number, step: number) => {
    const from = image, weights = Array.from({ length: 2 * r + 1 }, (_, k) => weight(k - r)), all = weights.reduce((a, b) => a + b);
    image = new Float32Array(from.length);
    for (let i = r * step; i < image.length - r * step; i++) {
      for (let k = -r; k <= r; k++) image[i] += (from[i + k * step] * weights[k + r]) / all;
    }
  };
  if (shake) spread(Math.round((shake * px) / 2), () => 1, 1);
  for (const step of [1, width]) spread(Math.ceil(2.5 * blur * px), (k) => Math.exp(-(k ** 2) / (2 * (blur * px) ** 2)), step);

  const [gx, gy] = [0.3 + 0.4 * random(), 0.3 + 0.4 * random()].map((x) => (x - 0.5) * n);
  const phase = 7 * random();
  const grey = Uint8Array.from(image, (tone, i) => {
    const x = ((i % width) - width / 2) / px, y = (Math.floor(i / width) - height / 2) / px;
    tone *= 1 - shade * Math.min(1, Math.max(0, x / n + 0.5));
    tone *= 1 - stripes * (0.5 + 0.5 * Math.sin((6.283 * (0.9 * x + 0.43 * y)) / every + phase));
    if (glare) tone += 300 / (1 + Math.exp(((2 * Math.hypot(x - gx, y - gy)) / (glare * n) - 1) * 8));
    tone = Math.min(255, tone) + noise * Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(6.283 * random());
    return Math.max(0, Math.min(255, tone));
  });
  return [grey, width, height];
}

const CODES = letters(dice(1));
/** An invitation as it mostly is: two hidden addresses, a name and a link. */
const LINK = CODES.find((c) => /^https.*D/.test(c) && c.length > 180)!;

/** How many of `n` pictures are read, each from another side. None may be read wrongly. */
function rate(n: number, shot: Shot): number {
  let good = 0;
  for (let i = 0; i < n; i++) {
    const random = dice(100 + i);
    const text = CODES[Math.floor(random() * CODES.length)];
    const got = read(...shoot(qr(text), { turn: 360 * random(), side: 360 * random(), tilt: 15, ...shot }, random));
    expect([text, null]).toContain(got);
    if (got) good++;
  }
  return good / n;
}

describe('the reader', () => {
  test('reads invitations and replies of every length', () => {
    const random = dice(2);
    const sizes = new Set<number>();
    for (const text of CODES) {
      const code = qr(text);
      sizes.add((code.length - 17) / 4);
      expect(read(...shoot(code, { px: 3, turn: 360 * random(), side: 360 * random(), tilt: 20, blur: 0.3, noise: 8 }, random)), text).toBe(text);
      expect(findCode(text)).not.toBeNull();
    }
    expect([Math.min(...sizes), Math.max(...sizes)]).toEqual([6, 15]);
  });

  test('reads them turned by any angle, in a mirror, and light on dark', () => {
    const code = qr(LINK);
    for (let turn = 0; turn < 360; turn += 15) {
      const k = turn / 15;
      expect(read(...shoot(code, { turn, tilt: 15, side: 3 * turn, mirrored: k % 4 === 1, negative: k % 4 === 2 }, dice(turn))), `${turn} degrees`).toBe(LINK);
    }
  });

  // Each of these alone is always read. Half of the pictures (60 of each kind) are lost at 1.5 pixels a module,
  // 58 degrees, a blur of 0.57 modules, a shake of 1.5, noise of 64 steps (45 at three pixels a module), 93 % less
  // light at one side, stripes of 0.45 if they are 3 modules apart and 0.55 if 10, a reflection on 0.39 of the width.
  test.each<[string, Shot]>([
    ['two pixels a module', { px: 2 }],
    ['a tilt of 45 degrees', { tilt: 45 }],
    ['a blur of half a module', { blur: 0.5 }],
    ['a shake of one module', { shake: 1 }],
    ['noise of 20 steps', { noise: 20 }],
    ['a fifth of the light at one side', { shade: 0.8 }],
    ['stripes as wide as three modules', { stripes: 0.3, every: 3 }],
    ['stripes as wide as ten modules', { stripes: 0.3, every: 10 }],
    ['a reflection on a quarter of the width', { glare: 0.25 }],
    ['a bad front camera', { px: 3, blur: 0.4, noise: 10, shade: 0.3 }],
  ])('puts up with %s', (_, shot) => {
    expect(rate(10, shot)).toBe(1);
  });

  test('mostly reads a phone in a hand, with a bit of everything', () => {
    expect(rate(20, { px: 5, tilt: 25, blur: 0.3, noise: 8, stripes: 0.25, every: 4, shade: 0.4, glare: 0.18 })).toBeGreaterThan(0.8);
  });

  test('finds a small code in a large photo', () => {
    expect(read(...shoot(qr(LINK), { px: 3.3, turn: 30, tilt: 20, side: 200, size: [1501, 1203] }, dice(3)))).toBe(LINK);
  });

  test('reads capitals, digits and bytes in one code, from another encoder (libqrencode 4.1)', () => {
    const rows = `
      #######.#..#.#..#.####### #.....#..###..##..#.....# #.###.#..#####.#..#.###.# #.###.#.#..##.#...#.###.# #.###.#.#.#.##..#.#.###.#
      #.....#.#.###.....#.....# #######.#.#.#.#.#.####### ........#####.##......... #...#.###.....#.######..# ##.#....##.#.##..#.#..#..
      ##.##.#.#..#...#..#..#.## ###.#.....###....#....### ....#.#.#.##.##.#.#####.. #.#.#..#.#..#.#....###.#. ...####..#.####.#.#..#.##
      ...##.....##.#.#..###.#.. ###.#.####..##.#######.## ........###..####...##... #######.#......##.#.#..## #.....#..#..#.#.#...##.#.
      #.###.#.#.##.########.#.. #.###.#...#.#....####...# #.###.#..#.#######...###. #.....#..###.#.####.#.### #######.###.##..#.##.#..#`;
    const code = rows.trim().split(/\s+/).map((row) => [...row].map((c) => c === '#'));
    expect(read(...shoot(code, { px: 5, turn: 10, tilt: 15 }, dice(4)))).toBe('DIUFANG 20261224 丢方');
  });

  test('finds nothing where nothing is', () => {
    const random = dice(5);
    const [w, h] = [640, 480];
    const picture = (tone: (x: number, y: number) => number) => Uint8Array.from({ length: w * h }, (_, i) => tone(i % w, Math.floor(i / w)));
    const blocks = Array.from({ length: 5000 }, () => 255 * random());
    /** the squares at the corners of a code, without the code */
    const squares = (x: number, y: number) => {
      const near = ([[100, 100], [400, 100], [100, 400]] as const).map(([a, b]) => Math.max(Math.abs(x - a), Math.abs(y - b)) / 8);
      return near.some((d) => d < 1.5 || (d > 2.5 && d < 3.5)) ? 20 : 220;
    };
    const covered = shoot(qr(LINK), { px: 5, tilt: 10 }, random);
    for (let i = 0; i < covered[0].length; i++) if (i % covered[1] > covered[1] * 0.4 && i % covered[1] < covered[1] * 0.62) covered[0][i] = 150;
    const pictures: Record<string, [Uint8Array, number, number]> = {
      'one grey': [picture(() => 128), w, h],
      noise: [picture(() => 256 * random()), w, h],
      'a slope of light': [picture((x, y) => (x + y) / 5), w, h],
      stripes: [picture((x) => (x % 14 < 7 ? 30 : 220)), w, h],
      squares: [picture((x, y) => (((x >> 4) + (y >> 4)) & 1 ? 30 : 220)), w, h],
      clutter: [picture((x, y) => blocks[(y >> 3) * 80 + (x >> 3)]), w, h],
      'corners without a code': [picture(squares), w, h],
      'a code behind a finger': covered,
      'hardly any pixels': [new Uint8Array(12), 4, 3],
    };
    for (const [name, p] of Object.entries(pictures)) expect(read(...p), name).toBeNull();
  });
});
