import * as THREE from 'three';

export type Vec = readonly [number, number, number];
/** Four numbers per vertex for the surface shader. */
export type Traits = readonly [number, number, number, number];

export interface Corner {
  at: Vec;
  traits?: Traits;
  solid?: Vec;
}
const NONE: Traits = [0, 0, 0, 0];

/** Pieces must fit into a circle of 0.40. */
const REACH = 0.395;
/** Shapes are built one after another, so they share one workbench, large enough for any. */
const ROOM = 9000;
const bench = { at: new Float32Array(ROOM * 3), solid: new Float32Array(ROOM * 3), traits: new Float32Array(ROOM * 4), faces: new Uint16Array(ROOM) };

/** The shape under construction. */
export class Form {
  /** Take normals from the plain shape in `solid`, when the shader adds the slope of the relief. */
  plain = false;
  /** How far the piece presses into the ground, so that it touches over an area and not at a point. */
  sink = 0.012;
  readonly at = bench.at;
  private vertices = 0;
  private corners = 0;

  /** `solid` is where the vertex sits in the material: the place before bending or wrinkling. */
  vertex(x: number, y: number, z: number, traits = NONE, solid?: Vec) {
    const n = this.vertices++;
    const i = n * 3;
    bench.at[i] = x;
    bench.at[i + 1] = y;
    bench.at[i + 2] = z;
    bench.solid[i] = solid ? solid[0] : x;
    bench.solid[i + 1] = solid ? solid[1] : y;
    bench.solid[i + 2] = solid ? solid[2] : z;
    bench.traits.set(traits, n * 4);
    return n;
  }
  corner({ at, traits, solid }: Corner) {
    return this.vertex(at[0], at[1], at[2], traits, solid);
  }
  tri(a: number, b: number, c: number) {
    bench.faces[this.corners++] = a;
    bench.faces[this.corners++] = b;
    bench.faces[this.corners++] = c;
  }
  quad(a: number, b: number, c: number, d: number) {
    this.tri(a, b, c);
    this.tri(a, c, d);
  }
  /** A flat triangle or quad with hard edges, facing away from a point inside the shape. */
  facet(inside: Vec, first: Corner, second: Corner, third: Corner, fourth?: Corner) {
    const [a, b, c] = [first.at, second.at, third.at];
    const [x, y, z] = a;
    const [ux, uy, uz] = [b[0] - x, b[1] - y, b[2] - z];
    const [vx, vy, vz] = [c[0] - x, c[1] - y, c[2] - z];
    const out = (uy * vz - uz * vy) * (x - inside[0]) + (uz * vx - ux * vz) * (y - inside[1]) + (ux * vy - uy * vx) * (z - inside[2]) > 0;
    const i = this.corner(first);
    const j = this.corner(second);
    const k = this.corner(third);
    this.tri(i, out ? j : k, out ? k : j);
    if (!fourth) return;
    const l = this.corner(fourth);
    this.tri(i, out ? k : l, out ? l : k);
  }

  /**
   * Rolls the shape downhill until it lies still, puts the contact point under its centre of
   * mass at the origin and turns the direction `along` to +x.
   */
  settle(along?: THREE.Vector3): THREE.BufferGeometry {
    const p = bench.at;
    const end = this.vertices * 3;
    const next = Math.ceil(this.vertices / 600) * 3; // a few hundred points are enough to roll on
    const centre = this.centre();
    const { x, y, z } = centre;
    let [dx, dy, dz] = [0, -1, 0];
    // The height of the centre above the ground falls fastest against the foot's sideways offset.
    for (let step = 0.6; step > 0.01; step *= 0.8) {
      let best = -Infinity;
      let lowest = 0;
      for (let i = 0; i < end; i += next) {
        const d = (p[i] - x) * dx + (p[i + 1] - y) * dy + (p[i + 2] - z) * dz;
        if (d > best) {
          best = d;
          lowest = i;
        }
      }
      const k = step / (best + 0.05);
      dx -= (p[lowest] - x - best * dx) * k;
      dy -= (p[lowest + 1] - y - best * dy) * k;
      dz -= (p[lowest + 2] - z - best * dz) * k;
      const l = Math.hypot(dx, dy, dz);
      dx /= l;
      dy /= l;
      dz /= l;
    }
    const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(dx, dy, dz), new THREE.Vector3(0, -1, 0));
    if (along) {
      const a = along.clone().applyQuaternion(turn);
      turn.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(a.z, a.x)));
    }
    return this.build(turn, centre);
  }

  /** Lays the shape down as it is, optionally turned. */
  build(turn = new THREE.Quaternion(), centre = this.centre()): THREE.BufferGeometry {
    const n = this.vertices * 3;
    const position = turned(bench.at, n, turn, centre);
    const solid = turned(bench.solid, n, turn);
    let floor = Infinity;
    let radius = 0;
    let height = 0;
    for (let i = 0; i < n; i += 3) {
      floor = Math.min(floor, position[i + 1]);
      radius = Math.max(radius, position[i] ** 2 + position[i + 2] ** 2);
    }
    radius = Math.sqrt(radius);
    const fit = Math.min(1, REACH / radius);
    for (let i = 0; i < n; i += 3) {
      position[i] *= fit;
      position[i + 1] = (position[i + 1] - floor) * fit - this.sink;
      position[i + 2] *= fit;
      height = Math.max(height, position[i + 1]);
    }
    radius *= fit;
    const faces = bench.faces.slice(0, this.corners);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(position, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(normals(this.plain ? solid : position, faces), 3));
    g.setAttribute('solid', new THREE.BufferAttribute(solid, 3));
    g.setAttribute('traits', new THREE.BufferAttribute(bench.traits.slice(0, this.vertices * 4), 4));
    g.setIndex(new THREE.BufferAttribute(faces, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, height / 2, 0), Math.hypot(radius, height / 2 + this.sink));
    g.userData = { radius, height };
    return g;
  }

  /** Centre of mass, from the tetrahedra between every face and the origin. */
  private centre() {
    const { at, faces } = bench;
    let [x, y, z, volume] = [0, 0, 0, 0];
    for (let i = 0; i < this.corners; i += 3) {
      const a = faces[i] * 3;
      const b = faces[i + 1] * 3;
      const c = faces[i + 2] * 3;
      const v =
        at[a] * (at[b + 1] * at[c + 2] - at[b + 2] * at[c + 1]) +
        at[a + 1] * (at[b + 2] * at[c] - at[b] * at[c + 2]) +
        at[a + 2] * (at[b] * at[c + 1] - at[b + 1] * at[c]);
      volume += v;
      x += v * (at[a] + at[b] + at[c]);
      y += v * (at[a + 1] + at[b + 1] + at[c + 1]);
      z += v * (at[a + 2] + at[b + 2] + at[c + 2]);
    }
    return new THREE.Vector3(x, y, z).divideScalar(volume * 4);
  }
}

/** A turned copy of `n` numbers, taken relative to `from`. */
function turned(src: Float32Array, n: number, turn: THREE.Quaternion, from = new THREE.Vector3()) {
  const [a, b, c, , d, e, f, , g, h, i] = new THREE.Matrix4().makeRotationFromQuaternion(turn).elements;
  const out = new Float32Array(n);
  for (let k = 0; k < n; k += 3) {
    const x = src[k] - from.x;
    const y = src[k + 1] - from.y;
    const z = src[k + 2] - from.z;
    out[k] = a * x + d * y + g * z;
    out[k + 1] = b * x + e * y + h * z;
    out[k + 2] = c * x + f * y + i * z;
  }
  return out;
}

/** Of every vertex, the mean of its faces by their size. */
function normals(p: Float32Array, faces: Uint16Array) {
  const n = new Float32Array(p.length);
  for (let k = 0; k < faces.length; k += 3) {
    const a = faces[k] * 3;
    const b = faces[k + 1] * 3;
    const c = faces[k + 2] * 3;
    const ux = p[b] - p[a];
    const uy = p[b + 1] - p[a + 1];
    const uz = p[b + 2] - p[a + 2];
    const vx = p[c] - p[a];
    const vy = p[c + 1] - p[a + 1];
    const vz = p[c + 2] - p[a + 2];
    const x = uy * vz - uz * vy;
    const y = uz * vx - ux * vz;
    const z = ux * vy - uy * vx;
    for (let i = k; i < k + 3; i++) {
      const v = faces[i] * 3;
      n[v] += x;
      n[v + 1] += y;
      n[v + 2] += z;
    }
  }
  for (let v = 0; v < n.length; v += 3) {
    const l = Math.sqrt(n[v] ** 2 + n[v + 1] ** 2 + n[v + 2] ** 2) || 1;
    n[v] /= l;
    n[v + 1] /= l;
    n[v + 2] /= l;
  }
  return n;
}

const spheres = new Map<number, { dirs: Vec[]; faces: number[] }>();

/** Evenly spread directions: an icosahedron with every edge cut into `n`. Has 20n² triangles. */
export function sphere(n: number) {
  const known = spheres.get(n);
  if (known) return known;
  const t = (1 + Math.sqrt(5)) / 2;
  const v: Vec[] = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]];
  const f = [0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8, 3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9, 4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1];
  const dirs: Vec[] = [];
  const faces: number[] = [];
  const seen = new Map<number, number>();
  const add = (x: number, y: number, z: number) => {
    const l = Math.hypot(x, y, z);
    const q = (u: number) => Math.round((u / l + 1) * 4000);
    const key = (q(x) * 8192 + q(y)) * 8192 + q(z);
    let i = seen.get(key);
    if (i === undefined) {
      i = dirs.push([x / l, y / l, z / l]) - 1;
      seen.set(key, i);
    }
    return i;
  };
  for (let k = 0; k < f.length; k += 3) {
    const [a, b, c] = [v[f[k]], v[f[k + 1]], v[f[k + 2]]];
    const at = (i: number, j: number) => {
      const w = [n - i - j, i, j];
      return add(...([0, 1, 2].map((d) => (a[d] * w[0] + b[d] * w[1] + c[d] * w[2]) / n) as [number, number, number]));
    };
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n - i; j++) {
        faces.push(at(i, j), at(i + 1, j), at(i, j + 1));
        if (j < n - i - 1) faces.push(at(i + 1, j), at(i + 1, j + 1), at(i, j + 1));
      }
  }
  const made = { dirs, faces };
  spheres.set(n, made);
  return made;
}

/**
 * Skin over rings that run from one pole to the other. `rays` holds whatever is known about each
 * direction round the axis; they need not be even, so that a sharp ridge can have its own rows.
 * `f` gets the way from pole to pole (0…1) and returns the ring there.
 */
export function lathe<T>(form: Form, rings: number, rays: readonly T[], f: (t: number) => (ray: T) => Corner) {
  const row = (t: number, some: readonly T[]) => {
    const ring = f(t);
    return some.map((ray) => form.corner(ring(ray)));
  };
  const n = rays.length;
  const [first] = row(0, rays.slice(0, 1));
  const rows = Array.from({ length: rings - 1 }, (_, r) => row((r + 1) / rings, rays));
  const [last] = row(1, rays.slice(0, 1));
  for (let k = 0; k < n; k++) {
    const l = (k + 1) % n;
    form.tri(first, rows[0][k], rows[0][l]);
    for (let r = 0; r < rings - 2; r++) form.quad(rows[r][k], rows[r + 1][k], rows[r + 1][l], rows[r][l]);
    form.tri(last, rows[rings - 2][l], rows[rings - 2][k]);
  }
}
