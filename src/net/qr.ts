// A QR code encoder for links: bytes, error correction level M, versions 1 to 20 (666 bytes).
// Follows ISO/IEC 18004; the section names below are its steps.

/** Error correction codewords in each block, and the number of blocks, by version. */
const CHECK = [10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26];
const BLOCKS = [1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16];
/** The two bits of level M in the format information. */
const LEVEL_M = 0;

type Matrix = boolean[][];

/** The smallest code that holds `text`, as rows of modules (true is dark), without the quiet zone of four modules around it. */
export function qr(text: string): boolean[][] {
  const bytes = [...new TextEncoder().encode(text)];
  const version = CHECK.findIndex((_, i) => bytes.length <= dataSize(i + 1) - (i < 9 ? 2 : 3)) + 1;
  if (!version) throw new RangeError(`${bytes.length} bytes do not fit into a QR code of version 20`);
  return draw(version, interleave(pad(bytes, version), version));
}

// ---- data ----

const sizeOf = (version: number) => 17 + 4 * version;

/** Modules left for data once the fixed patterns are drawn, in whole bytes. */
function totalSize(version: number): number {
  const n = Math.floor(version / 7) + 2;
  const alignment = version > 1 ? 25 * n * n - 10 * n - 55 : 0;
  return Math.floor(((16 * version + 128) * version + 64 - alignment - (version > 6 ? 36 : 0)) / 8);
}
const dataSize = (version: number) => totalSize(version) - CHECK[version - 1] * BLOCKS[version - 1];

/** Puts the header in front and fills up the rest. */
function pad(bytes: number[], version: number): number[] {
  const bits: number[] = [];
  const put = (value: number, length: number) => {
    for (let i = length - 1; i >= 0; i--) bits.push((value >> i) & 1);
  };
  put(0b0100, 4); // byte mode
  put(bytes.length, version < 10 ? 8 : 16);
  bytes.forEach((b) => put(b, 8));
  const room = dataSize(version);
  put(0, Math.min(4, room * 8 - bits.length));
  put(0, -bits.length & 7);
  const out = Array.from({ length: bits.length / 8 }, (_, i) => bits.slice(i * 8, i * 8 + 8).reduce((n, b) => n * 2 + b, 0));
  for (let i = 0; out.length < room; i++) out.push(i % 2 ? 0x11 : 0xec);
  return out;
}

// ---- error correction ----

const EXP: number[] = [];
const LOG: number[] = [];
for (let i = 0, x = 1; i < 255; i++, x = (x << 1) ^ (x & 128 ? 0x11d : 0)) {
  EXP[i] = x;
  LOG[x] = i;
}
const times = (a: number, b: number) => (a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0);

/** Reed-Solomon: the remainder of the data divided by the generator polynomial of degree `n`. */
function correction(data: number[], n: number): number[] {
  let generator = [1];
  for (let i = 0; i < n; i++) {
    const next = [...generator, 0];
    generator.forEach((g, k) => (next[k + 1] ^= times(g, EXP[i])));
    generator = next;
  }
  const rest = [...data, ...Array<number>(n).fill(0)];
  for (let i = 0; i < data.length; i++) {
    const factor = rest[i];
    generator.forEach((g, k) => (rest[i + k] ^= times(g, factor)));
  }
  return rest.slice(data.length);
}

/** Splits the data into blocks and deals them out in turns, so that a stain damages a little of each. */
function interleave(data: number[], version: number): number[] {
  const count = BLOCKS[version - 1];
  const short = Math.floor(data.length / count);
  const long = data.length % count;
  let at = 0;
  const blocks = Array.from({ length: count }, (_, i) => data.slice(at, (at += short + (i >= count - long ? 1 : 0))));
  const checks = blocks.map((b) => correction(b, CHECK[version - 1]));
  const deal = (rows: number[][]) => Array.from({ length: Math.max(...rows.map((r) => r.length)) }, (_, i) => rows.flatMap((r) => (i < r.length ? [r[i]] : []))).flat();
  return [...deal(blocks), ...deal(checks)];
}

// ---- drawing ----

const MASKS: ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0,
  (_, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

function draw(version: number, bytes: number[]): Matrix {
  const size = sizeOf(version);
  const grid = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  const fixed = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  const set = (x: number, y: number, dark: boolean) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    grid[y][x] = dark;
    fixed[y][x] = true;
  };

  for (let i = 0; i < size; i++) {
    set(i, 6, i % 2 === 0);
    set(6, i, i % 2 === 0);
  }
  /** Square rings around a point; `dark` says which distances are dark. */
  const rings = (cx: number, cy: number, radius: number, dark: (d: number) => boolean) => {
    for (let y = -radius; y <= radius; y++) for (let x = -radius; x <= radius; x++) set(cx + x, cy + y, dark(Math.max(Math.abs(x), Math.abs(y))));
  };
  for (const [x, y] of [[3, 3], [size - 4, 3], [3, size - 4]]) rings(x, y, 4, (d) => d !== 2 && d !== 4);
  const spots = alignment(version);
  const last = spots.length - 1;
  spots.forEach((y, j) =>
    spots.forEach((x, i) => {
      const corner = (i === 0 && j === 0) || (i === last && j === 0) || (i === 0 && j === last);
      if (!corner) rings(x, y, 2, (d) => d !== 1);
    }),
  );
  if (version > 6) {
    const info = withCheck(version, 0x1f25, 12);
    for (let i = 0; i < 18; i++) {
      const dark = ((info >> i) & 1) === 1;
      const [a, b] = [size - 11 + (i % 3), Math.floor(i / 3)];
      set(a, b, dark);
      set(b, a, dark);
    }
  }
  const format = (mask: number) => {
    const info = withCheck((LEVEL_M << 3) | mask, 0x537, 10) ^ 0x5412;
    for (let i = 0; i < 15; i++) {
      const dark = ((info >> i) & 1) === 1;
      set(8, i < 6 ? i : i < 8 ? i + 1 : size - 15 + i, dark);
      set(i < 8 ? size - 1 - i : i < 9 ? 7 : 14 - i, 8, dark);
    }
    set(8, size - 8, true);
  };
  format(0);

  // Two columns at a time from the right, up and down in turns, past the timing column.
  let bit = 0;
  for (let right = size - 1; right > 0; right -= right === 8 ? 3 : 2) {
    const up = ((right < 7 ? right + 1 : right) - size + 1) % 4 === 0;
    for (let i = 0; i < size; i++) {
      const y = up ? size - 1 - i : i;
      for (const x of [right, right - 1]) {
        if (fixed[y][x]) continue;
        grid[y][x] = ((bytes[bit >> 3] ?? 0) >> (7 - (bit & 7)) & 1) === 1;
        bit++;
      }
    }
  }

  let best: Matrix = grid;
  let least = Infinity;
  MASKS.forEach((flip, mask) => {
    format(mask);
    const masked = grid.map((row, y) => row.map((dark, x) => (fixed[y][x] ? dark : dark !== flip(x, y))));
    const p = penalty(masked);
    if (p < least) [best, least] = [masked, p];
  });
  return best;
}

/** Centres of the alignment patterns along one axis. */
function alignment(version: number): number[] {
  if (version === 1) return [];
  const count = Math.floor(version / 7) + 2;
  const step = Math.ceil((4 * version + 4) / (2 * count - 2)) * 2;
  return [6, ...Array.from({ length: count - 1 }, (_, i) => sizeOf(version) - 7 - (count - 2 - i) * step)];
}

/** Appends the remainder of a division by `poly` (BCH), `length` bits long. */
function withCheck(value: number, poly: number, length: number): number {
  let rest = value;
  for (let i = 0; i < length; i++) rest = (rest << 1) ^ ((rest >> (length - 1)) & 1 ? poly : 0);
  return (value << length) | (rest & ((1 << length) - 1));
}

/** How hard a code is to read: long runs, blocks of one colour, false finder patterns, imbalance. */
function penalty(m: Matrix): number {
  const size = m.length;
  const columns = m.map((_, x) => m.map((row) => row[x]));
  let p = 0;
  for (const line of [...m, ...columns]) {
    const s = line.map(Number).join('');
    for (const [run] of s.matchAll(/0{5,}|1{5,}/g)) p += run.length - 2;
    for (const _ of s.matchAll(/(?=10111010000|00001011101)/g)) p += 40;
  }
  let dark = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (m[y][x]) dark++;
      if (x && y && m[y][x] === m[y - 1][x] && m[y][x] === m[y][x - 1] && m[y][x] === m[y - 1][x - 1]) p += 3;
    }
  }
  return p + Math.floor(Math.abs((dark * 100) / (size * size) - 50) / 5) * 10;
}
