import * as THREE from 'three';
import type { Quality } from '../types';
import { cells, surface, type Kind } from './surface';

/** One of many. It is a mesh only to say where it is and what shape it has: it is never drawn itself. */
interface Member {
  piece: THREE.Mesh;
  /** the earth on it and what it looks like, as they stand in the table behind its turn */
  look: number[];
  changed: boolean;
  /** place, turn and size as they were last passed on */
  was: number[];
}

/** Those that have the same shape. */
interface Rank {
  mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.Material>;
  /** the first of their rows in the table */
  first: THREE.IUniform<number>;
  members: Member[];
}

const NOTHING = new THREE.MeshBasicMaterial();
const half = THREE.DataUtils.toHalfFloat;
const matrix = new THREE.Matrix4();

/** Pieces of one kind of which there are so many that drawing each by itself would take too long. All that have the same shape are drawn at once. */
export class Ranks extends THREE.Group {
  private members: Member[] = [];
  private ranks = new Map<THREE.BufferGeometry, Rank>();
  private table: THREE.IUniform<THREE.DataTexture | null> = { value: null };
  /** somebody has come or gone */
  private stale = false;

  constructor(
    private kind: Kind,
    private quality: Quality,
  ) {
    super();
  }

  /** One more piece, and how to put so much earth of some colour on it. */
  enlist(seed: number, shape: THREE.BufferGeometry): { piece: THREE.Mesh; dust(k: number, earth: THREE.Color): void } {
    const m: Member = { piece: new THREE.Mesh(shape, NOTHING), look: [0, 0, 0, 0, ...cells(this.kind.dress(seed, shape))], changed: true, was: [] };
    this.members.push(m);
    this.stale = true;
    const dust = (k: number, { r, g, b }: THREE.Color) =>
      [r, g, b, k].forEach((v, i) => {
        m.changed ||= m.look[i] !== v;
        m.look[i] = v;
      });
    return { piece: m.piece, dust };
  }

  /** Without a piece, all of them go. */
  dismiss(piece?: THREE.Mesh) {
    this.members = this.members.filter((m) => piece && m.piece !== piece);
    this.stale = true;
  }

  private rank(shape: THREE.BufferGeometry, count: number): Rank {
    const old = this.ranks.get(shape);
    if (old && old.mesh.instanceMatrix.count >= count) return old;
    const first = old?.first ?? { value: 0 };
    const material = old?.mesh.material ?? surface(this.kind, shape, this.kind.dress(0, shape), this.quality, { table: this.table, first });
    const mesh = new THREE.InstancedMesh(shape, material, Math.ceil(count / 8) * 8);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.castShadow = mesh.receiveShadow = true;
    // They lie all over the board, so some of them can always be seen.
    mesh.frustumCulled = false;
    if (old) {
      this.remove(old.mesh);
      old.mesh.dispose();
    }
    this.add(mesh);
    const rank = { mesh, first, members: [] };
    this.ranks.set(shape, rank);
    return rank;
  }

  /** Has all of one shape stand next to each other in the table. */
  private line() {
    this.stale = false;
    const { members, table } = this;
    const shapes = new Map<THREE.BufferGeometry, Member[]>();
    for (const m of members) {
      const same = shapes.get(m.piece.geometry);
      if (same) same.push(m);
      else shapes.set(m.piece.geometry, [m]);
      Object.assign(m, { was: [], changed: true });
    }
    if (members.length) {
      const [width, height] = [1 + members[0].look.length / 4, Math.ceil(members.length / 64) * 64];
      const old = table.value?.image;
      if (!old || old.height < height) {
        table.value?.dispose();
        table.value = new THREE.DataTexture(new Uint16Array(width * height * 4), width, height, THREE.RGBAFormat, THREE.HalfFloatType);
      }
    }
    for (const r of this.ranks.values()) r.members = [];
    let row = 0;
    for (const [shape, those] of shapes) {
      const rank = this.rank(shape, those.length);
      rank.members = those;
      rank.first.value = row;
      row += those.length;
    }
    for (const { mesh, members } of this.ranks.values()) {
      mesh.count = members.length;
      mesh.userData.apart = members;
    }
  }

  /** Passes on where everyone is now and what it looks like. */
  private report() {
    if (this.stale) this.line();
    const texture = this.table.value;
    if (!texture) return;
    const { data, width } = texture.image as unknown as { data: Uint16Array; width: number };
    for (const { mesh, first, members } of this.ranks.values())
      members.forEach((m, i) => {
        const { position: p, quaternion: t, scale: s } = m.piece;
        const { was: w } = m;
        const at = (first.value + i) * width * 4;
        if (w[0] !== p.x || w[1] !== p.y || w[2] !== p.z || w[3] !== t.x || w[4] !== t.y || w[5] !== t.z || w[6] !== t.w || w[7] !== s.x) {
          m.was = [p.x, p.y, p.z, t.x, t.y, t.z, t.w, s.x];
          mesh.setMatrixAt(i, matrix.compose(p, t, s));
          mesh.instanceMatrix.needsUpdate = true;
          for (let k = 0; k < 4; k++) data[at + k] = half(m.was[3 + k]);
          texture.needsUpdate = true;
        }
        if (!m.changed) return;
        m.changed = false;
        m.look.forEach((v, k) => (data[at + 4 + k] = half(v)));
        texture.needsUpdate = true;
      });
  }

  /** Whoever wants to draw or to look at a scene asks everything in it for its place first. */
  override updateMatrixWorld(force?: boolean) {
    this.report();
    super.updateMatrixWorld(force);
  }

  dispose() {
    for (const { mesh } of this.ranks.values()) {
      mesh.material.dispose();
      mesh.dispose();
    }
    this.table.value?.dispose();
  }
}
