import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rgb, type Kit, type Rand } from './kit';
import { tube } from './tube';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const AHEAD = V(1, 0, 0);

/** `aEar`: 0 for a husk, 1 for an awn, 2 for the stalk, 3 for its leaf, and a seed. */
function tell(g: THREE.BufferGeometry, part: number, seed: number) {
  const n = g.attributes.position.count;
  const all = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) all.set([part, seed], i * 2);
  g.setAttribute('aEar', new THREE.BufferAttribute(all, 2));
  return g;
}

/** A husk with the grain in it: a pointed boat with a keel, its tip at +x. */
function husk(kit: Kit) {
  const g = tube([V(0, 0, 0), V(0.08, 0.009, 0), V(0.17, 0.008, 0), V(0.245, 0, 0)], {
    steps: kit.fine(5, 3),
    sides: kit.fine(5, 4),
    radius: (t) => 0.004 + Math.pow(Math.sin(Math.PI * Math.min(1, 0.06 + t * 0.94)), 0.75) * 0.5,
  });
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i), p.getY(i) * 0.082, p.getZ(i) * 0.086);
  g.computeVertexNormals();
  return g;
}

/**
 * One ear of bearded wheat with a length of its stalk, along a line on the ground. Spikelets sit left and right in turn, and
 * every one of them carries awns as long as the ear itself, which hold it a little off the ground.
 */
function ear(kit: Kit, line: THREE.Vector3[], o: { long: number; roll: number; leaf: boolean }, rand: Rand): THREE.BufferGeometry[] {
  const parts: THREE.BufferGeometry[] = [];
  const path = new THREE.CatmullRomCurve3(line, false, 'centripetal');
  const all = path.getLength();
  const from = 1 - o.long / all;
  const boat = husk(kit);
  const q = new THREE.Quaternion();
  const many = 21;
  for (let i = 0; i < many; i++) {
    const t = i / (many - 1);
    const at = path.getPointAt(from + (1 - from) * t * 0.985);
    const along = path.getTangentAt(Math.min(1, from + (1 - from) * t));
    const over = V(-along.z, 0, along.x).normalize().applyAxisAngle(along, o.roll);
    const out = V(0, 0, 0).crossVectors(over, along).normalize();
    const side = i % 2 ? 1 : -1;
    const size = (0.74 + 0.4 * Math.sin(Math.PI * Math.min(1, 0.16 + t * 0.9))) * rand.range(0.94, 1.06);
    for (const [spread, lift] of [[0.36, 0], [0.15, 0.26], [0.18, -0.26]]) {
      const way = along.clone().addScaledVector(over, side * spread + rand.near(0, 0.05)).addScaledVector(out, lift + rand.near(0, 0.05)).normalize();
      const root = at.clone().addScaledVector(over, side * 0.024).addScaledVector(out, lift * 0.075);
      const seed = rand.next();
      const g = boat.clone().applyQuaternion(q.setFromUnitVectors(AHEAD, way)).scale(size, size, size).translate(root.x, root.y, root.z);
      // of those on the underside only the awns show
      if (lift < 0) g.dispose();
      else parts.push(tell(g, 0, seed));
      if (rand.next() > 0.86) continue;
      const tip = root.clone().addScaledVector(way, 0.23 * size);
      const reach = rand.range(0.85, 1.15) * (0.8 + 0.3 * Math.sin(Math.PI * t));
      const straight = along.clone().lerp(way, 0.62).normalize();
      const end = tip.clone().addScaledVector(straight, reach).addScaledVector(over, side * rand.range(0, 0.16)).add(V(0, rand.near(0.02, 0.09), 0));
      end.y = Math.max(0.012, end.y);
      const middle = tip.clone().lerp(end, 0.5).addScaledVector(over, -side * rand.range(0, 0.035));
      parts.push(tell(tube([tip, middle, end], { steps: kit.fine(3, 2), sides: 3, radius: (u) => 0.0068 * (1 - 0.8 * u) }), 1, seed));
    }
  }
  boat.dispose();
  const node = rand.range(0.28, 0.4);
  const stalk = path.getSpacedPoints(12).map((p) => p.clone());
  parts.push(tell(tube(stalk, { steps: kit.fine(26, 8), sides: kit.fine(7, 4), caps: 0.03, radius: (t) => 0.023 - 0.008 * t + 0.011 * Math.exp(-Math.pow((t - node) * all * 11, 2)) }), 2, node));
  if (o.leaf) parts.push(tell(blade(kit, path, node, rand), 3, rand.next()));
  return parts;
}

/** The leaf that sat below the ear: dry, narrow, and turned over once. */
function blade(kit: Kit, path: THREE.CatmullRomCurve3, node: number, rand: Rand): THREE.BufferGeometry {
  const steps = kit.fine(12, 4);
  const pos: number[] = [];
  const round: number[] = [];
  const index: number[] = [];
  const at = path.getPointAt(node);
  const way = path.getTangentAt(node);
  const bend = rand.sign() * rand.range(0.9, 1.3);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const half = 0.055 * Math.pow(1 - t, 0.6) * (0.55 + 0.45 * Math.min(1, t * 8));
    const turn = 0.5 + 3.4 * THREE.MathUtils.smoothstep(t, 0.25, 0.8);
    const over = V(-way.z, 0, way.x).multiplyScalar(Math.cos(turn) * half).add(V(0, Math.sin(turn) * half, 0));
    for (const e of [-1, 1]) {
      pos.push(at.x + over.x * e, Math.max(0.008, at.y + over.y * e), at.z + over.z * e);
      round.push(e, t);
    }
    if (i) index.push(2 * i - 2, 2 * i - 1, 2 * i, 2 * i - 1, 2 * i + 1, 2 * i);
    at.addScaledVector(way, 1.5 / steps);
    at.y = THREE.MathUtils.lerp(at.y, 0.05 + 0.1 * Math.sin(t * 3), 0.3);
    way.applyAxisAngle(V(0, 1, 0), bend / steps);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aRound', new THREE.Float32BufferAttribute(round, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** Three ears that somebody dropped, lying across each other with their beards towards +x. */
export function ears(kit: Kit, rand: Rand): THREE.BufferGeometry {
  const parts = [
    ...ear(kit, [V(-2.3, 0.03, 0.34), V(-1.5, 0.05, 0.26), V(-0.7, 0.06, 0.1), V(-0.1, 0.07, 0.02), V(0.5, 0.07, 0.05)], { long: 1.3, roll: 0.12, leaf: true }, rand),
    ...ear(kit, [V(-2, 0.03, -0.3), V(-1.3, 0.11, -0.08), V(-0.7, 0.16, 0.14), V(-0.15, 0.13, 0.33), V(0.35, 0.08, 0.56)], { long: 1.2, roll: -0.3, leaf: false }, rand),
    ...ear(kit, [V(-1.8, 0.03, -0.5), V(-1.2, 0.04, -0.36), V(-0.6, 0.06, -0.29), V(0, 0.07, -0.31), V(0.45, 0.07, -0.4)], { long: 1.12, roll: 0.35, leaf: false }, rand),
  ];
  const g = kit.keep(mergeGeometries(parts)!);
  for (const p of parts) p.dispose();
  return g;
}

export function earMaterial(kit: Kit) {
  return kit.surface(
    {
      name: 'ears',
      vertexPars: 'attribute vec2 aRound; attribute vec2 aEar; varying vec2 vRound; varying vec2 vEar;',
      vertex: 'vRound = aRound; vEar = aEar;',
      fragment: /* glsl */ `
        varying vec2 vRound; varying vec2 vEar;
        void surf(inout Surf s){
          float t = vRound.y, seed = vEar.y, f = noise(vec3(vRound.x*8., t*16., seed*40.)), n = noise(vQ*7.);
          vec3 c;
          s.rough = .55;
          if(vEar.x < .5){
            // the nerves of the husk run to its tip, and its rim is dry skin
            float nerve = .5+.5*cos(vRound.x*8.);
            c = mix(${rgb('#e7c988')}, ${rgb('#c59b50')}, .6*seed+.4*n);
            c = mix(c, ${rgb('#f4e3b6')}, .35*nerve*smoothstep(.12,.5,t)*(1.-smoothstep(.75,1.,t)));
            c = mix(c, ${rgb('#8f6731')}, .65*smoothstep(.24,.0,t) + .25*smoothstep(.86,1.,t));
            s.open = .45+.55*smoothstep(.05,.5,t);
          } else if(vEar.x < 1.5){
            c = mix(${rgb('#d8b56e')}, ${rgb('#f0dcaa')}, t*.7+.3*seed);
          } else if(vEar.x < 2.5){
            c = mix(${rgb('#ead299')}, ${rgb('#cfa75c')}, .6*f+.3*n);
            float joint = (t-seed)*60.;
            c = mix(c, ${rgb('#8a6535')}, .75*exp(-joint*joint));
            c *= 1.-.9*smoothstep(.02,.12, max(-t, t-1.));
            s.rough = .42;
          } else {
            c = mix(${rgb('#dcc48b')}, ${rgb('#b8955a')}, .5+.5*sin(vRound.x*14.)*.6+.3*(f-.5));
            s.rough = .7;
          }
          s.colour = c*(.9+.2*f);
        }`,
    },
    { side: THREE.DoubleSide },
  );
}
