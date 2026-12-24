import * as THREE from 'three';
import type { Quality } from '../types';
import { random } from './random';

/**
 * A cube of tileable noise. Colour channels hold the slope and alpha the value, so one fetch
 * gives a surface shader both a tone and an exact normal, with no seams and no texture
 * coordinates. Shapes are built from the same numbers, which keeps relief and shading together.
 */
export interface Solid {
  texture: THREE.Data3DTexture;
  /** -1…1, mostly within ±0.6. One unit is a cube edge. */
  at(x: number, y: number, z: number): number;
}

/** Texels along the edge of a cube. The camera never comes close enough to need more. */
const SIZE: Record<Quality, number> = { low: 16, mid: 32, high: 32 };
/** Largest slope each cube can hold, in value per cube edge. */
export const STEEP = { rough: 7, soft: 5, grit: 18 };

/**
 * Filters the first axis of a wrapping lattice and moves that axis to the back, so that three
 * calls do a cube. Every new point is a sum of four old ones, given by `weights`.
 */
function pass(src: Float32Array<ArrayBuffer>, cells: number, rest: number, n: number, weights: (i: number) => { from: number; w: number[] }) {
  const out = new Float32Array(rest * n);
  for (let i = 0; i < n; i++) {
    const { from, w } = weights(i);
    const at = (j: number) => ((from + j + cells) % cells) * rest;
    const [a, b, c, d] = [at(0), at(1), at(2), at(3)];
    const [wa, wb, wc, wd] = w;
    for (let j = 0, o = i; j < rest; j++, o += n) out[o] = wa * src[a + j] + wb * src[b + j] + wc * src[c + j] + wd * src[d + j];
  }
  return out;
}
const cube = (src: Float32Array<ArrayBuffer>, cells: number, n: number, weights: (i: number) => { from: number; w: number[] }) =>
  [cells * cells, cells * n, n * n].reduce((v, rest) => pass(v, cells, rest, n, weights), src);

/** Twice as many points on the lattice of a cubic spline, for exactly the same curve. */
const EVEN = [0.125, 0.75, 0.125, 0];
const ODD = [0, 0.5, 0.5, 0];
const refine = (src: Float32Array<ArrayBuffer>, cells: number) => cube(src, cells, cells * 2, (i) => ({ from: (i >> 1) - 1, w: i & 1 ? ODD : EVEN }));

/** The values of that spline at `n` texels. */
const sample = (src: Float32Array<ArrayBuffer>, cells: number, n: number) =>
  cube(src, cells, n, (i) => {
    const x = ((i + 0.5) * cells) / n;
    const k = Math.floor(x);
    const f = x - k;
    const g = 1 - f;
    return { from: k - 1, w: [(g * g * g) / 6, 2 / 3 - (f * f * (2 - f)) / 2, 2 / 3 - (g * g * (2 - g)) / 2, (f * f * f) / 6] };
  });

/** Octaves of noise from `cells` to `finest` across a cube of `n` texels. */
function build(n: number, seed: number, cells: number, finest: number, gain: number, steep: number): Solid {
  const rng = random(seed);
  let v = new Float32Array(cells ** 3);
  for (let amp = 1; ; amp *= gain, cells *= 2) {
    for (let i = 0; i < v.length; i++) v[i] += (rng() * 2 - 1) * amp;
    if (cells === finest) break;
    v = refine(v, cells);
  }
  v = sample(v, finest, n);
  let sum = 0;
  for (let i = 0; i < v.length; i++) sum += v[i] * v[i];
  const scale = 0.32 / Math.sqrt(sum / v.length);
  for (let i = 0; i < v.length; i++) v[i] *= scale;

  const px = new Uint8ClampedArray(v.length * 4);
  const [row, sheet, m] = [n, n * n, n - 1];
  const k = (n / 4 / steep) * 127.5;
  for (let z = 0, i = 0; z < n; z++) {
    const [zb, zf] = [(((z - 1) & m) - z) * sheet, (((z + 1) & m) - z) * sheet];
    for (let y = 0; y < n; y++) {
      const [yb, yf] = [(((y - 1) & m) - y) * row, (((y + 1) & m) - y) * row];
      for (let x = 0; x < n; x++, i++) {
        const o = i * 4;
        px[o] = 127.5 + k * (v[i - x + ((x + 1) & m)] - v[i - x + ((x - 1) & m)]);
        px[o + 1] = 127.5 + k * (v[i + yf] - v[i + yb]);
        px[o + 2] = 127.5 + k * (v[i + zf] - v[i + zb]);
        px[o + 3] = 127.5 + 127.5 * v[i];
      }
    }
  }
  const texture = new THREE.Data3DTexture(px, n, n, n);
  texture.wrapS = texture.wrapT = texture.wrapR = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;

  return {
    texture,
    at(x, y, z) {
      const u = x * n - 0.5;
      const q = y * n - 0.5;
      const w = z * n - 0.5;
      const i = Math.floor(u);
      const j = Math.floor(q);
      const l = Math.floor(w);
      const fx = u - i;
      const fy = q - j;
      const x0 = i & m;
      const x1 = (i + 1) & m;
      const y0 = (j & m) * row;
      const y1 = ((j + 1) & m) * row;
      const face = (s: number) =>
        (v[s + y0 + x0] * (1 - fx) + v[s + y0 + x1] * fx) * (1 - fy) + (v[s + y1 + x0] * (1 - fx) + v[s + y1 + x1] * fx) * fy;
      return face((l & m) * sheet) * (1 - w + l) + face(((l + 1) & m) * sheet) * (w - l);
    },
  };
}

/**
 * Built when first asked for. A smaller cube is the same noise without its finest octave, so
 * that a piece keeps its form and its markings when the quality changes in the middle of a game.
 */
const cubes = (seed: number, cells: number, finest: number, gain: number, steep: number) => {
  const made: Solid[] = [];
  return (q: Quality) => (made[SIZE[q]] ??= build(SIZE[q], seed, cells, Math.min(finest, SIZE[q] / 2), gain, steep));
};
/** From broad patches down to fine detail. Use it only as large as a piece or so. */
export const rough = cubes(11, 4, 16, 0.55, STEEP.rough);
/** Only broad shapes, for folds and swellings. */
export const soft = cubes(12, 4, 8, 0.35, STEEP.soft);
/** Only fine grain, too fine for low quality. With nothing broad in it, repeats do not show up as a weave from a distance. */
export const grit = cubes(13, 16, 16, 1, STEEP.grit);
