import * as THREE from 'three';
import { join, type Rect } from '../ground/painter';

interface Was {
  key: number;
  /** the ground on which it shows, or null for litter, which lies everywhere */
  on: Rect | null;
  round: number;
}

const lies = (elements: number[]) => elements.reduce((k, e) => k * 1.37 + e, 0);

/** A number that changes whenever a thing is moved, turned or bent, or shows more or less of itself. */
function signature(m: THREE.Mesh): number {
  let k = lies(m.matrixWorld.elements);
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
  private was = new Map<object, Was>();
  /** The shadows that have been drawn, if any, are no longer good. */
  private stale = true;
  private round = 0;
  private ball = new THREE.Sphere();
  private at = new THREE.Matrix4();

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
    const watch = (thing: object, key: number, place: () => Rect | null) => {
      const old = this.was.get(thing);
      if (old) old.round = this.round;
      if (old?.key === key && !all) return;
      if (old) change(old.on);
      const on = place();
      change(on);
      this.was.set(thing, { key, on, round: this.round });
    };
    const each = (o: THREE.Object3D) => {
      if (!(o instanceof THREE.Mesh) || !o.castShadow) return;
      const under = (at: THREE.Matrix4) => {
        this.ball.copy(o.geometry.boundingSphere!).applyMatrix4(at);
        return cast(this.ball.center, this.ball.radius);
      };
      if (o instanceof THREE.InstancedMesh && o.userData.apart) {
        // Drawn together, but things by themselves.
        if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
        (o.userData.apart as object[]).forEach((thing, i) => {
          o.getMatrixAt(i, this.at);
          watch(thing, lies(this.at.elements), () => under(this.at));
        });
        return;
      }
      watch(o, signature(o), () => {
        if (o instanceof THREE.InstancedMesh) return null;
        // What is never culled is what changes its shape, and has no size worked out for it.
        if (!o.geometry.boundingSphere || !o.frustumCulled) o.geometry.computeBoundingSphere();
        return under(o.matrixWorld);
      });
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
