import * as THREE from 'three';
import { inOut } from '../timeline';

/** As long as the camera takes to follow when a board of another size is drawn. */
const SECONDS = 0.9;

interface Track {
  /** The matrices as they are drawn. */
  now: Float32Array | number[];
  from: Float32Array;
  to: Float32Array;
  changed(): void;
}

/** When the playing area changes, things move over to their new places instead of jumping there. */
export class Glide {
  private tracks: Track[] = [];
  private k = 1;

  constructor(objects: THREE.Object3D[]) {
    const follow = (now: Track['now'], changed: () => void) => this.tracks.push({ now, from: new Float32Array(now.length), to: new Float32Array(now.length), changed });
    for (const o of objects) {
      o.matrixAutoUpdate = false;
      follow(o.matrix.elements, () => (o.matrixWorldNeedsUpdate = true));
      o.traverse((c) => {
        if (c instanceof THREE.InstancedMesh) follow(c.instanceMatrix.array as Float32Array, () => (c.instanceMatrix.needsUpdate = true));
      });
    }
  }

  /** Before things are given their new places … If that happens twice before the next picture, they still set out from where they were last seen. */
  begin() {
    if (this.k > 0) for (const t of this.tracks) t.from.set(t.now);
  }
  /** … and after: they set out from where they were, unless they are to be there `atOnce`. */
  end(atOnce: boolean) {
    this.k = atOnce ? 1 : 0;
    for (const t of this.tracks) {
      t.to.set(t.now);
      t.changed();
    }
  }

  update(dt: number) {
    if (this.k === 1) return;
    this.k = Math.min(1, this.k + dt / SECONDS);
    const e = inOut(this.k);
    for (const { now, from, to, changed } of this.tracks) {
      for (let i = 0; i < now.length; i++) now[i] = from[i] + (to[i] - from[i]) * e;
      changed();
    }
  }
}
