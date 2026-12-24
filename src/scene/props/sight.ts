import * as THREE from 'three';

/** What is to be out of sight goes this much further out than the window, because the camera leans a little after the pointer. */
const BEYOND = 1.06;
const POINTS = 500;

/**
 * Points spread evenly over the surface of everything solid in a thing, seen from the thing itself, and its six ends:
 * enough to tell how much of it shows, no matter how finely it is modelled.
 */
export function outline(thing: THREE.Object3D): THREE.Vector3[] {
  const corners: THREE.Vector3[] = [];
  /** the surface up to and with each corner, which has a third of its triangle */
  const sums: number[] = [];
  let all = 0;
  const t = new THREE.Triangle();
  const add = (o: THREE.Object3D, at: THREE.Matrix4) => {
    if (o instanceof THREE.Mesh && o.castShadow) {
      const { index, attributes } = o.geometry;
      const n = (index ?? attributes.position).count / 3;
      const step = Math.ceil(n / 3000);
      for (let i = 0; i < n; i += step) {
        const three = [t.a, t.b, t.c].map((v, k) => v.fromBufferAttribute(attributes.position, index ? index.getX(3 * i + k) : 3 * i + k).applyMatrix4(at));
        const part = (t.getArea() * step) / 3;
        for (const v of three) {
          corners.push(v.clone());
          sums.push((all += part));
        }
      }
    }
    for (const c of o.children) {
      c.updateMatrix();
      add(c, at.clone().multiply(c.matrix));
    }
  };
  add(thing, new THREE.Matrix4());
  const out: THREE.Vector3[] = [];
  for (let i = 0, k = 0; i < POINTS; i++) {
    while (sums[k] < ((i + 0.5) / POINTS) * all) k++;
    out.push(corners[k]);
  }
  for (const k of ['x', 'y', 'z'] as const) for (const s of [-1, 1]) out.push(corners.reduce((a, b) => (s * b[k] > s * a[k] ? b : a)));
  return out;
}

/** What bars of the interface that span the whole window cover of its height, above and below. */
export interface Bars {
  top: number;
  bottom: number;
}

/** What shows in the window when the camera has come to rest. */
export class Sight {
  private view = new THREE.Matrix4();
  private sides: THREE.Plane[];
  private v = new THREE.Vector3();

  constructor(
    readonly eye: THREE.PerspectiveCamera,
    private bars: Bars,
  ) {
    this.view.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse);
    const wide = new THREE.Matrix4().makeScale(1 / BEYOND, 1 / BEYOND, 1).multiply(this.view);
    // the first four: right, left, bottom and top
    this.sides = new THREE.Frustum().setFromProjectionMatrix(wide).planes.slice(0, 4);
  }

  /**
   * How much of something the edges of the window and the bars leave, 0 … 1: of the frame it fills, and of itself,
   * should there be little in that. If it may be `behind` the bars, only the window counts.
   */
  share(points: THREE.Vector3[], behind: boolean): number {
    const [low, high] = behind ? [-1, 1] : [2 * this.bars.bottom - 1, 1 - 2 * this.bars.top];
    let [x0, y0, x1, y1, inside] = [Infinity, Infinity, -Infinity, -Infinity, 0];
    for (const p of points) {
      const { x, y } = this.v.copy(p).applyMatrix4(this.view);
      [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
      if (Math.abs(x) < 1 && y > low && y < high) inside++;
    }
    const part = (a: number, b: number, from: number, to: number) => Math.max(0, Math.min(to, b) - Math.max(from, a)) / (b - a);
    return Math.min(inside / points.length, part(x0, x1, -1, 1) * part(y0, y1, low, high));
  }

  /** How far something has to go in a direction until nothing of it shows. */
  way(points: THREE.Vector3[], to: THREE.Vector3): number {
    return Math.min(...this.sides.map((s) => {
      const speed = -s.normal.dot(to);
      return speed > 0 ? Math.max(0, ...points.map((p) => s.distanceToPoint(p) / speed)) : Infinity;
    }));
  }
}
