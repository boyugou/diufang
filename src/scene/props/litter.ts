import * as THREE from 'three';
import { ORDER, type Kit } from './kit';
import type { Layout, Spot } from './layout';

/** How a copy lies: `turn` is about the vertical and comes last, after `pitch` (about x) and `bank` (about z). */
export interface Lie {
  turn?: number;
  pitch?: number;
  bank?: number;
  size?: number;
}

const e = new THREE.Euler(0, 0, 0, 'YXZ');
const q = new THREE.Quaternion();
const s = new THREE.Vector3();
const p = new THREE.Vector3();
export function pose(m: THREE.Matrix4, x: number, y: number, z: number, { turn = 0, pitch = 0, bank = 0, size = 1 }: Lie) {
  return m.compose(p.set(x, y, z), q.setFromEuler(e.set(pitch, turn, bank)), s.setScalar(size));
}

/** Four numbers for the material of a copy. */
export type Kind = [number, number, number, number];

interface Habit {
  /** One of so many that some can be left out where drawing is dear. */
  strewn?: boolean;
  /** It keeps its shadow at any quality. Flat things may do without: the dark patch beneath them is nearly as good. */
  tall?: boolean;
}

/** Many copies of a few shapes. Each copy carries four numbers its material may read as `aKind`. */
export class Litter {
  readonly object = new THREE.Group();
  readonly meshes: THREE.InstancedMesh[];
  private reach: number[];
  private layout!: Layout;
  private m = new THREE.Matrix4();
  private dealt = 0;

  constructor(
    private kit: Kit,
    readonly shapes: THREE.BufferGeometry[],
    material: THREE.Material,
    private capacity: number,
    private habit: Habit = {},
  ) {
    this.meshes = shapes.map((g) => {
      kit.keep(g);
      g.setAttribute('aKind', new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4));
      const mesh = kit.keep(new THREE.InstancedMesh(g, material, capacity));
      mesh.receiveShadow = true;
      mesh.castShadow = habit.tall || !kit.light;
      mesh.renderOrder = ORDER.solid;
      mesh.count = 0;
      return mesh;
    });
    this.reach = shapes.map((g) => {
      g.computeBoundingBox();
      const { min, max } = g.boundingBox!;
      return Math.max(-min.x, max.x, -min.z, max.z);
    });
    this.object.add(...this.meshes);
  }

  begin(l: Layout) {
    this.layout = l;
    this.dealt = 0;
    for (const m of this.meshes) m.count = 0;
  }
  /**
   * `shade` is the dark patch on the ground beneath it: half sizes and strength. One that would lie on
   * words keeps its number but has no size, so that it is the same one that comes back when they go.
   * A shape that is not made at this quality is stood in for by another.
   */
  put(shape: number, { x, z }: Spot, o: Lie, kind: Kind, shade?: [number, number, number], y = 0) {
    if (this.habit.strewn && !this.kit.keeps(this.dealt++, this.layout.near(x, z))) return;
    const i = shape % this.meshes.length;
    const mesh = this.meshes[i];
    if (mesh.count >= this.capacity) return;
    const size = this.layout.blank(x, z, 0.6 * this.reach[i]) ? (o.size ?? 1) : 0;
    mesh.setMatrixAt(mesh.count, pose(this.m, x, y, z, { ...o, size }));
    (mesh.geometry.attributes.aKind as THREE.InstancedBufferAttribute).setXYZW(mesh.count, ...kind);
    mesh.count++;
    if (shade) this.layout.touch({ x, z, size }, shade[0], shade[1], o.turn ?? 0, shade[2]);
  }
  done() {
    for (const m of this.meshes) {
      m.geometry.attributes.aKind.needsUpdate = true;
      m.visible = m.count > 0;
      m.computeBoundingSphere();
      // while things move over to these places they may still be some way off
      m.boundingSphere!.radius += 1;
    }
  }
}
