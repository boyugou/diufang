import * as THREE from 'three';
import { KangTable } from './ground/kangtable';
import { lacquer } from './ground/lacquer';
import { AHEAD, NEAR, type GroundKind, type Rect } from './ground/painter';
import { Plate } from './ground/plate';
import { Table } from './ground/table';
import { groundMaterial, type View } from './ground/view';
import type { Clear, Quality } from './types';

export type { GroundKind } from './ground/painter';
export { wordTexture } from './ground/words';

const FAR = 70;
/** How closely the mesh follows the furrows. On a slow machine they are only painted. */
const GAP = { high: 0.035, mid: 0.05 };

/** Lines of a grid that is fine between two places and gets coarser beyond them. */
function rule(from: number, to: number, gap: number): number[] {
  const mid: number[] = [];
  const n = Math.ceil((to - from) / gap);
  for (let i = 0; i <= n; i++) mid.push(from + ((to - from) * i) / n);
  const out = (start: number, sign: number) => {
    const a: number[] = [];
    let step = gap;
    let x = start;
    while (x * sign < FAR) a.push((x = sign * Math.min(FAR, x * sign + (step = Math.min(step * 1.16, 6)))));
    return a;
  };
  return [...out(from, -1).reverse(), ...mid, ...out(to, 1)];
}

function sheet(gap: number, fine: Rect): THREE.BufferGeometry {
  const xs = rule(fine.x0, fine.x1, gap);
  const zs = rule(fine.z0, fine.z1, gap);
  const pos = new Float32Array(xs.length * zs.length * 3);
  let k = 0;
  for (const z of zs) for (const x of xs) {
    pos[k] = x;
    pos[k + 2] = z;
    k += 3;
  }
  const w = xs.length;
  const idx = new Uint32Array((w - 1) * (zs.length - 1) * 6);
  k = 0;
  for (let j = 0; j < zs.length - 1; j++) for (let i = 0; i < w - 1; i++) {
    const a = j * w + i;
    idx.set([a, a + w, a + 1, a + 1, a + w, a + w + 1], k);
    k += 6;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), FAR * 1.5);
  return g;
}

/** The mesh of the open ground, which is only fine where something is drawn. */
export class Folds {
  readonly flat = sheet(6, { x0: -6, z0: -6, x1: 6, z1: 6 });
  bent = this.flat;
  /** where the furrows are deep enough to bend the mesh */
  private fine: Rect = { x0: 0, z0: 0, x1: 0, z1: 0 };
  private gap = 0;

  /** Tells where something is drawn, for only there does the mesh follow the furrows. */
  drawnOn(rects: Rect[], quality: Quality) {
    if (quality === 'low') return;
    // It only ever grows: making a new one would be felt each time the title comes and goes.
    const all = [...rects, this.fine];
    const lo = (k: 'x0' | 'z0', end: number) => Math.max(end, Math.min(-4, ...all.map((r) => r[k])));
    const hi = (k: 'x1' | 'z1', end: number) => Math.min(end, Math.max(4, ...all.map((r) => r[k])));
    const fine = { x0: lo('x0', -NEAR), z0: lo('z0', AHEAD - NEAR), x1: hi('x1', NEAR), z1: hi('z1', AHEAD + NEAR) };
    const gap = GAP[quality];
    if (gap === this.gap && (Object.keys(fine) as (keyof Rect)[]).every((k) => fine[k] === this.fine[k])) return;
    Object.assign(this, { fine, gap });
    if (this.bent !== this.flat) this.bent.dispose();
    this.bent = sheet(gap, fine);
  }

  dispose() {
    this.bent.dispose();
    this.flat.dispose();
  }
}

/** The ground of one scene as it is shown at one level of quality. */
export class Ground {
  readonly group = new THREE.Group();
  /** On slow machines the ground is a picture that is only taken again where something moves. */
  readonly plate: Plate | null = null;
  private floor: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> | null = null;
  private table: Table | null = null;
  private kang: KangTable | null = null;

  /** `lit` is how much light reaches things in the open. */
  constructor(
    renderer: THREE.WebGLRenderer,
    private view: View,
    private folds: Folds,
    kind: GroundKind,
    quality: Quality,
    lit: THREE.Color,
  ) {
    if (kind === 'kang') {
      const cut = { kaHalf: { value: new THREE.Vector3() } };
      if (quality === 'low') this.plate = new Plate(renderer, view, true, lacquer(view, cut, true));
      this.kang = new KangTable(view, cut, quality, this.plate?.top);
    } else if (quality === 'low') this.plate = new Plate(renderer, view, kind === 'slate');
    if (kind === 'slate') this.table = new Table(renderer, view, quality, lit, this.plate?.top);
    else if (!this.kang && !this.plate) {
      this.floor = new THREE.Mesh(folds.flat, groundMaterial(view, { bent: true }));
      this.floor.receiveShadow = true;
      this.floor.matrixAutoUpdate = false;
    }
    this.group.add((this.table?.group ?? this.kang?.group ?? this.plate?.floor ?? this.floor)!);
    // After the stones, so that no chip works out ground that they hide, and before the shade that props bring for it.
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh) o.renderOrder ||= 0.5;
    });
  }

  /** Starts building the programs that are not built along with the rest of the scene. */
  compile(scene: THREE.Scene) {
    this.plate?.compile(scene);
    this.table?.compile();
  }

  /** The table is cut to the playing area; bare ground goes on for ever. */
  setClear(c: Clear) {
    this.table?.fit(c);
    if (this.kang?.fit(c)) this.plate?.touch();
  }

  /** Paints what lies around the table, if that has changed. Says whether it had. */
  paint(): boolean {
    return this.table?.paint() ?? false;
  }

  /**
   * Seen from a low angle the furrows need real depth. Seen from above nobody can tell, and
   * a mesh that fine makes the ground twice as dear, so it is flattened on the way up.
   */
  seenFrom(elevation: number) {
    if (!this.floor) return;
    const lift = 1 - THREE.MathUtils.smoothstep(elevation, 0.7, 0.95);
    this.view.gLift.value = lift;
    this.floor.geometry = lift > 0 ? this.folds.bent : this.folds.flat;
  }

  dispose() {
    this.group.removeFromParent();
    this.table?.dispose();
    this.kang?.dispose();
    this.plate?.dispose();
    this.floor?.material.dispose();
  }
}
