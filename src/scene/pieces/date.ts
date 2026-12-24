import * as THREE from 'three';
import type { Quality } from '../types';
import { drift, tint } from './dress';
import { Form, lathe, type Traits } from './form';
import { between, random, type Rng } from './random';
import { soft, STEEP, type Solid } from './solid';
import type { Kind } from './surface';

const TAU = Math.PI * 2;
const bell = (x: number, w: number) => Math.exp(-((x / w) ** 2));
const even = (n: number) => Array.from({ length: n }, (_, i) => [Math.cos((i / n) * TAU), Math.sin((i / n) * TAU)] as const);

/** The big folds of a dried date. The shader has the same formula for their slope. */
const FOLD = { along: 0.85, across: 2.9, depth: 0.105, soft: 0.02 };

const STALK: Traits = [1, 1, 0, 0];

/** A dried jujube, lying along x. Traits: depth of the dimple, stalk. */
function jujube(r: Rng, rings: number, around: number, fold: Solid['at']) {
  const form = new Form();
  form.plain = true;
  const [long, wide] = [between(r, 0.28, 0.32), between(r, 0.185, 0.215)];
  const flat = between(r, 0.8, 0.95);
  const lean = between(r, -0.02, 0.02);
  const o = [r(), r(), r()] as const;
  lathe(form, rings, even(around), (t) => {
    const s = Math.sin(Math.PI * t);
    const swell = s ** 0.8 * wide * (1 + 0.06 * Math.cos(Math.PI * t));
    // the stalk end sinks in, the other end a little
    const dimple = t < 0.5 ? 0.055 * bell(s, 0.3) : 0.022 * bell(s, 0.2);
    const x = -Math.cos(Math.PI * t) * (long - dimple);
    const mid = lean * s * s;
    const depth = FOLD.depth * Math.min(1, s * 2);
    const traits: Traits = [dimple / 0.055, 0, 0, 0];
    return ([c, sn]) => {
      const [y, z] = [sn * swell * flat, c * swell];
      const u = fold(o[0] + x * FOLD.along, o[1] + (y + mid) * FOLD.across, o[2] + z * FOLD.across) / 2;
      const out = 1 + (depth * (Math.sqrt(u * u + FOLD.soft ** 2) - 0.13)) / (Math.sqrt((x * 0.4) ** 2 + y * y + z * z) || 1);
      return { at: [x + x * 0.4 * (out - 1), y * out + mid, z * out], solid: [x, y + mid, z], traits };
    };
  });
  const stalk = -long + 0.05;
  const n = 7;
  const [inner, outer] = [stalk, stalk - 0.02].map((x, i) =>
    even(n).map(([c, s]) => form.vertex(x, s * (0.015 - i * 0.004), c * (0.015 - i * 0.004), STALK)),
  );
  const cap = form.vertex(stalk - 0.016, 0, 0, STALK);
  for (let k = 0; k < n; k++) {
    form.quad(outer[k], inner[k], inner[(k + 1) % n], outer[(k + 1) % n]);
    form.tri(cap, outer[k], outer[(k + 1) % n]);
  }
  const g = form.settle(new THREE.Vector3(1, 0, 0));
  g.userData.cut = new THREE.Vector3(...o);
  return g;
}

const JUJUBE = /* glsl */ `
uniform vec3 uBody, uPale, uDark, uCut;
void skin(inout Skin s, vec3 p, vec3 n){
  vec3 f = vec3(${FOLD.along}, ${FOLD.across}, ${FOLD.across});
  vec4 big = fold(unpack(texture(uSoft, p*f + uCut), f, ${STEEP.soft}.), ${FOLD.soft});
  // smaller wrinkles run across between the folds
  vec3 q = p + uShift;
  vec4 mid = fold(swell(q, vec3(3.4, 6.2, 6.2), .3) + .25*vec4(big.xyz, big.w), .012);
  vec4 fine = fold(grain(q, vec3(7., 11., 11.), .1), .055);
  float ridge = smoothstep(.0, .14, big.w);
  float small = smoothstep(.0, .13, mid.w);
  float tiny = smoothstep(.0, .12, fine.w);
  vec3 col = mix(uDark, uBody, .2 + .4*ridge + .35*small + .1*tiny);
  col = mix(col, uPale, .6*ridge*small*(.6 + .4*tiny));
  col = mix(col, uDark*.7, .7*vTraits.x);
  float stalk = step(.5, vTraits.y);
  s.colour = mix(col, vec3(.13, .085, .05)*(.7 + tiny*.6), stalk);
  s.hollow = max(clamp(.95 - .45*ridge - .45*small - .12*tiny, 0., 1.), vTraits.x*.8)*(1. - .4*stalk);
  s.rough = mix(mix(.40, .85, s.hollow), .9, stalk);
  s.slope = (big.xyz*${FOLD.depth} + mid.xyz*.030 + fine.xyz*.0050)*(1. - stalk);
}`;

export function dates(q: Quality): Kind {
  const [rings, around] = { low: [13, 16], mid: [22, 26], high: [36, 41] }[q];
  return {
    name: 'jujube',
    shapes: 11,
    shape: (i) => jujube(random(900 + i), rings, around, soft(q).at),
    glsl: JUJUBE,
    dress(seed, shape) {
      const r = random(seed * 7 + 5);
      return {
        uCut: { value: shape.userData.cut },
        uShift: { value: drift(r) },
        uBody: { value: tint(r, '#6f281e', 0.15) },
        uPale: { value: tint(r, '#97513a', 0.15) },
        uDark: { value: tint(r, '#401713', 0.1) },
      };
    },
  };
}

/** A ginkgo nut: a pointed egg with a sharp ridge down either side. Traits: ridge, base. */
function ginkgo(r: Rng, rings: number, around: number) {
  const form = new Form();
  const [long, wide] = [between(r, 0.26, 0.295), between(r, 0.185, 0.21)];
  const deep = wide * between(r, 0.74, 0.84);
  const ridge = between(r, 0.011, 0.016);
  const point = between(r, 1.05, 1.3);
  const near = around < 25 ? [0.07, 0.24] : [0.04, 0.09, 0.16, 0.26];
  const last = near[near.length - 1];
  const half = around / 2 - near.length * 2 - 1;
  const side = (from: number) => [
    ...[...near].reverse().map((a) => from - a),
    from,
    ...near.map((a) => from + a),
    ...Array.from({ length: half }, (_, i) => from + last + ((i + 1) / (half + 1)) * (Math.PI - 2 * last)),
  ];
  const rays = [...side(0), ...side(Math.PI)].map((a) => ({ c: Math.cos(a), s: Math.sin(a), edge: bell(Math.sin(a), 0.055) }));
  lathe(form, rings, rays, (t) => {
    const x = -Math.cos(Math.PI * t);
    const s = Math.sin(Math.PI * t);
    const swell = s ** THREE.MathUtils.lerp(0.86, point, THREE.MathUtils.smoothstep(x, -0.3, 1)) * (1 - 0.05 * x);
    const nib = x > 0 ? 0.02 * bell(s, 0.16) : -0.004 * bell(s, 0.16);
    const [sharp, base] = [Math.min(1, s * 2.2), x < 0 ? bell(s, 0.3) : 0];
    return (e) => ({ at: [x * long + nib, e.s * swell * deep, e.c * swell * wide + Math.sign(e.c) * e.edge * ridge * sharp], traits: [e.edge * sharp, base, 0, 0] });
  });
  return form.settle(new THREE.Vector3(1, 0, 0));
}

const GINKGO = /* glsl */ `
uniform vec3 uBody, uPale, uStain;
void skin(inout Skin s, vec3 p, vec3 n){
  vec3 q = p + uShift;
  vec4 a = grain(q, vec3(.8, 1.4, 1.4), 0.);
  vec4 b = grain(q, vec3(1.6, 3.6, 3.6), .4);
  vec4 c = FROM_MID(fleck(q, vec3(5.), .7));
  vec3 col = mix(uBody, uPale, smoothstep(-.25, .30, a.w + .3*b.w));
  col = mix(col, uStain, .28*smoothstep(.02, .34, -a.w - .4*b.w));
  col = mix(col, uStain*.85, .8*vTraits.y*smoothstep(-.3, .2, b.w + .1));
  col = mix(col, uPale*1.05, .5*vTraits.x);
  col *= 1. + .10*b.w + .10*c.w;
  s.colour = col;
  s.hollow = clamp(.1 - .5*b.w + .4*vTraits.y, 0., 1.);
  s.rough = .46 + .3*s.hollow + .2*c.w;
  s.slope = a.xyz*.004 + b.xyz*.0012 + c.xyz*.0003;
}`;

export function ginkgos(q: Quality): Kind {
  const [rings, around] = { low: [12, 18], mid: [20, 28], high: [36, 42] }[q];
  return {
    name: 'ginkgo',
    shapes: 11,
    shape: (i) => ginkgo(random(1100 + i), rings, around),
    glsl: GINKGO,
    dress(seed) {
      const r = random(seed * 7 + 6);
      return {
        uShift: { value: drift(r) },
        uBody: { value: tint(r, '#d2c09a', 0.07) },
        uPale: { value: tint(r, '#e6dabb', 0.05) },
        uStain: { value: tint(r, '#a88a5e', 0.12) },
      };
    },
  };
}
