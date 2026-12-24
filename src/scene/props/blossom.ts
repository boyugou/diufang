import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rest, rgb, type Kit, type Rand } from './kit';
import { leafGeometry, leafSheet, type Curl, type LeafForm } from './leaf';
import { tube } from './tube';

const round = (u: number) => Math.sqrt(Math.max(0, 1 - Math.pow(2 * u - 1, 2)));
/** The broad upright petal at the back, narrowed to a claw, with a notch at its tip. */
const BANNER: LeafForm = { length: 0.33, width: 0.36, outline: (u) => 0.1 + 0.9 * Math.pow(round(0.004 + u * 0.985), 0.9) * (u > 0.93 ? 1 - (u - 0.93) * 3 : 1), stalk: 0, rows: 15, cols: 6 };
const WING: LeafForm = { length: 0.28, width: 0.15, outline: (u) => 0.14 + 0.86 * Math.pow(round(u * 0.99), 0.85) * (0.55 + 0.45 * u), stalk: 0, rows: 11, cols: 3 };
const KEEL: LeafForm = { length: 0.25, width: 0.24, outline: (u) => 0.1 + 0.9 * Math.pow(round(u * 0.99), 0.9), stalk: 0, rows: 10, cols: 4 };

/** Whole flowers, lying as they fall. `open` 0…1: how far the banner stands back. */
export const FLOWERS: { open: number; turn: [number, number, number] }[] = [
  { open: 0.9, turn: [1.35, 0, 0.1] },
  { open: 0.6, turn: [0.35, 0, -0.35] },
  { open: 0.35, turn: [-1.25, 0, 0.25] },
  { open: 1, turn: [0.2, 0, 1.5] },
];
/** Single petals. */
export const PETALS: [LeafForm, Curl][] = [
  [BANNER, { fold: 0.25, roll: 0.7, bow: -0.5, twist: 0.15, wave: 0.014 }],
  [BANNER, { fold: -0.2, roll: -0.6, bow: 0.55, twist: -0.2, wave: 0.016 }],
  [WING, { fold: 0.3, roll: 0.5, bow: -0.6, twist: 0.4, wave: 0.008 }],
];

const parted = (g: THREE.BufferGeometry, part: number) => g.setAttribute('aPart', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count).fill(part), 1));

export const petal = (kit: Kit, [f, c]: (typeof PETALS)[number], rand: Rand) => parted(leafGeometry(kit, f, c, rand), f === BANNER ? 0 : 1);

/** One pea flower of the locust tree, fallen and come to rest. */
export function flower(kit: Kit, { open, turn }: (typeof FLOWERS)[number], rand: Rand): THREE.BufferGeometry {
  const petal = (f: LeafForm, c: Curl, part: number) => {
    // hang it by its claw
    return parted(leafSheet(kit, f, c, rand), part).translate(f.length / 2, 0, 0);
  };
  const parts = [
    petal(BANNER, { fold: -0.12, roll: -0.75, bow: 0.55 + 0.5 * open, twist: rand.near(0, 0.15), wave: 0.012 }, 0).rotateX(Math.PI).rotateZ(0.7 + 0.95 * open),
    ...[-1, 1].map((s) => petal(WING, { fold: 0.1, roll: 0.5, bow: 0.35, twist: 0.2 * s, wave: 0.006 }, 1).rotateX(s * (0.95 + rand.near(0, 0.2))).rotateY(-0.24 * s + rand.near(0, 0.1)).rotateZ(rand.near(0.05, 0.14)).translate(0, 0, 0.022 * s)),
    petal(KEEL, { fold: 0.95, roll: 0.5, bow: 1.25, twist: 0, wave: 0 }, 2).rotateZ(-0.35),
  ];
  const stem = tube(
    [[0.035, 0.0, 0], [0.0, 0.0, 0], [-0.045, 0.003, 0], [-0.075, 0.012, 0.004], [-0.16, 0.035, 0.02 + rand.near(0, 0.03)]].map(([x, y, z]) => new THREE.Vector3(x, y, z)),
    { steps: kit.fine(12), sides: kit.fine(7), radius: (t, a) => (t < 0.5 ? 0.05 - 0.052 * t * t * 2.6 : 0.0145 - 0.01 * (t - 0.5)) * (t < 0.12 ? 1 + 0.14 * Math.cos(a * 5) : 1) },
  );
  const n = stem.attributes.position.count;
  const along = stem.attributes.aRound;
  stem.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n * 2), 2));
  stem.setAttribute('aLeaf', new THREE.Float32BufferAttribute(Array.from({ length: n }, (_, i) => [along.getY(i), 0]).flat(), 2));
  stem.deleteAttribute('aRound');
  const g = mergeGeometries([...parts, parted(stem, 3)])!;
  for (const p of [...parts, stem]) p.dispose();
  // Limp after a night on the ground: it lies as flat as it will go.
  return rest(g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...turn))), 1.6).scale(1, 0.58, 1).translate(0, 0.003, 0);
}

/** `aKind` is seed, age (0 just fallen … 1 brown), dust. */
export function blossomMaterial(kit: Kit) {
  return kit.surface(
    {
      name: 'blossom',
      thin: 0.022,
      relief: true,
      vertexPars: 'attribute vec2 aLeaf; attribute float aPart; attribute vec4 aKind; varying vec2 vLeaf; varying float vPart; varying vec4 vKind;',
      vertex: 'vLeaf = aLeaf; vPart = aPart; vKind = aKind; vQ = vec3(uv*vec2(.36,.33), aPart);',
      fragment: /* glsl */ `
        varying vec2 vLeaf; varying float vPart; varying vec4 vKind;
        float vein(vec2 q){ float a = atan(q.x-.18, q.y+.05); return pow(.5+.5*sin(a*46.+3.*noise(vec3(q*30., 2.))), 3.)*smoothstep(.02,.12,q.y); }
        float relief(vec3 q){ return vPart > 2.5 ? 0. : -.0016*vein(q.xy) + .0022*noise(vec3(q.xy*44., vKind.x*50.)); }
        void surf(inout Surf s){
          float seed = vKind.x*50., n = fbm(vec3(vQ.xy*12., seed+vPart*3.)), edge = max(abs(vLeaf.y), smoothstep(.8,1.,vLeaf.x));
          vec3 c;
          if(vPart > 2.5){
            c = mix(${rgb('#8f9a5a')}, ${rgb('#8a6a48')}, smoothstep(.25,.75,n+.3*vKind.y+.25*smoothstep(.3,.0,vLeaf.x)));
            s.through = vec3(0.);
          } else {
            c = mix(${rgb('#f7f6ee')}, ${rgb('#efecdc')}, n);
            float root = 1.-smoothstep(.06,.42,vLeaf.x+.12*(n-.5));
            c = mix(c, ${rgb('#c6c980')}, .75*root);
            if(vPart < .5) c = mix(c, ${rgb('#b9bf55')}, .6*(1.-smoothstep(.05,.13,length(vec2(vLeaf.x-.26, vLeaf.y*.42)))));
            float fade = vKind.y + .9*(n-.5) + .28*smoothstep(.5,1.,edge);
            c = mix(c, ${rgb('#e6dcb6')}, smoothstep(.42,.75,fade));
            c = mix(c, ${rgb('#b99a68')}, smoothstep(.80,1.1,fade));
            c = mix(c, c*vec3(.93,.92,.82), vein(vQ.xy)*.5);
            s.through = c*.72;
          }
          s.colour = c; s.rough = .72;
        }`,
    },
    { side: THREE.DoubleSide },
  );
}
