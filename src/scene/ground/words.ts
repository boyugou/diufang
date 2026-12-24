import * as THREE from 'three';

/** Texels across one character, and how much finer its outline is measured. */
const CELL = 192;
const FINE = 3;
/** Half the width of a usual stroke, in characters. */
const USUAL = 0.045;
/** The time it takes to lift the stick and set it down again, as a length. */
const LIFT = 0.22;

type Path = [number, number][];

/** The strokes of a character in writing order, down the middle of the brush, y downwards. */
const WRITTEN: Record<string, Path[]> = {
  丢: [
    [[0.5, 0.2], [0.42, 0.26], [0.295, 0.34]],
    [[0.29, 0.455], [0.44, 0.42], [0.6, 0.4]],
    [[0.44, 0.31], [0.445, 0.45], [0.43, 0.6]],
    [[0.145, 0.645], [0.45, 0.565], [0.85, 0.555]],
    [[0.45, 0.62], [0.42, 0.7], [0.29, 0.83], [0.29, 0.88], [0.42, 0.85], [0.555, 0.775]],
    [[0.555, 0.685], [0.62, 0.77], [0.665, 0.875]],
  ],
  方: [
    [[0.38, 0.195], [0.44, 0.24], [0.455, 0.31]],
    [[0.155, 0.425], [0.45, 0.345], [0.845, 0.35]],
    [[0.51, 0.547], [0.61, 0.58], [0.63, 0.65], [0.54, 0.79], [0.42, 0.89], [0.335, 0.766]],
    [[0.55, 0.4], [0.48, 0.53], [0.35, 0.67], [0.15, 0.796]],
  ],
};

/** What `setWords` needs in order to write the words again. Lengths are in characters. */
export interface Written {
  strokes: { path: Path; begin: number; length: number }[];
  total: number;
}

function smooth(p: Path): Path {
  const out: Path = [];
  const at = (i: number) => p[Math.max(0, Math.min(p.length - 1, i))];
  for (let i = 0; i < p.length - 1; i++) for (let k = 0; k < 6; k++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const t = k / 6;
    const f = (j: 0 | 1) => b[j] + 0.5 * t * (c[j] - a[j] + t * (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j] + t * (3 * (b[j] - c[j]) + d[j] - a[j])));
    out.push([f(0), f(1)]);
  }
  out.push(p[p.length - 1]);
  return out;
}

/** Squared distance to the nearest zero, along one line (Felzenszwalb and Huttenlocher). */
function sweep(f: Float32Array, from: number, step: number, n: number, d: Float32Array, v: Int32Array, z: Float32Array) {
  let k = 0;
  v[0] = 0;
  z[0] = -Infinity;
  z[1] = Infinity;
  for (let i = 0; i < n; i++) d[i] = f[from + i * step];
  for (let q = 1; q < n; q++) {
    let s: number;
    do {
      const r = v[k];
      s = (d[q] - d[r] + q * q - r * r) / (2 * (q - r));
    } while (s <= z[k] && --k >= 0);
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = Infinity;
  }
  for (let q = 0, j = 0; q < n; q++) {
    while (z[j + 1] < q) j++;
    f[from + q * step] = d[v[j]] + (q - v[j]) ** 2;
  }
}

/** Distance to the outline in pixels, positive inside. */
function depth(c: HTMLCanvasElement): Float32Array {
  const { width: w, height: h } = c;
  const px = c.getContext('2d')!.getImageData(0, 0, w, h).data;
  const [out, inn] = [new Float32Array(w * h), new Float32Array(w * h)];
  for (let i = 0; i < w * h; i++) {
    const e = 0.5 - px[i * 4 + 3] / 255;
    out[i] = e >= 0.5 ? 1e9 : Math.max(0, e) ** 2;
    inn[i] = e <= -0.5 ? 1e9 : Math.max(0, -e) ** 2;
  }
  const n = Math.max(w, h);
  const [d, v, z] = [new Float32Array(n), new Int32Array(n), new Float32Array(n + 1)];
  for (const f of [out, inn]) {
    for (let x = 0; x < w; x++) sweep(f, x, w, h, d, v, z);
    for (let y = 0; y < h; y++) sweep(f, y * w, 1, w, d, v, z);
  }
  for (let i = 0; i < w * h; i++) out[i] = Math.sqrt(inn[i]) - Math.sqrt(out[i]);
  return out;
}

/**
 * Words as something a stick can carve. The texture holds, for every spot: how deep inside
 * the stroke it is (1 in the middle, 0 at the edge, below 0 outside), when the stick passes,
 * how far it lies beyond the end of the stroke, and how far to the side of its path.
 */
export function wordTexture(text: string, font: string): { tex: THREE.Texture; aspect: number } {
  const chars = [...text];
  const side = CELL * FINE;
  const c = document.createElement('canvas');
  c.width = side * Math.max(1, chars.length);
  c.height = side;
  const x = c.getContext('2d', { willReadFrequently: true })!;
  x.font = `${side * 0.86}px ${font}`;
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  chars.forEach((ch, i) => x.fillText(ch, (i + 0.5) * side, side * 0.53));
  const deep = depth(c);
  const inside = (u: number, v: number) => deep[Math.min(side - 1, Math.max(0, Math.round(v * side))) * c.width + Math.min(c.width - 1, Math.max(0, Math.round(u * side)))] / side;

  const w = CELL * Math.max(1, chars.length);
  const data = new Uint16Array(w * CELL * 4);
  const half = THREE.DataUtils.toHalfFloat;
  const written: Written = { strokes: [], total: 0 };
  chars.forEach((ch, i) => {
    const known = WRITTEN[ch]?.map(smooth);
    const paths: Path[] = known ?? [[[0.06, 0.5], [0.94, 0.5]]];
    const legs: number[][] = []; // x, y, direction, length, when, half width at both ends, first, last
    for (const p of paths) {
      const begin = written.total;
      let s = 0;
      for (let k = 0; k + 1 < p.length; k++) {
        const [dx, dy] = [p[k + 1][0] - p[k][0], p[k + 1][1] - p[k][1]];
        const len = Math.hypot(dx, dy);
        const wide = (q: [number, number]) => (known ? Math.max(0.02, inside(q[0] + i, q[1])) : USUAL);
        legs.push([p[k][0], p[k][1], dx / len, dy / len, len, begin + s, wide(p[k]), wide(p[k + 1]), +(k === 0), +(k + 2 === p.length)]);
        s += len;
      }
      written.strokes.push({ path: p.map(([a, b]) => [a + i, b]), begin, length: s });
      written.total += s + LIFT;
    }
    // Ten million steps: written out plainly, because hypot and destructuring made them sixteen times slower.
    for (let ty = 0; ty < CELL; ty++) for (let tx = 0; tx < CELL; tx++) {
      const px = (tx + 0.5) / CELL;
      const py = (ty + 0.5) / CELL;
      let [near, when, beyond, across, wide] = [Infinity, 0, 0, 0, USUAL];
      for (let k = 0; k < legs.length; k++) {
        const l = legs[k];
        const ox = px - l[0];
        const oy = py - l[1];
        const len = l[4];
        const along = ox * l[2] + oy * l[3];
        const s = known ? Math.max(0, Math.min(len, along)) : along;
        const wd = l[6] + (l[7] - l[6]) * (s / len);
        const ex = known ? ox - l[2] * s : 0;
        const ey = known ? oy - l[3] * s : 0;
        const d = (ex * ex + ey * ey) / (wd * wd);
        if (d >= near) continue;
        near = d;
        when = l[5] + s;
        wide = wd;
        across = known ? ox * l[3] - oy * l[2] : 0;
        beyond = l[9] && along > len ? along - len : l[8] && along < 0 ? along : 0;
      }
      const d = inside(i + px, py);
      const o = (ty * w + i * CELL + tx) * 4;
      // Where the brush was thin the stick goes less deep, instead of leaving a slit.
      data[o] = half(d > 0 ? Math.min(1, d / Math.max(wide, USUAL * 0.8)) : d / USUAL);
      data[o + 1] = half(when);
      data[o + 2] = half(beyond);
      data[o + 3] = half(across);
    }
  });
  const tex = new THREE.DataTexture(data, w, CELL, THREE.RGBAFormat, THREE.HalfFloatType);
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  tex.userData.written = written;
  return { tex, aspect: w / CELL };
}
