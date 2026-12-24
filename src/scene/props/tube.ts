import * as THREE from 'three';

export interface TubeSpec {
  /** Radius at t = 0…1 along the path and angle a around it. */
  radius(t: number, a: number): number;
  steps: number;
  sides: number;
  /** Close the ends. The middle of each cap sits this far inside, so a hollow stalk looks hollow. */
  caps?: number;
}

/**
 * Skin around a path. `aRound` holds the angle around it and the place along it; the
 * middles of the caps lie outside 0…1, at -0.2 and 1.2.
 */
export function tube(path: THREE.Vector3[], o: TubeSpec): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(path, false, 'centripetal');
  curve.arcLengthDivisions = 2 * o.steps + 8;
  const frames = curve.computeFrenetFrames(o.steps, false);
  const pos: number[] = [];
  const round: number[] = [];
  const index: number[] = [];
  const n = o.sides + 1;
  const at = new THREE.Vector3();
  for (let i = 0; i <= o.steps; i++) {
    const t = i / o.steps;
    curve.getPointAt(t, at);
    for (let j = 0; j <= o.sides; j++) {
      const a = ((j % o.sides) / o.sides) * Math.PI * 2;
      const r = o.radius(t, a);
      const [c, s] = [Math.cos(a) * r, Math.sin(a) * r];
      const [u, v] = [frames.normals[i], frames.binormals[i]];
      pos.push(at.x + u.x * c + v.x * s, at.y + u.y * c + v.y * s, at.z + u.z * c + v.z * s);
      round.push((j / o.sides) * Math.PI * 2, t);
      if (i && j) {
        const q = i * n + j;
        index.push(q - 1 - n, q - n, q - 1, q - n, q, q - 1);
      }
    }
  }
  if (o.caps !== undefined)
    for (const end of [0, 1]) {
      // A cap has its own rim, so that the edge stays sharp.
      const rim = pos.length / 3;
      const from = end * o.steps * n;
      for (let j = 0; j <= o.sides; j++) {
        pos.push(...pos.slice((from + j) * 3, (from + j) * 3 + 3));
        round.push((j / o.sides) * Math.PI * 2, end);
      }
      curve.getPointAt(end, at).addScaledVector(frames.tangents[end * o.steps], end ? -o.caps : o.caps);
      pos.push(at.x, at.y, at.z);
      round.push(0, end ? 1.2 : -0.2);
      for (let j = 0; j < o.sides; j++) index.push(rim + o.sides + 1, ...(end ? [rim + j, rim + j + 1] : [rim + j + 1, rim + j]));
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aRound', new THREE.Float32BufferAttribute(round, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  const normal = g.attributes.normal;
  for (let i = 0; i <= o.steps; i++) {
    const [a, b] = [i * n, i * n + o.sides];
    const v = new THREE.Vector3().fromBufferAttribute(normal, a).add(new THREE.Vector3().fromBufferAttribute(normal, b)).normalize();
    normal.setXYZ(a, v.x, v.y, v.z);
    normal.setXYZ(b, v.x, v.y, v.z);
  }
  return g;
}
