import * as THREE from 'three';
import { shade, SHADE_KEY } from './shade';
import { outBack, outCubic, type Timeline } from './timeline';

export const THREAD_RED = '#e01a68';
const STEPS = 220;
const SIDES = 7;
const RADIUS = 0.027;

/** Two-ply cotton: a small tile of twisted strands, repeated along the thread. */
function strands() {
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 32;
  const x = c.getContext('2d')!;
  x.fillStyle = '#fff';
  x.fillRect(0, 0, 32, 32);
  for (let i = -32; i < 64; i += 16) {
    const g = x.createLinearGradient(i, 0, i + 16, 0);
    g.addColorStop(0, 'rgba(60,0,20,.65)');
    g.addColorStop(0.35, 'rgba(255,255,255,0)');
    g.addColorStop(1, 'rgba(60,0,20,.25)');
    x.fillStyle = g;
    x.beginPath();
    x.moveTo(i, 0);
    x.lineTo(i + 16, 0);
    x.lineTo(i + 48, 32);
    x.lineTo(i + 32, 32);
    x.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** The outline of the convex hull of `pts`, pushed outwards by `r` with round corners. */
export function outline(pts: THREE.Vector3[], r: number): THREE.Vector2[] {
  const p = pts.map((q) => new THREE.Vector2(q.x, q.z)).sort((a, b) => a.x - b.x || a.y - b.y);
  const cross = (o: THREE.Vector2, a: THREE.Vector2, b: THREE.Vector2) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const half = (list: THREE.Vector2[]) => {
    const h: THREE.Vector2[] = [];
    for (const q of list) {
      while (h.length > 1 && cross(h[h.length - 2], h[h.length - 1], q) <= 1e-9) h.pop();
      h.push(q);
    }
    h.pop();
    return h;
  };
  const hull = [...half(p), ...half([...p].reverse())];
  const out: THREE.Vector2[] = [];
  hull.forEach((q, i) => {
    const before = hull[(i + hull.length - 1) % hull.length];
    const after = hull[(i + 1) % hull.length];
    const a0 = Math.atan2(q.y - before.y, q.x - before.x) - Math.PI / 2;
    let a1 = Math.atan2(after.y - q.y, after.x - q.x) - Math.PI / 2;
    while (a1 < a0 - 1e-6) a1 += Math.PI * 2;
    const n = Math.max(2, Math.ceil((a1 - a0) / 0.12));
    for (let k = 0; k <= n; k++) {
      const a = a0 + ((a1 - a0) * k) / n;
      out.push(new THREE.Vector2(q.x + Math.cos(a) * r, q.y + Math.sin(a) * r));
    }
  });
  return out;
}

/** A red cotton thread drawn around stones that have formed a shape, then pulled tight. */
export class Thread {
  readonly mesh: THREE.Mesh;
  private path: { at: THREE.Vector2; out: THREE.Vector2 }[] = [];
  private pos: THREE.BufferAttribute;
  private seed = Math.random() * 100;

  /** `pitch` is the distance between two lines, for everything about it is as large as the stones are. */
  constructor(cells: THREE.Vector3[], from: THREE.Vector3, tex: THREE.Texture, private pitch = 1) {
    const loop = outline(cells, 0.4 * pitch);
    // Start next to the stone that completed the shape.
    const lengths = [0];
    let first = 0;
    loop.forEach((q, i) => {
      if (Math.hypot(q.x - from.x, q.y - from.z) < Math.hypot(loop[first].x - from.x, loop[first].y - from.z)) first = i;
    });
    const ring = [...loop.slice(first), ...loop.slice(0, first), loop[first]];
    for (let i = 1; i < ring.length; i++) lengths.push(lengths[i - 1] + ring[i].distanceTo(ring[i - 1]));
    const total = lengths[lengths.length - 1];
    const middle = cells.reduce((s, c) => s.add(new THREE.Vector2(c.x, c.z)), new THREE.Vector2()).divideScalar(cells.length);
    let j = 0;
    for (let i = 0; i <= STEPS; i++) {
      const s = (total * i) / STEPS;
      while (j < ring.length - 2 && lengths[j + 1] < s) j++;
      const k = (s - lengths[j]) / Math.max(1e-6, lengths[j + 1] - lengths[j]);
      const at = ring[j].clone().lerp(ring[j + 1], k);
      const near = cells.reduce((b, c) => (Math.hypot(c.x - at.x, c.z - at.y) < Math.hypot(b.x - at.x, b.z - at.y) ? c : b), cells[0]);
      const out = at.clone().sub(new THREE.Vector2(near.x, near.z)).normalize().lerp(at.clone().sub(middle).normalize(), 0.3).normalize();
      this.path.push({ at, out });
    }
    const geo = new THREE.BufferGeometry();
    const n = (STEPS + 1) * (SIDES + 1);
    this.pos = new THREE.BufferAttribute(new Float32Array(n * 3), 3);
    const normal = new THREE.BufferAttribute(new Float32Array(n * 3), 3);
    const uv = new Float32Array(n * 2);
    const index: number[] = [];
    for (let i = 0; i <= STEPS; i++)
      for (let k = 0; k <= SIDES; k++) {
        const v = i * (SIDES + 1) + k;
        uv.set([(i / STEPS) * (total / pitch) * 9, k / SIDES], v * 2);
        if (i < STEPS && k < SIDES) index.push(v, v + SIDES + 1, v + 1, v + 1, v + SIDES + 1, v + SIDES + 2);
      }
    geo.setAttribute('position', this.pos);
    geo.setAttribute('normal', normal);
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(index);
    const mat = new THREE.MeshStandardMaterial({ color: THREAD_RED, roughness: 0.82, map: tex });
    mat.onBeforeCompile = shade;
    mat.customProgramCacheKey = () => 'thread' + SHADE_KEY;
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.bend(1);
    geo.setDrawRange(0, 0);
  }

  /** 1 lies loose around the stones, 0 is pulled tight. */
  private bend(slack: number) {
    const { pitch } = this;
    const thick = RADIUS * pitch;
    const P = this.pos;
    const N = this.mesh.geometry.attributes.normal as THREE.BufferAttribute;
    const at = (i: number) => {
      const { at, out } = this.path[Math.max(0, Math.min(STEPS, i))];
      const w = Math.sin(i * 0.19 + this.seed) * 0.6 + Math.sin(i * 0.071 + this.seed * 2) * 0.4;
      const o = (slack * (0.13 + 0.085 * w) - 0.012) * pitch;
      const lie = (0.075 - 0.045 * slack + 0.012 * Math.sin(i * 0.11 + this.seed)) * pitch;
      return new THREE.Vector3(at.x + out.x * o, Math.max(thick, lie), at.y + out.y * o);
    };
    const up = new THREE.Vector3(0, 1, 0);
    let a = at(-1);
    let b = at(0);
    for (let i = 0; i <= STEPS; i++) {
      const c = at(i + 1);
      const dir = c.clone().sub(a).normalize();
      const side = dir.clone().cross(up).normalize();
      const top = side.clone().cross(dir);
      for (let k = 0; k <= SIDES; k++) {
        const t = (k / SIDES) * Math.PI * 2;
        const nx = side.x * Math.cos(t) + top.x * Math.sin(t);
        const ny = side.y * Math.cos(t) + top.y * Math.sin(t);
        const nz = side.z * Math.cos(t) + top.z * Math.sin(t);
        const v = i * (SIDES + 1) + k;
        P.setXYZ(v, b.x + nx * thick, b.y + ny * thick, b.z + nz * thick);
        N.setXYZ(v, nx, ny, nz);
      }
      a = b;
      b = c;
    }
    P.needsUpdate = true;
    N.needsUpdate = true;
  }

  private range(from: number, to: number) {
    const a = Math.floor(from * STEPS);
    const b = Math.ceil(to * STEPS);
    this.mesh.geometry.setDrawRange(a * SIDES * 6, Math.max(0, b - a) * SIDES * 6);
  }

  /** Draws the thread and pulls it tight. Returns how long that takes. */
  tie(time: Timeline, delay: number, onTight: () => void) {
    time.add(delay, 0.3, (k) => this.range(0, outCubic(k)));
    time.add(delay + 0.2, 0.26, (k) => this.bend(1 - outBack(k)), { start: onTight });
    return 0.46;
  }
  /** Lets go: the end runs back around the stones and is gone. */
  untie(time: Timeline, delay: number, onGone: () => void) {
    time.add(delay, 0.34, (k) => this.range(outCubic(k), 1), { end: onGone });
  }
  dispose() {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

let shared: THREE.Texture | null = null;
export const threadTexture = () => (shared ??= strands());
