import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rgb, type Kit, type Rand } from './kit';
import { leafSheet, type LeafForm } from './leaf';
import { tube } from './tube';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

const LOBES = 5;
/** Half width of a dandelion leaf: narrow at the root, then teeth that point back at it, then a broad tip. */
function runcinate(u: number) {
  const swell = THREE.MathUtils.smoothstep(u, 0.1, 0.62);
  if (u > 0.8) return 0.16 + 0.84 * Math.pow(Math.max(0, (1 - u) / 0.2), 0.8);
  if (u < 0.14) return 0.13;
  const t = ((u - 0.14) / 0.66) * LOBES;
  const back = 1 - (t - Math.floor(t));
  return 0.14 + (0.16 + 0.7 * swell) * Math.pow(back, 1.5) * (t < 1 ? 0.5 : 1);
}

/** A dandelion that found a joint to live in: a flat rosette, one open flower and one bud. */
export function dandelion(kit: Kit, rand: Rand): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, what: number, at: (i: number) => [number, number]) => {
    const n = g.attributes.position.count;
    g.setAttribute('aWeed', new THREE.Float32BufferAttribute(Array.from({ length: n }, (_, i) => [...at(i), what]).flat(), 3));
    for (const k of ['uv', 'aLeaf', 'aRound']) g.deleteAttribute(k);
    parts.push(g);
  };
  const leaves = 11;
  for (let i = 0; i < leaves; i++) {
    const old = 1 - i / leaves;
    const f: LeafForm = { length: 0.55 + 0.42 * old * rand.range(0.8, 1.1), width: 0.22 + 0.06 * old, outline: runcinate, stalk: 0, rows: 46, cols: 2 };
    const g = leafSheet(kit, f, { fold: 0.22, roll: 0.25, bow: -rand.range(0.45, 0.8), twist: rand.near(0, 0.35), wave: 0.018 }, rand);
    g.translate(f.length / 2 + 0.03, 0, 0).rotateZ(0.12 + 0.55 * (1 - old)).rotateY(i * 2.4 + rand.near(0, 0.25));
    const p = g.attributes.position;
    // the lowest leaves are pressed against the bricks
    for (let k = 0; k < p.count; k++) p.setY(k, Math.max(0.012 + 0.004 * i, p.getY(k) + 0.02));
    g.computeVertexNormals();
    const leaf = g.attributes.aLeaf;
    add(g, 0, (k) => [leaf.getX(k), leaf.getY(k)]);
  }
  const stalk = (path: THREE.Vector3[], r: number) => {
    const g = tube(path, { steps: kit.fine(14), sides: kit.fine(7), caps: 0, radius: (t) => r * (1 - 0.15 * t) });
    const round = g.attributes.aRound;
    add(g, 1, (k) => [round.getY(k), 0]);
    return { top: path[path.length - 1], up: path[path.length - 1].clone().sub(path[path.length - 2]).normalize() };
  };
  const head = ({ top, up }: { top: THREE.Vector3; up: THREE.Vector3 }, rings: [count: number, length: number, rise: number][], size: number) => {
    const turn = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), up);
    const pos: number[] = [];
    const at: number[] = [];
    const index: number[] = [];
    const steps = kit.fine(3);
    rings.forEach(([count, length, rise], ring) => {
      for (let i = 0; i < count; i++) {
        const a = ((i + ring * 0.37 + rand.near(0, 0.2)) / count) * Math.PI * 2;
        const long = length * rand.range(0.9, 1.08) * size;
        const w = 0.013 * size;
        const first = pos.length / 3;
        for (let s = 0; s <= steps; s++) {
          const t = s / steps;
          const tilt = rise - 0.5 * t;
          const r = 0.012 + long * t * Math.cos(tilt);
          const y = 0.02 + long * t * Math.sin(tilt);
          for (const e of [-1, 1]) {
            pos.push(...V(Math.cos(a) * r - Math.sin(a) * w * e * (0.5 + 0.6 * t), y, Math.sin(a) * r + Math.cos(a) * w * e * (0.5 + 0.6 * t)).applyQuaternion(turn).add(top).toArray());
            at.push(t, ring / rings.length);
          }
          if (s) index.push(first + s * 2 - 2, first + s * 2, first + s * 2 - 1, first + s * 2 - 1, first + s * 2, first + s * 2 + 1);
        }
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(index);
    g.computeVertexNormals();
    add(g, 2, (k) => [at[k * 2], at[k * 2 + 1]]);
    const cup = tube([top.clone().addScaledVector(up, -0.05 * size), top.clone().addScaledVector(up, 0.035 * size)], { steps: kit.fine(5), sides: kit.fine(9), caps: 0, radius: (t) => (0.022 + 0.03 * Math.sin(Math.min(1, t * 1.4) * 1.57)) * size });
    const round = cup.attributes.aRound;
    add(cup, 1, (k) => [round.getY(k), 1]);
  };
  head(stalk([V(0, 0, 0), V(0.03, 0.2, 0.06), V(0.1, 0.42, 0.14), V(0.15, 0.56, 0.2)], 0.02), [[24, 0.17, 0.12], [20, 0.145, 0.5], [16, 0.11, 0.85], [11, 0.07, 1.2]], 1);
  head(stalk([V(0, 0, 0), V(-0.06, 0.14, -0.02), V(-0.1, 0.27, -0.03)], 0.018), [[12, 0.085, 1.42], [9, 0.075, 1.5]], 1);
  const g = mergeGeometries(parts)!;
  parts.forEach((p) => p.dispose());
  return g;
}

export function weedMaterial(kit: Kit) {
  return kit.surface(
    {
      name: 'weed',
      thin: 0.022,
      relief: true,
      vertexPars: 'attribute vec3 aWeed; varying vec3 vWeed;',
      vertex: 'vWeed = aWeed;',
      fragment: /* glsl */ `
        varying vec3 vWeed;
        float vein(vec2 l){ float side = abs(l.y); return max(smoothstep(.16,.05,side), .55*smoothstep(.80,.95,sin((l.x*1.3-side*.10)*48.))*smoothstep(1.,.4,side)); }
        float relief(vec3 q){ return vWeed.z > .5 ? 0. : -.007*vein(vWeed.xy) + .006*noise(q*17.); }
        void surf(inout Surf s){
          float n = fbm(vQ*4.), f = noise(vQ*36.);
          if(vWeed.z < .5){
            vec3 c = mix(${rgb('#4f6f24')}, ${rgb('#7d9438')}, smoothstep(.3,.7,n));
            c = mix(c, ${rgb('#a9a552')}, .7*smoothstep(.62,.78,n+.10*abs(vWeed.y)));
            c = mix(c, ${rgb('#6d4a2a')}, .8*smoothstep(.74,.84,n+.12*abs(vWeed.y)));
            // the midrib is pale, and wine red near the root
            c = mix(c, mix(${rgb('#8a4d44')}, ${rgb('#b4bd83')}, smoothstep(.0,.45,vWeed.x)), .75*vein(vWeed.xy));
            s.colour = c*(.82+.32*f); s.rough = .62; s.through = c*vec3(.9,1.,.35);
            s.open = mix(.45, 1., smoothstep(.0,.35,vWeed.x));
          } else if(vWeed.z < 1.5){
            vec3 c = mix(${rgb('#9a6a50')}, ${rgb('#9aa55c')}, smoothstep(.1,.7,vWeed.x));
            s.colour = mix(c, ${rgb('#5d7a35')}*(.7+.6*step(.5,fract(vWeed.x*9.))), vWeed.y); s.rough = .6; s.through = vec3(0.);
          } else {
            s.colour = mix(${rgb('#e79a0c')}, ${rgb('#f6cf2c')}, .35+.65*vWeed.x)*(.88+.2*f); s.rough = .7; s.through = s.colour*.55;
          }
        }`,
    },
    { side: THREE.DoubleSide },
  );
}
