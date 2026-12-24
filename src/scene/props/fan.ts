import * as THREE from 'three';
import { rgb, type Kit } from './kit';
import { tube } from './tube';

const SIZE = 2.6;
/** From the hub, where the stalk meets the leaf, to the middle of the round blade. */
const REACH = 0.74 * SIZE;
const PLEATS = 46;
/** The leaf spreads this far to either side of its axis. */
const SPREAD = 2.86;

/** How far the trimmed edge is from the hub in direction `a`; the axis of the leaf is 0. It sweeps in to meet the stalk. */
const edge = (a: number) =>
  (REACH * Math.cos(a) + Math.sqrt(SIZE * SIZE - (REACH * Math.sin(a)) ** 2) + 0.05 * SIZE * Math.exp(-((a / 0.5) ** 2))) * (1 - 0.72 * Math.pow(THREE.MathUtils.smoothstep(Math.abs(a), 1.75, SPREAD), 1.6));

/** The blade is one stiff leaf that has dried a little out of flat. */
const warp = (x: number, z: number) => 0.065 + 0.02 * ((x - REACH) / SIZE) ** 2 + 0.055 * Math.sin(x * 0.55 + 0.6) * (z / SIZE) + 0.03 * (z / SIZE) ** 2;

const pleat = (a: number) => Math.asin(0.96 * Math.sin((a / SPREAD) * PLEATS * Math.PI)) / 1.29;

/**
 * Palm-leaf fan: a single leaf, pleated as it grew, trimmed round and bound along the edge.
 * The hub is the origin, the blade lies towards +x and the handle towards -x.
 */
export function palmFan(kit: Kit) {
  // with an odd number there is a vertex on every ridge and in every valley; one more at either end closes the leaf
  const folds = PLEATS * 2 * (kit.light ? 1 : 3);
  const across = folds + 1;
  const rows = kit.fine(20);
  const height = (k: number, a: number) => {
    const r = k * edge(a);
    // as steep as a pressed leaf stays: narrow pleats are low ones
    const fold = Math.min(0.044, 0.018 * r) * (1 - 0.85 * THREE.MathUtils.smoothstep(k, 0.74, 1));
    return Math.max(0.012, warp(Math.cos(a) * r, Math.sin(a) * r) + fold * pleat(a));
  };
  const pos: number[] = [];
  const at: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= rows; i++)
    for (let j = 0; j <= across; j++) {
      const a = (THREE.MathUtils.clamp((j - 0.5) / folds, 0, 1) - 0.5) * 2 * SPREAD;
      const k = 0.03 + 0.97 * Math.pow(i / rows, 0.85);
      const r = k * edge(a);
      pos.push(Math.cos(a) * r, height(k, a), Math.sin(a) * r);
      at.push(a, k);
      if (i && j) {
        const q = i * (across + 1) + j;
        index.push(q - across - 2, q - across - 1, q - 1, q - across - 1, q, q - 1);
      }
    }
  const blade = kit.keep(new THREE.BufferGeometry());
  blade.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  blade.setAttribute('aFan', new THREE.Float32BufferAttribute(at, 2));
  blade.setIndex(index);
  blade.computeVertexNormals();
  const leaf = kit.surface(
    {
      name: 'fan',
      thin: 0.13,
      relief: true,
      vertexPars: 'attribute vec2 aFan; varying vec2 vFan;',
      vertex: 'vFan = aFan;',
      fragment: /* glsl */ `
        varying vec2 vFan;
        // fibres run out from the hub: a fixed number of them, whatever the distance
        float fibre(vec2 f){ return .55*noise(vec3(f.x*90., f.y*3., 1.)) + .45*noise(vec3(f.x*240., f.y*5., 4.)); }
        float relief(vec3 q){ return .0055*fibre(vFan) + .008*noise(q*2.4); }
        void surf(inout Surf s){
          float fold = asin(.96*sin(vFan.x/${SPREAD.toFixed(3)}*${(PLEATS * Math.PI).toFixed(3)}))/1.29;
          float n = fbm(vQ*1.1), m = fbm(vQ*4.+7.), f = fibre(vFan), seg = hash1(floor(vFan.x/${SPREAD.toFixed(3)}*${(PLEATS / 2).toFixed(1)}+.25)+9.);
          vec3 c = mix(${rgb('#dcc592')}, ${rgb('#c4a366')}, .5*n+.5*f);
          c = mix(c, ${rgb('#b9b07a')}, .35*seg);
          // browner towards the hub and along the ridges, where hands and years rubbed it
          c = mix(c, ${rgb('#a27c48')}, .55*smoothstep(.30,.03,vFan.y) + .30*smoothstep(.55,1.,fold)*m);
          c = mix(c, ${rgb('#7d5c36')}, .55*smoothstep(.66,.78,fbm(vec3(vFan.x*7., vFan.y*2.2, 3.))));
          s.colour = c*(.82+.30*f)*mix(.72, 1.08, smoothstep(-1.,.6,fold));
          s.rough = .58+.2*m;
          s.open = mix(.55, 1., smoothstep(-1., .4, fold));
          s.through = c*.32;
        }`,
    },
    { side: THREE.DoubleSide },
  );

  const rim = Array.from({ length: 90 }, (_, i) => {
    const a = (i / 89 - 0.5) * 2 * SPREAD;
    return new THREE.Vector3(Math.cos(a) * edge(a), height(1, a), Math.sin(a) * edge(a));
  });
  const binding = kit.keep(tube(rim, { steps: kit.fine(200), sides: kit.fine(8), caps: 0, radius: (t, a) => 0.05 * (1 - 0.35 * Math.abs(Math.sin(a))) * (1 + 0.05 * Math.sin(t * 700)) }));
  const stem = kit.keep(
    tube(
      [[0.62, 0], [0.3, 0.005], [0, 0.01], [-0.6, 0.02], [-1.3, 0.05], [-2.0, 0.1], [-2.32, 0.13]].map(([x, z], i) => new THREE.Vector3(x, [0.12, 0.125, 0.12, 0.11, 0.1, 0.09, 0.085][i], z)),
      { steps: kit.fine(46), sides: kit.fine(14), caps: 0.012, radius: (t, a) => (0.105 - 0.032 * Math.sin(Math.min(1, t * 1.25) * 3.1)) * Math.min(1, 0.12 + t * 4) * (1 - 0.34 * Math.abs(Math.sin(a))) * (t > 0.97 ? 1 - (t - 0.97) * 9 : 1) },
    ),
  );
  const wood = kit.surface({
    name: 'fan-stem',
    relief: true,
    vertexPars: 'attribute vec2 aRound; varying vec2 vRound;',
    vertex: 'vRound = aRound;',
    fragment: /* glsl */ `
      varying vec2 vRound;
      float relief(vec3 q){ return .003*noise(vec3(vRound.x*6., vRound.y*8., 2.)) + .0012*noise(vec3(vRound.x*20., vRound.y*12., 2.)); }
      void surf(inout Surf s){
        float n = noise(vec3(vRound.x*5., vRound.y*9., 4.)), f = noise(vec3(vRound.x*24., vRound.y*16., 4.));
        vec3 c = mix(${rgb('#b98f56')}, ${rgb('#8d6334')}, n);
        c = mix(c, ${rgb('#6d4a28')}, .5*smoothstep(.55,.95,vRound.y));       // years of hands
        s.colour = c*(.85+.25*f); s.rough = mix(.62,.36,smoothstep(.4,.8,vRound.y));
      }`,
  });
  const band = kit.surface({
    name: 'fan-binding',
    relief: true,
    vertexPars: 'attribute vec2 aRound; varying vec2 vRound;',
    vertex: 'vRound = aRound;',
    fragment: /* glsl */ `
      varying vec2 vRound;
      // a strip of the same leaf folded over the edge, sewn down with thread
      float stitch(){ float t = vRound.y*132.; return smoothstep(.17,.07,abs(fract(t+.25*sin(vRound.x))-.5))*smoothstep(.60,.25,abs(sin(vRound.x)-.25)); }
      float relief(vec3 q){ return .010*stitch() + .003*noise(vec3(vRound.x*7., vRound.y*160., 1.)); }
      void surf(inout Surf s){
        float n = noise(vec3(vRound.y*46., 2., 3.)), f = noise(vec3(vRound.x*9., vRound.y*420., 3.));
        vec3 c = mix(${rgb('#c7a76b')}, ${rgb('#a07b45')}, n)*(.84+.3*f);
        s.colour = mix(c, ${rgb('#cdb887')}, .5*stitch()); s.rough = .62;
      }`,
  });
  const object = new THREE.Group();
  object.add(kit.mesh(blade, leaf), kit.mesh(binding, band), kit.mesh(stem, wood));
  return { object, middle: REACH, radius: SIZE, handle: 2.35 };
}
