import * as THREE from 'three';
import { shadeUniforms } from '../shade';
import type { Clear, Quality } from '../types';
import { AWRY, CORNER, lacquer, type Cut } from './lacquer';
import { Room } from './room';
import { extent } from './table';
import type { View } from './view';

const THICK = 0.95;
/** How far the top curves over at its edge. */
const ROUND = 0.26;
/** What is painted reaches this far; the outermost strip of a larger table is pulled out of it a little. */
const PAINTED = { x: 8.9, z0: -7.5, z1: 10.3 };

/** From outside to inside: how far in, and how far down. */
const PROFILE: [number, number][] = [
  ...Array.from({ length: 7 }, (_, i): [number, number] => {
    const a = (i / 6) * (Math.PI / 2);
    return [ROUND * (1 - Math.sin(a)), ROUND * (1 - Math.cos(a))];
  }),
  [0, 0.48],
  [0, 0.70],
  [0.06, 0.86],
  [0.20, THICK],
];

/** The table top. Its edge and its top are separate groups, for they need not be drawn in the same way. */
function board(half: { x: number; z: number; mid: number }): THREE.BufferGeometry {
  const pos: number[] = [];
  const lay: number[] = [];
  const idx: number[] = [];
  const [c, s] = [Math.cos(AWRY), Math.sin(AWRY)];
  const turned = (x: number, z: number) => [x * c + (z + half.mid) * s, (z + half.mid) * c - x * s];
  const squeeze = (v: number, from: number, end: number, full: number) => (v > from && full > end ? from + ((v - from) * (end - from)) / (full - from) : v);
  const put = (x: number, y: number, z: number, [u, v] = [x, z]) => {
    const [px, pz] = turned(x, z);
    const [ax, az] = turned(u, v);
    pos.push(px, y, pz);
    lay.push(
      Math.sign(ax) * squeeze(Math.abs(ax), half.x - 1.2, PAINTED.x, half.x),
      az < 0 ? -squeeze(-az, half.z - half.mid - 1.2, -PAINTED.z0, half.z - half.mid) : squeeze(az, half.z + half.mid - 1.2, PAINTED.z1, half.z + half.mid),
    );
  };
  // points round the outline, pulled in by `inset`, that show what is painted `shown` from the edge
  const arc = 9;
  const ring = (inset: number, y: number, shown = inset) => {
    const at = (i: number, q: number, by: number): [number, number] => {
      const r = Math.max(0.05, CORNER - by);
      const a = ((q + i / arc) * Math.PI) / 2;
      const [sx, sz] = [q === 0 || q === 3 ? 1 : -1, q < 2 ? 1 : -1];
      return [sx * (half.x - by - r) + r * Math.cos(a), sz * (half.z - by - r) + r * Math.sin(a)];
    };
    for (let q = 0; q < 4; q++) for (let i = 0; i <= arc; i++) {
      const [x, z] = at(i, q, inset);
      put(x, y, z, at(i, q, shown));
    }
  };
  const n = 4 * (arc + 1);
  let far = 0;
  PROFILE.forEach(([inset, down], j) => {
    if (j) far += Math.hypot(inset - PROFILE[j - 1][0], down - PROFILE[j - 1][1]);
    // over the edge the picture goes on as far as a finger that follows it, and there it is folded back
    ring(inset, -down, Math.abs(ROUND - far));
  });
  const quad = (j: number, k: number) => {
    for (let i = 0; i < n; i++) {
      const [a, b] = [j * n + i, j * n + ((i + 1) % n)];
      idx.push(a, b, k * n + i, k * n + i, b, k * n + ((i + 1) % n));
    }
  };
  for (let j = 1; j < PROFILE.length; j++) quad(j - 1, j);
  const edge = idx.length;
  ring(1.2, 0);
  const inner = PROFILE.length;
  quad(inner, 0);
  put(0, 0, 0);
  for (let i = 0; i < n; i++) idx.push((inner + 1) * n, inner * n + ((i + 1) % n), inner * n + i);

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('lay', new THREE.Float32BufferAttribute(lay, 2));
  g.setAttribute('along', new THREE.Float32BufferAttribute(new Float32Array(pos.length), 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.addGroup(0, edge, 0);
  g.addGroup(edge, idx.length - edge, 1);
  return g;
}

/** Indoors there is no wind. `Environment` sets it for every place alike, just before anything is drawn. */
class Calm extends THREE.Object3D {
  override updateMatrixWorld() {
    shadeUniforms.shWind.value.setScalar(0);
    shadeUniforms.shDrift.value.set(0, 0, 1, 0);
  }
}

/** The low table on the kang, and the room round it. */
export class KangTable {
  readonly group = new THREE.Group();
  private top: THREE.Mesh;
  private material: THREE.MeshStandardMaterial;
  private room: Room;

  /** If there is a `picture`, it shows the top of the table. */
  constructor(view: View, private cut: Cut, quality: Quality, picture?: THREE.Material) {
    this.material = lacquer(view, cut);
    this.top = new THREE.Mesh(new THREE.BufferGeometry(), [this.material, picture ?? this.material]);
    this.top.receiveShadow = true;
    this.room = new Room(view, cut, quality);
    this.group.add(new Calm(), this.top, this.room.group);
  }

  /** Cuts the table to size. Says whether it had another before. */
  fit(c: Clear): boolean {
    const { x, z, mid } = extent(c);
    const now = new THREE.Vector3(x, z, mid);
    if (this.cut.kaHalf.value.distanceTo(now) < 0.01) return false;
    this.cut.kaHalf.value.copy(now);
    this.top.geometry.dispose();
    this.top.geometry = board({ x, z, mid });
    return true;
  }

  dispose() {
    this.top.geometry.dispose();
    this.material.dispose();
    this.room.dispose();
  }
}
