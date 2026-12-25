import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * A skin over rows and columns of corners. `at` says where the corner is that lies `u` of the way round and `v` of the
 * way along, both 0 … 1. If it closes on itself `round`, its last column is its first. `aRound` holds the angle and the
 * way along, as with a `tube`.
 */
export function net(rows: number, cols: number, at: (u: number, v: number, out: THREE.Vector3) => void, round = false): THREE.BufferGeometry {
  const pos: number[] = [];
  const where: number[] = [];
  const index: number[] = [];
  const p = new THREE.Vector3();
  const n = cols + 1;
  for (let i = 0; i <= rows; i++)
    for (let j = 0; j <= cols; j++) {
      at(round ? (j % cols) / cols : j / cols, i / rows, p);
      pos.push(p.x, p.y, p.z);
      where.push((j / cols) * Math.PI * 2, i / rows);
      if (i && j) {
        const q = (i - 1) * n + j - 1;
        index.push(q, q + n, q + 1, q + 1, q + n, q + n + 1);
      }
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aRound', new THREE.Float32BufferAttribute(where, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  if (!round) return g;
  // The seam's two edges each saw only one side.
  const { normal } = g.attributes;
  const other = new THREE.Vector3();
  for (let i = 0; i <= rows; i++) {
    const [a, b] = [i * n, i * n + cols];
    p.fromBufferAttribute(normal, a).add(other.fromBufferAttribute(normal, b)).normalize();
    for (const k of [a, b]) normal.setXYZ(k, p.x, p.y, p.z);
  }
  return g;
}

/** Turns a line of [radius, height], from the bottom up its outside, round the vertical. A point listed twice makes an edge. */
export function lathe(line: [number, number][], sides: number): THREE.BufferGeometry {
  const runs: [number, number][][] = [[line[0]]];
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]];
    if (a[0] === b[0] && a[1] === b[1]) runs.push([b]);
    else runs[runs.length - 1].push(b);
  }
  return join(runs.map((run) => net(run.length - 1, sides, (u, v, p) => {
    const [r, y] = run[Math.round(v * (run.length - 1))];
    p.set(Math.cos(u * Math.PI * 2) * r, y, Math.sin(u * Math.PI * 2) * r);
  }, true)));
}

/**
 * Makes a shape ready to be merged with others that are drawn with the same material. `aWhat` holds which part of the
 * whole it is, the two numbers of `aRound`, and one that is its `own`.
 */
export function part(g: THREE.BufferGeometry, what: number, own = 0): THREE.BufferGeometry {
  const { position, aRound } = g.attributes;
  const a = new Float32Array(position.count * 4);
  for (let i = 0; i < position.count; i++) a.set([what, aRound?.getX(i) ?? 0, aRound?.getY(i) ?? 0, own], i * 4);
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  return g.setAttribute('aWhat', new THREE.BufferAttribute(a, 4));
}

/** Several shapes as one, so that they cost one call to draw. */
export function join(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const g = mergeGeometries(parts)!;
  for (const p of parts) p.dispose();
  return g;
}
