// Reads the QR codes that `qr.ts` draws, from a camera. Browsers are no help with that: Safari and
// Firefox have no reader for a page, and Android without Google's services has one that never finds anything.

/** The text of a QR code (level M, versions 1 to 20) anywhere in a grey picture, or null. It may be turned, tilted, mirrored, or light on dark. */
export function read(grey: Uint8Array, width: number, height: number): string | null {
  // First at half the size: noise and moiré are weaker there, and there is less to go through.
  return (Math.min(width, height) < 160 ? null : read(...halve(grey, width, height))) ?? look(grey, width, height);
}

function halve(grey: Uint8Array, width: number, height: number): [Uint8Array, number, number] {
  const w = width >> 1, h = height >> 1;
  const half = new Uint8Array(w * h);
  for (let y = 0, i = 0; y < h; y++) {
    for (let k = 2 * y * width, end = k + 2 * w; k < end; k += 2) half[i++] = (grey[k] + grey[k + 1] + grey[k + width] + grey[k + width + 1]) >> 2;
  }
  return [half, w, h];
}

function look(grey: Uint8Array, stride: number, lines: number): string | null {
  const view = expose(grey, stride, lines);
  const spots = search(view).sort((a, b) => b.seen - a.seen).slice(0, 10);
  // A code has three of them. Before the picture was taken they were the corners of a square.
  const found: { three: [Spot, Spot, Spot]; odd: number }[] = [];
  for (const a of spots) for (const b of spots) for (const c of spots) {
    const ux = b.x - a.x, uy = b.y - a.y, vx = c.x - a.x, vy = c.y - a.y;
    if (ux * vy <= uy * vx || a.sign !== b.sign || a.sign !== c.sign) continue;
    const p = Math.hypot(ux, uy), q = Math.hypot(vx, vy);
    const odd = Math.abs(ux * vx + uy * vy) / (p * q) - Math.min(p, q) / Math.max(p, q) - Math.min(a.size, b.size, c.size) / Math.max(a.size, b.size, c.size);
    if (odd < -0.7) found.push({ three: [a, b, c], odd });
  }
  for (const { three } of found.sort((a, b) => a.odd - b.odd).slice(0, 8)) {
    const text = follow(view, ...three);
    if (text) return text;
  }
  return null;
}

// ---- light and dark ----

interface View {
  grey: Uint8Array;
  /** from one line of `grey` to the next */
  stride: number;
  /** the part in whole cells */
  width: number;
  height: number;
  /** for each cell of 8 by 8 pixels the grey between dark and light, or 0 where all is alike */
  middle: Uint8Array;
}

function expose(grey: Uint8Array, stride: number, lines: number): View {
  const cols = stride >> 3, rows = lines >> 3;
  const weight = new Float32Array(cols * rows), sum = new Float32Array(cols * rows), middle = new Uint8Array(cols * rows);
  for (let i = 0, y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++, i++) {
      let lo = 1020, hi = 0;
      for (let k = 8 * (y * stride + x), end = k + 8 * stride; k < end; k += 2 * stride) {
        for (let j = k; j < k + 8; j += 2) {
          const four = grey[j] + grey[j + 1] + grey[j + stride] + grey[j + stride + 1];
          if (four < lo) lo = four;
          if (four > hi) hi = four;
        }
      }
      weight[i] = (hi - lo) ** 2;
      sum[i] = weight[i] * (hi + lo);
    }
  }
  // A cell may lie within one module. So those around it have a say, and the more so the more of both they see.
  for (let i = 0, y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++, i++) {
      let w = 0, s = 0;
      for (let v = Math.max(0, y - 1); v <= y + 1 && v < rows; v++) {
        for (let u = Math.max(0, x - 1); u <= x + 1 && u < cols; u++) {
          w += weight[v * cols + u];
          s += sum[v * cols + u];
        }
      }
      if (w > 2e4) middle[i] = s / w / 8;
    }
  }
  return { grey, stride, width: cols * 8, height: rows * 8, middle };
}

/** How light it is at a pixel, against its surroundings. */
const at = ({ grey, stride, width, middle }: View, x: number, y: number) => grey[y * stride + x] - middle[((y >> 3) * width + x) >> 3];

// ---- the three large squares ----

interface Spot {
  x: number;
  y: number;
  /** pixels a module */
  size: number;
  /** by how many lines it was found */
  seen: number;
  /** 1 for dark on light, -1 for light on dark */
  sign: number;
}

/** The size of a module, by the six edges on a line through one of the squares. */
const scale = (e: number[]) => (e[4] + e[5] - e[0] - e[1]) / 12;

/**
 * Whether six edges are as far apart as they must be: 1, 1, 3, 1, 1. Where there is too much light
 * the edges move, each kind its own way, so each is compared with its own.
 */
function rings(e: number[]): boolean {
  const m = scale(e);
  return [2, 4, 4, 2].every((n, i) => Math.abs(e[i + 2] - e[i] - n * m) < 0.9 * m) && e.every((x, i) => !i || x - e[i - 1] > 0.25 * m);
}

/** Goes both ways from a point, over three edges each. Returns how far away they are. */
function cross(view: View, x: number, y: number, dx: number, dy: number): number[] | null {
  const edges: number[] = [];
  for (const way of [-1, 1]) {
    let was = at(view, Math.round(x), Math.round(y));
    for (let t = way, n = 0; n < 3; t += way) {
      const u = Math.round(x + t * dx), v = Math.round(y + t * dy);
      if (u < 0 || v < 0 || u >= view.width || v >= view.height) return null;
      const now = at(view, u, v);
      if (now < 0 !== was < 0) {
        edges.push(t - (way * now) / (now - was));
        n++;
      }
      was = now;
    }
  }
  return edges.sort((a, b) => a - b);
}

function search(view: View): Spot[] {
  const spots: Spot[] = [];
  const check = (x: number, y: number) => {
    let size = 0;
    for (const [dx, dy] of [[0, 1], [1, 0], [0.7, 0.7], [0.7, -0.7]]) {
      const e = cross(view, x, y, dx, dy);
      if (!e || !rings(e)) return;
      // The slanting lines are less exact. They only have a say in whether it is one.
      if (dx * dy) continue;
      const off = e.reduce((s, t) => s + t) / 6;
      x += off * dx;
      y += off * dy;
      size += scale(e) / 2;
    }
    const sign = at(view, Math.round(x), Math.round(y)) < 0 ? 1 : -1;
    const s = spots.find((s) => s.sign === sign && Math.hypot(s.x - x, s.y - y) < 2 * s.size);
    if (!s) return void spots.push({ x, y, size, seen: 1, sign });
    s.seen++;
    s.x += (x - s.x) / s.seen;
    s.y += (y - s.y) / s.seen;
    s.size += (size - s.size) / s.seen;
  };
  for (let y = 1; y < view.height; y += 2) {
    let e = [0, 0, 0, 0, 0, 0];
    for (let x = 1, was = at(view, 0, y); x < view.width; x++) {
      const now = at(view, x, y);
      if (now < 0 !== was < 0) {
        e = [e[1], e[2], e[3], e[4], e[5], x - now / (now - was)];
        if (e[0] && rings(e)) check((e[2] + e[3]) / 2, y);
      }
      was = now;
    }
  }
  return spots;
}

// ---- from the squares to the modules ----

function follow(view: View, a: Spot, b: Spot, c: Spot): string | null {
  const { grey, stride, width, height, middle } = view;
  /** Modules from one spot to another, how much nearer to the camera the first is, and pixels a module. */
  const measure = (p: Spot, q: Spot) => {
    const d = Math.hypot(q.x - p.x, q.y - p.y);
    const [m, n] = [p, q].map((s) => scale(cross(view, s.x, s.y, (q.x - p.x) / d, (q.y - p.y) / d) ?? [0, 0, 0, 0, 0, 0]));
    return [d / Math.sqrt(m * n), Math.sqrt(m / n), Math.sqrt(m * n)];
  };
  const [across, right, unit] = measure(a, b), [along, down] = measure(a, c);
  if (!(Math.abs(across - along) < across / 4)) return null;

  /** Three points and how much nearer the first is than each of the others: that is all there is to a flat thing in perspective. */
  let p: number[] = [];
  /** modules between the spots */
  let n = 0;
  /** How light it is at a place of the code, in modules. */
  const tone = (x: number, y: number) => {
    const s = (x - 3) / n, t = (y - 3) / n;
    const f = 1 - s - t, g = s * p[6], h = t * p[7], w = f + g + h;
    const u = (f * p[0] + g * p[2] + h * p[4]) / w, v = (f * p[1] + g * p[3] + h * p[5]) / w;
    if (!(u >= 0 && v >= 0 && u < width - 1 && v < height - 1)) return 0;
    const i = u | 0, j = v | 0, k = j * stride + i;
    const top = grey[k] + (grey[k + 1] - grey[k]) * (u - i), low = grey[k + stride] + (grey[k + stride + 1] - grey[k + stride]) * (u - i);
    return a.sign * (top + (low - top) * (v - j) - middle[(((v + 0.5) >> 3) * width + u + 0.5) >> 3]);
  };

  /** places that are known to be light (above 0) or dark: x, y, which */
  let marks: number[] = [];
  const mark = (map: Int8Array, dots: boolean) => {
    marks = [];
    map.forEach((k, i) => {
      const x = i % (n + 7), y = (i - x) / (n + 7), d = i & 1 ? 0.25 : -0.25;
      if (dots && k * k === 9) marks.push(x, y, k);
      if (!dots && k & 1) marks.push(x - 0.25, y - d, k, x + 0.25, y + d, k);
    });
  };
  /** 1 if the marks are all what they must be, -1 if none is */
  let share = 0;
  /** How clearly they are that. */
  const fit = () => {
    let sum = 0, all = 1;
    for (let i = 0; i < marks.length; i += 3) {
      const t = marks[i + 2] * tone(marks[i], marks[i + 1]);
      sum += t;
      all += Math.abs(t);
    }
    share = sum / all;
    return sum;
  };
  /** Moves to where they fit best, by steps in modules. */
  const tune = (from: number, step: number, reach: number) => {
    let top = fit();
    for (let i = from; i < 8; i++) {
      const was = p[i];
      let to = was;
      for (let k = -reach; k <= reach; k++) {
        p[i] = was + k * step * (i < 6 ? unit : 4 / n);
        const now = k ? fit() : 0;
        if (now > top) [top, to] = [now, p[i]];
      }
      p[i] = to;
    }
    fit();
  };

  // The dotted lines between the spots tell how many modules there are, and more exactly what is nearer.
  let version = 0, best = 0.45, place = p;
  const guess = Math.round((across + along - 20) / 8);
  for (let v = Math.max(1, guess - 1); v <= Math.min(20, guess + 1); v++) {
    n = 10 + 4 * v;
    p = [a.x, a.y, b.x, b.y, c.x, c.y, right, down];
    mark(plan(v), true);
    tune(6, 0.25, 8);
    tune(6, 0.25, 8);
    if (share > best) [best, version, place] = [share, v, p];
  }
  if (!version) return null;
  n = 10 + 4 * version;
  p = place;
  // Then everything that is the same in all codes of a version is brought into line.
  const map = plan(version);
  mark(map, false);
  for (const step of [0.4, 0.2, 0.1]) tune(0, step, 1);

  const size = n + 7;
  const first = map.map((_, i) => (tone(i % size, (i / size) | 0) < 0 ? -1 : 1));
  const tones = Float32Array.from(map, (_, i) => {
    const x = i % size, y = (i - x) / size;
    return tone(x, y) / 3 + (tone(x - 0.2, y - 0.2) + tone(x + 0.2, y - 0.2) + tone(x - 0.2, y + 0.2) + tone(x + 0.2, y + 0.2)) / 6;
  });
  for (const leak of [0.15, 0.3]) {
    const sure = settle(tones, first, size, leak);
    const text = decode(sure, map, version, false) ?? decode(sure, map, version, true);
    if (text) return text;
  }
  return null;
}

/**
 * Tells dark modules (below zero) from light ones by those around them, which show how light and
 * dark look there. In a blurred picture some of each leaks into the next, and is taken off again.
 */
function settle(tones: Float32Array, first: Int8Array, size: number, leak: number): Float32Array {
  /** how light each should look, with what leaks in from around it; around the code it is light */
  const like = tones.map((_, i) => {
    let sum = 0;
    for (let k = 0; k < 9; k++) {
      const x = (i % size) + (k % 3) - 1, y = ((i / size) | 0) + ((k / 3) | 0) - 1;
      const t = x < 0 || y < 0 || x >= size || y >= size ? 1 : first[y * size + x];
      sum += k === 4 ? t : k & 1 ? t * leak : t * leak * leak;
    }
    return sum;
  });
  return tones.map((tone, i) => {
    // the straight line that leads best from how light the modules around should look to how light they do
    let n = 0, sx = 0, sy = 0, xx = 0, xy = 0;
    const x = i % size, y = (i - x) / size;
    for (let v = Math.max(0, y - 3); v <= y + 3 && v < size; v++) {
      for (let u = Math.max(0, x - 3); u <= x + 3 && u < size; u++) {
        const l = like[v * size + u], t = tones[v * size + u];
        n++;
        sx += l;
        sy += t;
        xx += l * l;
        xy += l * t;
      }
    }
    const slope = Math.max(1, (n * xy - sx * sy) / (n * xx - sx * sx + 1));
    return (tone - (sy - slope * sx) / n) / slope - like[i] + first[i];
  });
}

// ---- from the modules to the text ----

/** What is the same in every code of a version: 1 is light and -1 dark, 3 and -3 in the dotted lines. 2 tells about the code, 0 is its contents. */
function plan(version: number): Int8Array {
  const size = 17 + 4 * version;
  const map = new Int8Array(size * size);
  const set = (x: number, y: number, k: number) => {
    if (x >= 0 && y >= 0 && x < size && y < size) map[y * size + x] = map[x * size + y] = k;
  };
  for (let i = 0; i < 9; i++) {
    set(8, i, 2);
    set(8, size - i, 2);
  }
  if (version > 6) for (let i = 0; i < 18; i++) set(size - 9 - (i % 3), (i / 3) | 0, 2);
  const square = (cx: number, cy: number, radius: number, light: number[]) => {
    for (let y = -radius; y <= radius; y++) {
      for (let x = -radius; x <= radius; x++) set(cx + x, cy + y, light.includes(Math.max(Math.abs(x), Math.abs(y))) ? 1 : -1);
    }
  };
  const last = version > 1 ? ((version / 7) | 0) + 1 : 0;
  const step = Math.ceil((2 * version + 2) / last) * 2;
  const place = (i: number) => (i ? size - 7 - (last - i) * step : 6);
  for (let i = 1; i <= last; i++) {
    for (let j = i < last ? 0 : 1; j <= i; j++) square(place(i), place(j), 2, [1]);
  }
  square(3, 3, 4, [2, 4]);
  square(size - 4, 3, 4, [2, 4]);
  for (let i = 8; i < size - 8; i++) set(6, i, i & 1 ? 3 : -3);
  return map;
}

/** Where these are 0, light and dark were swapped to spread them evenly. */
const MASKS: ((x: number, y: number) => number)[] = [
  (x, y) => (x + y) % 2,
  (_, y) => y % 2,
  (x) => x % 3,
  (x, y) => (x + y) % 3,
  (x, y) => (((x / 3) | 0) + (y >> 1)) % 2,
  (x, y) => (x * y) % 6,
  (x, y) => +((x * y) % 6 > 2),
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2,
];
/** Bytes of correction in each block, and the number of blocks, by version. */
const CHECK = [10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26];
const BLOCKS = [1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16];

/** `mirrored` takes rows for columns. */
function decode(sure: Float32Array, map: Int8Array, version: number, mirrored: boolean): string | null {
  const size = 17 + 4 * version;
  const get = (x: number, y: number) => sure[mirrored ? x * size + y : y * size + x];

  // Of the masks, the one whose sign looks most like what is there.
  let most = -Infinity, mask = MASKS[0];
  for (let f = 0; f < 8; f++) {
    let rest = f;
    for (let i = 0; i < 10; i++) rest = (rest << 1) ^ ((rest >> 9) * 0x537);
    const bits = ((f << 10) | rest) ^ 0x5412;
    let like = 0;
    for (let i = 0; i < 15; i++) {
      const tone = get(8, i < 6 ? i : i < 8 ? i + 1 : size - 15 + i) + get(i < 8 ? size - 1 - i : i < 9 ? 7 : 14 - i, 8);
      like += (bits >> i) & 1 ? -tone : tone;
    }
    if (like > most) [most, mask] = [like, MASKS[f]];
  }

  // Two columns at a time from the right, up and down in turns, past the dotted one.
  const bytes: number[] = [];
  let byte = 1;
  for (let right = size - 1, up = true; right > 0; right -= 2, up = !up) {
    if (right === 6) right--;
    for (let i = 0; i < size; i++) {
      const y = up ? size - 1 - i : i;
      for (const x of [right, right - 1]) {
        if (map[y * size + x]) continue;
        byte = (byte << 1) | +(get(x, y) < 0 !== !mask(x, y));
        if (byte > 255) {
          bytes.push(byte & 255);
          byte = 1;
        }
      }
    }
  }

  // The blocks take turns, first with their data, then with their corrections. The last blocks may have one byte more.
  const check = CHECK[version - 1], count = BLOCKS[version - 1];
  const total = bytes.length - check * count, even = total - (total % count);
  const blocks = Array.from({ length: count }, (): number[] => []);
  bytes.forEach((b, i) => blocks[i < even ? i % count : i < total ? count + i - total : (i - total) % count].push(b));
  return blocks.every((b) => mend(b, check)) ? words(blocks.flatMap((b) => b.slice(0, -check)), version) : null;
}

const EXP: number[] = [];
const LOG: number[] = [];
for (let i = 0, x = 1; i < 255; i++, x = (x << 1) ^ (x & 128 ? 0x11d : 0)) {
  EXP[i] = EXP[i + 255] = x;
  LOG[x] = i;
}
const times = (a: number, b: number) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);
const over = (a: number, b: number) => times(a, EXP[255 - LOG[b]]);

/** Reed-Solomon: corrects a block by the `check` bytes at its end. False if too much of it is wrong. */
function mend(block: number[], check: number): boolean {
  const test = () => Array.from({ length: check }, (_, i) => block.reduce((s, b) => times(s, EXP[i]) ^ b, 0));
  const s = test();
  if (!s.some(Boolean)) return true;
  /** What a rule makes of the values up to one of them: 0 if it holds. */
  const apply = (rule: number[], i: number) => rule.reduce((t, c, j) => t ^ times(c, s[i - j] ?? 0), 0);
  // Berlekamp and Massey: the shortest rule by which each value follows from those before it.
  let rule = [1], old = [1], length = 0, gap = 1, last = 1;
  for (let i = 0; i < check; i++, gap++) {
    const off = apply(rule, i);
    if (!off) continue;
    const next = Array.from({ length: Math.max(rule.length, old.length + gap) }, (_, j) => (rule[j] ?? 0) ^ times(old[j - gap] ?? 0, over(off, last)));
    if (2 * length <= i) [old, length, last, gap] = [rule, i + 1 - length, off, 0];
    rule = next;
  }
  // Its roots are the places of the errors, and Forney's formula tells how much is wrong there.
  const value = (poly: number[], x: number) => poly.reduceRight((t, c) => times(t, x) ^ c, 0);
  const amount = s.map((_, i) => apply(rule, i));
  const slope = rule.map((c, i) => (i & 1 ? c : 0)).slice(1);
  block.forEach((_, i) => {
    const place = block.length - 1 - i, x = EXP[255 - place];
    if (!value(rule, x)) block[i] ^= times(EXP[place], over(value(amount, x), value(slope, x)));
  });
  return !test().some(Boolean);
}

const SIGNS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';
/** For digits, capitals and bytes: the bits of the length in small and in large codes, how many signs there are, and the bits of one, two and three of them. */
const KINDS: Record<number, number[]> = { 1: [10, 12, 10, 4, 7, 10], 2: [9, 11, 45, 6, 11], 4: [8, 16, 256, 8] };

function words(data: number[], version: number): string {
  let at = 0;
  const take = (n: number) => {
    let x = 0;
    for (; n; n--, at++) x = (x << 1) | ((data[at >> 3] >> (7 - (at & 7))) & 1);
    return x;
  };
  const bytes: number[] = [];
  for (let kind; (kind = KINDS[take(4)]); ) {
    const [small, large, base, ...bits] = kind;
    for (let n = take(version < 10 ? small : large); n > 0; n -= bits.length) {
      const together = Math.min(n, bits.length);
      const x = take(bits[together - 1]);
      for (let i = together; i--; ) {
        const sign = ((x / base ** i) | 0) % base;
        bytes.push(base > 45 ? sign : SIGNS.charCodeAt(sign));
      }
    }
  }
  return new TextDecoder().decode(Uint8Array.from(bytes));
}
