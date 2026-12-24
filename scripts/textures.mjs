// Makes the interface's materials: a stele rubbing (ink dabbed over stone, on a margin of
// xuan paper) and a woodblock-printed magenta label. Both are nine-slice images whose
// edges and centre repeat, for use with CSS border-image. Run after changing this file:
//
//   node scripts/textures.mjs
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const out = join(dirname(fileURLToPath(import.meta.url)), '../src/assets/ui');
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage();

const files = await page.evaluate(async () => {
  const E = 48; // edge slice
  const C = 384; // repeating part
  const T = C + 2 * E;

  // Value noise that repeats every P pixels, so that slices tile without a seam.
  let P = C;
  const hash = (x, y, s) => {
    let h = Math.imul(x + 101, 374761393) ^ Math.imul(y + 57, 668265263) ^ Math.imul(s + 13, 1610612741);
    for (let i = 0; i < 2; i++) {
      h = Math.imul(h ^ (h >>> 15), 2246822519);
      h = Math.imul(h ^ (h >>> 13), 3266489917);
    }
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const noise = (x, y, cell, seed) => {
    const n = P / cell;
    const u = (((x - E) % P) + P) % P / cell;
    const v = (((y - E) % P) + P) % P / cell;
    const i = Math.floor(u), j = Math.floor(v);
    let f = u - i, g = v - j;
    f = f * f * (3 - 2 * f);
    g = g * g * (3 - 2 * g);
    const at = (a, b) => hash(((a % n) + n) % n, ((b % n) + n) % n, seed);
    return (at(i, j) * (1 - f) + at(i + 1, j) * f) * (1 - g) + (at(i, j + 1) * (1 - f) + at(i + 1, j + 1) * f) * g;
  };
  const fbm = (x, y, cell, seed, oct = 4) => {
    let s = 0, a = 0.5, t = 0;
    for (let o = 0; o < oct; o++) {
      s += a * noise(x, y, cell / 2 ** o, seed + o * 13);
      t += a;
      a *= 0.5;
    }
    return s / t;
  };
  const smooth = (a, b, x) => {
    const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return k * k * (3 - 2 * k);
  };
  const mix = (a, b, k) => a + (b - a) * k;
  /** Small round chips, few of them large: how much of one lies at a spot. */
  const chips = (x, y, cell, seed, density) => {
    const n = P / cell;
    const u = (((x - E) % P) + P) % P / cell;
    const v = (((y - E) % P) + P) % P / cell;
    let most = 0;
    for (let j = Math.floor(v) - 1; j <= Math.floor(v) + 1; j++)
      for (let i = Math.floor(u) - 1; i <= Math.floor(u) + 1; i++) {
        const [a, b] = [((i % n) + n) % n, ((j % n) + n) % n];
        if (hash(a, b, seed) > density(E + (a + 0.5) * cell, E + (b + 0.5) * cell)) continue;
        const r = 0.5 + 2.1 * hash(a, b, seed + 1) ** 4;
        const dx = (u - i - 0.2 - 0.6 * hash(a, b, seed + 2)) * cell;
        const dy = (v - j - 0.2 - 0.6 * hash(a, b, seed + 3)) * cell;
        const t = hash(a, b, seed + 4) * 3.14;
        const [p, q] = [dx * Math.cos(t) + dy * Math.sin(t), (dy * Math.cos(t) - dx * Math.sin(t)) * 1.5];
        most = Math.max(most, 1 - smooth(r - 0.5, r + 0.7, Math.hypot(p, q)));
      }
    return most;
  };

  const make = async (paint, size = T, quality = 0.86) => {
    const c = new OffscreenCanvas(size, size);
    const x = c.getContext('2d');
    const img = x.createImageData(size, size);
    for (let j = 0; j < size; j++)
      for (let i = 0; i < size; i++) {
        const p = paint(i, j);
        img.data.set([p[0], p[1], p[2], p[3] ?? 255], (j * size + i) * 4);
      }
    x.putImageData(img, 0, 0);
    const b = await c.convertToBlob({ type: 'image/webp', quality });
    return Array.from(new Uint8Array(await b.arrayBuffer()));
  };
  /** Pixels from the outer edge. */
  const inset = (x, y) => Math.min(x, y, T - 1 - x, T - 1 - y);

  const paper = (x, y) => {
    const f = fbm(x, y, 24, 3) - 0.5;
    const fibre = smooth(0.78, 0.9, noise(x * 1, y * 1, 3, 9)) * 0.03;
    const k = 0.945 + f * 0.05 - fibre;
    return [250 * k, 246 * k, 237 * k];
  };

  /** Overlapping dabs of the pad, the grain of the stone, and pocks that stay white. */
  const dabbed = (x, y, dry, cover) => {
    const pock = chips(x, y, 12, 51, (a, b) => 0.02 + 0.26 * smooth(0.5, 0.75, fbm(a, b, 96, 41, 3)));
    const dab = fbm(x, y, 48, 61, 3) - 0.5;
    const grain = noise(x, y, 2, 71) - 0.5;
    const tone = 21 + dab * 22 + grain * 8 + dry * 12;
    const p = paper(x, y);
    cover *= 1 - pock * 0.5;
    return [mix(p[0], tone * 1.04, cover), mix(p[1], tone * 0.99, cover), mix(p[2], tone * 0.94, cover)];
  };

  // The rim of a rubbing. Towards the middle it fades out, over the field below.
  const ink = await make((x, y) => {
    const margin = 10;
    // The ink pad stops just short of the paper's edge: nearly straight, with a slow drift,
    // a slight tooth from the weave of the cloth, and here and there a spot it missed.
    const wander = (fbm(x, y, 96, 21, 3) - 0.5) * 3.4 + (noise(x, y, 8, 22) - 0.5) * 1.5 + (noise(x, y, 3, 23) - 0.5) * 1.1;
    const d = inset(x, y) - margin - wander;
    const dry = 1 - smooth(0, 11, d);
    const missed = smooth(0.7, 0.86, noise(x, y, 4, 31) * 0.5 + fbm(x, y, 32, 32, 2) * 0.5);
    return [...dabbed(x, y, dry, smooth(-0.8, 1.1, d) * (1 - missed * dry * 0.8)), 255 * (1 - smooth(4, E - margin - 6, inset(x, y) - margin))];
  });
  P = 768;
  const field = await make((x, y) => dabbed(x, y, 0, 1), P, 0.8);
  P = C;

  const red = await make((x, y) => {
    const wander = (fbm(x, y, 32, 121) - 0.5) * 3 + (noise(x, y, 4, 122) - 0.5) * 1.6;
    const d = inset(x, y) - 7 - wander;
    const cover = smooth(-0.6, 1, d);
    // Wood grain runs along the block; water-based colour pools and thins.
    const grain = noise(x * 0.25 + E * 0.75, y, 3, 131) - 0.5;
    const pool = fbm(x, y, 64, 141, 4) - 0.5;
    const salt = chips(x, y, 12, 151, () => 0.2) * 0.4;
    // Relief printing squeezes colour out to the rim.
    const rim = smooth(0, 3, d) * (1 - smooth(3, 9, d));
    const k = 1 + pool * 0.16 + grain * 0.1 - rim * 0.16;
    const p = paper(x, y);
    const a = cover * (1 - salt);
    return [mix(p[0], 209 * k, a), mix(p[1], 20 * k + 6, a), mix(p[2], 92 * k, a)];
  });

  // A field the ink left out: what a chosen cell looks like inside a rubbing.
  const bare = await make((x, y) => {
    const wander = (fbm(x, y, 96, 321, 3) - 0.5) * 3 + (noise(x, y, 8, 322) - 0.5) * 1.6 + (noise(x, y, 3, 323) - 0.5) * 1.4;
    const cover = smooth(-0.8, 1.1, inset(x, y) - 5 - wander);
    const fleck = chips(x, y, 16, 331, () => 0.12) * 0.35;
    const p = paper(x, y);
    return [p[0], p[1], p[2], 255 * cover * (1 - fleck)];
  });

  return { ink, field, red, bare };
});
await browser.close();
for (const [name, bytes] of Object.entries(files)) {
  writeFileSync(join(out, name + '.webp'), Buffer.from(bytes));
  console.log(`${name.padEnd(6)} ${(bytes.length / 1024).toFixed(0)} KB`);
}
