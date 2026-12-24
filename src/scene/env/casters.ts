import * as THREE from 'three';
import { join, type Rect } from '../ground/painter';

interface Was {
  key: number;
  /** the ground on which it shows, or null for litter, which lies everywhere */
  on: Rect | null;
  round: number;
}

/** A number that changes whenever a thing is moved, turned or bent, or shows more or less of itself. */
function signature(m: THREE.Mesh): number {
  let k = 0;
  for (const e of m.matrixWorld.elements) k = k * 1.37 + e;
  const { attributes, drawRange } = m.geometry;
  k += (attributes.position as THREE.BufferAttribute).version * 0.37 + drawRange.start + Math.min(drawRange.count, 1e6);
  return m instanceof THREE.InstancedMesh ? k + m.instanceMatrix.version * 0.61 + m.count : k;
}

/** Watches things that throw a shadow, so that shadows are only drawn again when one of them has moved. */
export class Casters {
  /** The ground on which single things have changed since the last look. */
  where: Rect | null = null;
  /** Whether litter has been moved. */
  litter = false;
  private was = new Map<THREE.Mesh, Was>();
  /** The shadows that have been drawn, if any, are no longer good. */
  private stale = true;
  private round = 0;
  private ball = new THREE.Sphere();

  /** Says whether anything among `roots` has moved. `cast` tells on which ground something at `at`, with radius `r`, shows. */
  look(roots: THREE.Object3D[], cast: (at: THREE.Vector3, r: number) => Rect): boolean {
    this.round++;
    this.where = null;
    this.litter = false;
    const all = this.stale;
    this.stale = false;
    let moved = all; // even if there is nothing: a map that has never been drawn is black
    const change = (on: Rect | null) => {
      moved = true;
      if (on) this.where = join(this.where, on);
      else this.litter = true;
    };
    const each = (o: THREE.Object3D) => {
      if (!(o instanceof THREE.Mesh) || !o.castShadow) return;
      const key = signature(o);
      const old = this.was.get(o);
      if (old) old.round = this.round;
      if (old?.key === key && !all) return;
      if (old) change(old.on);
      let on: Rect | null = null;
      if (!(o instanceof THREE.InstancedMesh)) {
        // What is never culled is what changes its shape, and has no size worked out for it.
        if (!o.geometry.boundingSphere || !o.frustumCulled) o.geometry.computeBoundingSphere();
        this.ball.copy(o.geometry.boundingSphere!).applyMatrix4(o.matrixWorld);
        on = cast(this.ball.center, this.ball.radius);
      }
      change(on);
      this.was.set(o, { key, on, round: this.round });
    };
    for (const r of roots) r.traverseVisible(each);
    for (const [o, w] of this.was) {
      if (w.round === this.round) continue;
      change(w.on);
      this.was.delete(o);
    }
    return moved;
  }

  /** Has everything drawn again the next time, moved or not. */
  forget() {
    this.stale = true;
  }
}
