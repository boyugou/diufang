import * as THREE from 'three';
import type { Quality } from '../types';
import { axis, drift, pick, tint } from './dress';
import { Form, lathe, type Traits, type Vec } from './form';
import { THROUGH, UNDYED } from './light';
import { between, random, type Rng } from './random';
import { rough, type Solid } from './solid';
import type { Kind } from './surface';

const TAU = Math.PI * 2;
const { clamp, lerp, smoothstep } = THREE.MathUtils;
const bell = (x: number, w: number) => Math.exp(-((x / w) ** 2));

/**
 * A sheep's dropping, lying along x: a dent at one end, a point at the other, and flat sides where it
 * lay against others while it was soft. Traits: dent, straw, how far along the straw.
 */
function dropping(r: Rng, rings: number, around: number, straws: number, noise: Solid['at']) {
  const form = new Form();
  const slim = r();
  const [long, wide] = [lerp(0.225, 0.3, slim) + between(r, -0.01, 0.01), lerp(0.213, 0.183, slim) + between(r, -0.006, 0.006)];
  const [blunt, point] = [between(r, 0.56, 0.72), between(r, 0.8, 1.35)];
  const nib = between(r, 0, 0.022);
  const bend = between(r, -0.045, 0.045);
  const o = r() * 9;
  const sides = [new THREE.Vector3(0, -1, 0), ...Array.from({ length: 2 + Math.floor(r() * 2) }, () => axis(r))].map((v) => ({
    v,
    far: Math.hypot(v.x * long, v.y * wide, v.z * wide) * between(r, 0.82, 0.95),
  }));
  const dent = new THREE.Vector3(-1, between(r, 0.2, 1.1), between(r, -0.5, 0.5)).normalize();
  const deep = between(r, 0.045, 0.095);

  /** How far from the middle of the dent a point is, from its direction. */
  const off = (x: number, y: number, z: number) => Math.sqrt(Math.max(0, 2 - 2 * (x * dent.x + y * dent.y + z * dent.z)));
  const skin = (t: number, c: number, s: number): Vec => {
    const x = -Math.cos(Math.PI * t);
    const k = Math.sin(Math.PI * t);
    const swell = k ** lerp(blunt, point, smoothstep(x, -0.4, 1)) * (1 - 0.09 * x);
    const lump = 1 + 0.07 * noise(o + x * 0.24, s * k * 0.24, c * k * 0.24 + o) + 0.025 * noise(x * 0.7, s * k * 0.7 + o, c * k * 0.7);
    let px = x * long + (x > 0 ? nib * bell(k, 0.2) : 0);
    let py = s * swell * wide * lump;
    let pz = c * swell * wide * lump + bend * k * k;
    const e = off(x, s * k, c * k);
    const d = deep * bell(e, 0.42) - 0.008 * bell(e - 0.62, 0.16);
    px -= dent.x * d;
    py -= dent.y * d;
    pz -= dent.z * d;
    for (const { v, far } of sides) {
      const over = px * v.x + py * v.y + pz * v.z - far;
      const cut = (over + Math.sqrt(over * over + 0.0012)) / 2;
      px -= v.x * cut;
      py -= v.y * cut;
      pz -= v.z * cut;
    }
    return [px, py, pz];
  };
  const rays = Array.from({ length: around }, (_, i) => [Math.cos((i / around) * TAU), Math.sin((i / around) * TAU)] as const);
  lathe(form, rings, rays, (t) => {
    const [x, k] = [-Math.cos(Math.PI * t), Math.sin(Math.PI * t)];
    return ([c, s]) => ({ at: skin(t, c, s), traits: [bell(off(x, s * k, c * k), 0.4), 0, 0, 0] });
  });

  // Bits of straw that went through the sheep whole, on the side one sees. Their ends go into the skin.
  const at = (t: number, a: number) => new THREE.Vector3(...skin(clamp(t, 0.01, 0.99), Math.sin(a), Math.cos(a)));
  const steps = around < 20 ? 2 : 5;
  for (let i = 0; i < straws; i++) {
    const [t0, a0, turn] = [between(r, 0.25, 0.75), 1.1 * ((i + 1) % 3) - 1.1 + between(r, -0.35, 0.35), between(r, -1.1, 1.1)];
    const [length, half, curl] = [between(r, 0.05, 0.14), between(r, 0.003, 0.006), between(r, -5, 5)];
    const path = Array.from({ length: steps + 1 }, (_, k) => {
      const u = (k / steps - 0.5) * length;
      const v = curl * u * u;
      const [t, a] = [t0 + (Math.cos(turn) * u - Math.sin(turn) * v) / (long * Math.PI), a0 + (Math.sin(turn) * u + Math.cos(turn) * v) / wide];
      const p = at(t, a);
      const up = at(t + 0.02, a).sub(p).cross(at(t, a + 0.06).sub(p)).normalize();
      return { p, up: up.dot(p) < 0 ? up.negate() : up, k: k / steps };
    });
    const rows = path.map(({ p, up, k }, n) => {
      const across = path[Math.min(steps, n + 1)].p.clone().sub(path[Math.max(0, n - 1)].p).cross(up).setLength(half);
      const spot = (side: number, by: number) => {
        const v = p.clone().addScaledVector(across, side).addScaledVector(up, by - 0.004 * (2 * k - 1) ** 4);
        return form.vertex(v.x, v.y, v.z, [0, 1, k, 0]);
      };
      return [spot(-1, -0.001), spot(0, half * 0.9), spot(1, -0.001)];
    });
    for (let k = 0; k < steps; k++) for (const s of [0, 1]) form.quad(rows[k][s], rows[k][s + 1], rows[k + 1][s + 1], rows[k + 1][s]);
  }
  return form.settle(new THREE.Vector3(1, 0, 0));
}

const DROPPING = /* glsl */ `
uniform vec3 uBody, uPale, uDark, uStraw;
void skin(inout Skin s, vec3 p, vec3 n){
  vec3 q = p + uShift;
  vec4 a = grain(q, vec3(.9, 1.4, 1.4), 0.);
  vec4 b = grain(q, vec3(2.6, 4.4, 4.4), .37);
  // chopped grass, drawn out from end to end
  vec4 c = fleck(q + vec3(0., .05*a.w + .012*b.w, .04*b.w), vec3(1.5, 11.5, 11.5), .71);
  vec4 d = FROM_MID(fleck(q, vec3(14.), .13));
  // it dried from outside in: the skin has wrinkled, and split here and there
  vec4 wrinkle = fold(b + .35*a, .05);
  float gape = clamp(.30*a.y - .25, 0., 1.);
  vec4 split = crease(a + .35*b, .002 + .016*gape)*smoothstep(0., .3, gape);
  vec3 col = mix(uBody, uPale, smoothstep(-.10, .42, .8*a.w + .5*b.w));
  col = mix(col, uDark, .7*smoothstep(.0, .35, -a.w - .35*b.w));
  col = mix(col, mix(uStraw, uPale, .3), .22*smoothstep(.16, .32, c.w + .25*b.w));
  col *= .92 + .5*wrinkle.w + .7*d.w + .25*c.w;
  col = mix(col, uDark*.4, .7*split.w);
  float straw = step(.5, vTraits.y);
  s.colour = mix(col, uStraw*(.8 + .3*vTraits.z + .8*c.w), straw);
  s.hollow = mix(clamp(.28 - 1.1*wrinkle.w - .4*d.w + .6*split.w + .5*vTraits.x, 0., 1.), .1, straw);
  s.rough = mix(.52 + .45*s.hollow, .6, straw);
  s.slope = (a.xyz*.005 + wrinkle.xyz*.0085 + c.xyz*.0010 + d.xyz*.0008 + split.xyz*.0040)*(1. - straw);
}`;

export function droppings(q: Quality): Kind {
  const [rings, around, straws] = { low: [11, 17, 1], mid: [20, 26, 2], high: [33, 42, 3] }[q];
  return {
    name: 'dropping',
    shapes: 13,
    shape: (i) => dropping(random(1500 + i), rings, around, straws, rough(q).at),
    glsl: DROPPING,
    lit: UNDYED,
    matte: true,
    stiff: 'traits.y',
    dress(seed) {
      const r = random(seed * 7 + 8);
      const dark = pick(seed, [0.8, 1.15, 0.95, 1.25]);
      return {
        uShift: { value: drift(r) },
        uBody: { value: tint(r, '#33291c').multiplyScalar(dark) },
        uPale: { value: tint(r, '#504430').multiplyScalar(dark) },
        uDark: { value: tint(r, '#1f1912').multiplyScalar(dark) },
        uStraw: { value: tint(r, '#a8874f', 0.2) },
      };
    },
  };
}

/** What a reed looks like at one of its ends: how far behind the end its rim lies at an angle, 0 being on top. */
interface End {
  rim(a: number): number;
  /** where the wall has split from the end inwards */
  splits: number[];
  crushed: number;
}

/** Cut slanting with a sickle. */
function cut(r: Rng, thick: number): End {
  const [long, lean] = [(2 * thick) / Math.tan(between(r, 0.74, 1.12)), between(r, -0.4, 0.4)];
  return { rim: (a) => long * ((1 + Math.cos(a - lean)) / 2) ** 1.15, splits: [], crushed: 0 };
}

/** Snapped: the wall comes apart into strips, each of which breaks off slanting and somewhere else. */
function snapped(from: Rng, strips: number, noise: Solid['at']): End {
  const r = random(from() * 1e6); // the number of strips must not change what comes after them
  const [open, lean, crushed, o] = [between(r, 0.06, 0.13), between(r, -0.4, 0.4), between(r, 0.1, 0.24), r() * 9];
  const splits = Array.from({ length: strips }, (_, i) => (((i + between(r, -0.3, 0.3)) / strips) * TAU + 0.3 + TAU) % TAU).sort((a, b) => a - b);
  const tips = splits.map(() => ({ at: between(r, 0, 0.05), slant: between(r, -0.075, 0.075) }));
  const rim = (a: number) => {
    let i = strips - 1;
    for (let k = 0; k < strips; k++) if (a >= splits[k]) i = k;
    const u = ((a - splits[i] + TAU) % TAU) / ((splits[(i + 1) % strips] - splits[i] + TAU) % TAU);
    const { at, slant } = tips[i];
    return Math.max(0, at + slant * (u - 0.5) + 0.03 * noise(o + Math.cos(a) * 0.9, Math.sin(a) * 0.9, o)) + open * Math.max(0, Math.cos(a - lean)) ** 1.6;
  };
  return { rim, splits, crushed };
}

/**
 * A length of reed, lying along x with its open ends turned up. Traits: 0 skin … 1 bare wall, how deep
 * inside, joint, sheath.
 */
function reed(r: Rng, i: number, [most, pieces, ends, middle]: number[], noise: Solid['at']) {
  const form = new Form();
  const half = between(r, 0.33, 0.355);
  const thick = between(r, 0.108, 0.12);
  const wall = thick * between(r, 0.12, 0.16);
  const bow = between(r, -0.012, 0.012);
  const joint = i % 13 < 7 ? between(r, 0.03, 0.12) * (i % 2 ? 1 : -1) : 9;
  const both = [(i * 5) % 3 > 0, i % 2 === 0].map((clean) => (clean ? cut(r, thick) : snapped(r, pieces, noise)));
  // A split is a step in the rim, so it takes two rays close together.
  const splits = both.flatMap((e) => e.splits);
  const around = most - splits.length;
  const angles = [
    ...Array.from({ length: around }, (_, k) => (k / around) * TAU).filter((a) => splits.every((b) => Math.abs(a - b) > 0.07 && Math.abs(a - b) < TAU - 0.07)),
    ...splits.flatMap((a) => [a - 0.012, a + 0.012]),
  ].sort((a, b) => a - b);
  const rays = angles.map((a) => ({ a, c: Math.cos(a), s: Math.sin(a) }));
  type Ray = (typeof rays)[number];
  const rims = both.map((e) => rays.map(({ a }) => e.rim(a)));
  const back = rims.map((rim) => Math.max(...rim) + 0.015);

  const radius = (x: number, { c, s }: Ray) => {
    const d = x - joint;
    const knot = 1 + 0.045 * bell(d + 0.006, 0.014) - 0.04 * bell(d - 0.02, 0.012) + (d > 0 ? -0.03 : 0.01);
    return thick * knot * (1 + 0.03 * noise(x * 0.25 + i, c * 0.2, s * 0.2));
  };
  const put = (x: number, ray: Ray, by: number, traits: Traits) => {
    const rad = radius(x, ray) + by;
    const crush = both[0].crushed * bell(x + half, 0.11) + both[1].crushed * bell(x - half, 0.11);
    const [y, z] = [ray.c * rad * (1 - crush), ray.s * rad * (1 + 0.35 * crush)];
    return form.vertex(x, y - thick * crush, z + bow * (1 - (x / half) ** 2), traits, [x, ray.c * rad, ray.s * rad]);
  };
  const n = rays.length;
  const round = (a: number[], b: number[]) => a.forEach((_, k) => form.quad(a[k], a[(k + 1) % n], b[(k + 1) % n], b[k]));

  const [left, right] = [back[0] - half, half - back[1]];
  const skin = (x: number, out = 0): Traits => [0.24 * out, 0, bell(x - joint, 0.02), 0];
  const stops = Array.from({ length: middle + 1 }, (_, k) => lerp(left, right, k / middle)).filter((x) => Math.abs(x - joint) > 0.045);
  if (joint < 1) stops.push(...(ends > 1 ? [-0.03, -0.012, 0, 0.012, 0.024, 0.042] : [-0.02, 0, 0.022]).map((d) => joint + d).filter((x) => x > left && x < right));
  const rows = [
    ...Array.from({ length: ends }, (_, k) => rays.map((ray, m) => put(lerp(rims[0][m] - half, left, k / ends), ray, 0, skin(-half, 1 - k / ends)))),
    ...stops.sort((a, b) => a - b).map((x) => rays.map((ray) => put(x, ray, 0, skin(x)))),
    ...Array.from({ length: ends }, (_, k) => rays.map((ray, m) => put(lerp(right, half - rims[1][m], (k + 1) / ends), ray, 0, skin(half, (k + 1) / ends)))),
  ];
  for (let k = 0; k + 1 < rows.length; k++) round(rows[k], rows[k + 1]);

  for (const e of [0, 1]) {
    const sign = e ? 1 : -1;
    const mouth = sign * (half - back[e]);
    const rim = (m: number) => sign * (half - rims[e][m]);
    const inside = (x: number) => 0.4 + 0.6 * smoothstep(sign * (mouth - x), -0.09, 0.07);
    const join = (a: number[], b: number[]) => (e ? round(a, b) : round(b, a));
    join(rays.map((ray, m) => put(rim(m), ray, 0, [1, 0, 0, 0])), rays.map((ray, m) => put(rim(m) - sign * 0.005, ray, -wall, [1, 0, 0, 0])));
    const depth = Array.from({ length: ends + 1 }, (_, k) =>
      rays.map((ray, m) => {
        const x = lerp(rim(m) - sign * 0.005, mouth - sign * 0.08, k / ends);
        return put(x, ray, -wall, [1, k ? inside(x) : Math.min(0.25, inside(x)), 0, 0]);
      }),
    );
    for (let k = 0; k < ends; k++) join(depth[k], depth[k + 1]);
    const floor = form.vertex(mouth - sign * 0.075, 0, bow, [1, 1, 0, 0]);
    depth[ends].forEach((v, m) => (e ? form.tri(v, depth[ends][(m + 1) % n], floor) : form.tri(floor, depth[ends][(m + 1) % n], v)));
  }

  // The sheath of a leaf goes round the reed from the joint on. What is left of it has torn, and stands off a little.
  const way = joint - left > right - joint ? -1 : 1;
  const tear = random(r() * 1e6);
  if (joint < 1 && (way > 0 ? right - joint : joint - left) > 0.13 && i % 13 < 6) {
    const wide = between(tear, 4.3, 5.6);
    const from = between(tear, -0.7, 0.7) - wide / 2;
    const end = way > 0 ? right - 0.01 : left + 0.01;
    const [across, along] = [Math.max(6, Math.round((wide / TAU) * around)), Math.max(2, ends + 1)];
    // It tore into strips of any width, each of which ends in a point.
    const o = tear() * 9;
    const torn = Array.from({ length: across + 1 }, (_, k) => Math.max(0.15, 1 - 1.3 * Math.abs(noise(o + (k / across) * wide * 0.3, o, 0.5))));
    const patch = (lift: number, w: number) =>
      Array.from({ length: along + 1 }, (_, u) =>
        Array.from({ length: across + 1 }, (_, k) => {
          const a = from + (k / across) * wide;
          const t = u / along;
          const x = joint + way * 0.004 + (end - joint) * t * torn[k];
          const free = Math.max(1 - k / 1.5, 1 - (across - k) / 1.5, 0) ** 2;
          return put(x, { a, c: Math.cos(a), s: Math.sin(a) }, lift ? 0.004 + 0.006 * t * t + 0.007 * free : -0.002, [0.24, 0, 0, w]);
        }),
      );
    const [top, low] = [patch(1, 1), patch(0, 0.5)];
    const face = (a: number, b: number, c: number, d: number) => (way > 0 ? form.quad(a, b, c, d) : form.quad(d, c, b, a));
    for (let u = 0; u < along; u++) for (let k = 0; k < across; k++) face(top[u][k], top[u][k + 1], top[u + 1][k + 1], top[u + 1][k]);
    for (let k = 0; k < across; k++) face(top[along][k], top[along][k + 1], low[along][k + 1], low[along][k]);
    for (let u = 0; u < along; u++) {
      face(low[u][0], top[u][0], top[u + 1][0], low[u + 1][0]);
      face(top[u][across], low[u][across], low[u + 1][across], top[u + 1][across]);
    }
  }
  const g = form.build();
  // Two of the splits run on into the reed.
  g.userData.splits = [0, 1].map((e) => {
    const { splits: all } = both[e];
    const a = all.length ? all.reduce((x, y) => (Math.cos(y - 0.5) > Math.cos(x - 0.5) ? y : x)) : 0;
    const sign = e ? 1 : -1;
    return all.length ? new THREE.Vector4(Math.cos(a), Math.sin(a), sign * half, sign * (half - back[e] - between(r, 0.05, 0.16))) : new THREE.Vector4(1, 0, 9, 9.1);
  });
  return g;
}

const REED = /* glsl */ `
uniform vec3 uBody, uPale, uStain, uSheath;
uniform vec4 uSplits[2];     // which way it lies, where it begins and where it ends
float thin;     // how much light the wall lets through
void skin(inout Skin s, vec3 p, vec3 n){
  vec3 q = p + uShift;
  vec4 a = grain(q, vec3(.7, 2.2, 2.2), 0.);
  vec4 l = fleck(q, vec3(.16, 7.2, 7.2), .4);     // ribs as fine as hairs, from joint to joint
  vec4 f = FROM_MID(grain(q, vec3(.35, 8., 8.), .7));
  vec4 k = ONLY_HIGH(fleck(q, vec3(5.5, 14., 14.), .2));
  float bare = smoothstep(.3, .6, vTraits.x), leaf = step(.25, vTraits.w)*(1. - bare);
  vec3 col = mix(uBody, uPale, smoothstep(-.28, .30, a.w + .6*f.w));
  col = mix(col, uStain, .35*smoothstep(.06, .40, -a.w - .5*f.w));
  col *= 1. + .55*l.w + .25*f.w;
  // rain has left specks on it
  float speck = smoothstep(.34, .46, k.w - .45*a.w);
  col = mix(col, uStain*.35, .6*speck);
  col = mix(col, uStain*.4, .85*vTraits.z*vTraits.z);
  float crack = 0.;
  for (int i = 0; i < 2; i++) {
    vec4 c = uSplits[i];
    float t = (p.x - c.z)/(c.w - c.z), off = p.y*c.y - p.z*c.x + .024*a.w, w = .0042*max(0., 1. - t), wide = max(max(w, fwidth(off)), 1e-4);
    crack = max(crack, step(0., t)*step(t, 1.)*step(0., dot(p.yz, c.xy))*(1. - smoothstep(.4*wide, 1.4*wide, abs(off)))*w/wide);
  }
  col = mix(col, uStain*.18, crack*.8);
  vec3 dry = uSheath*(1. + .8*l.w + .30*f.w + .5*a.w);
  dry = mix(dry, uStain*.5, 1. - smoothstep(.55, .95, vTraits.w));
  dry = mix(dry, uStain*.5, .6*speck);
  col = mix(col, dry, leaf);
  vec3 wall = uPale*vec3(1.02, 1., .93)*(1. + .5*f.w + .4*k.w);
  wall = mix(wall, uStain*.10, smoothstep(.0, .95, vTraits.y));
  s.colour = mix(col, wall, bare);
  thin = mix(.15*(1. - .7*leaf)*(1. - vTraits.z), .30, bare);
  s.hollow = mix(clamp(.12 - .4*l.w + .8*crack + .3*leaf*(1. - vTraits.w), 0., 1.), vTraits.y, bare);
  s.rough = mix(mix(.28, .75, leaf) + .4*l.w + .2*a.w, .85, bare);
  s.slope = (a.xyz*.0025 + l.xyz*mix(.0012, .0020, leaf) + f.xyz*.0008)*mix(vec3(.3, 1., 1.), vec3(1.), bare);
}
vec3 seep(vec3 l, vec3 n){ return uBody*(RECIPROCAL_PI*(1. - uDust)*thin*max(0., -dot(n, l))); }`;

export function reeds(q: Quality): Kind {
  const fine = { low: [14, 3, 1, 2], mid: [21, 5, 2, 3], high: [40, 7, 3, 6] }[q];
  return {
    name: 'reed',
    shapes: 13,
    shape: (i) => reed(random(1700 + i), i, fine, rough(q).at),
    glsl: REED,
    lit: THROUGH,
    stiff: 'min(1., 4.*traits.x + traits.w)',
    dress(seed, shape) {
      const r = random(seed * 7 + 9);
      const look = pick(seed, [
        { body: '#dcc052', pale: '#f7eaa0', stain: '#8a6a26', sheath: '#d3bf85' },
        { body: '#c9b952', pale: '#ede38e', stain: '#706626', sheath: '#cbbf86' },
        { body: '#d6a845', pale: '#f4db8c', stain: '#7d5120', sheath: '#c7ab72' },
      ]);
      return {
        uShift: { value: drift(r) },
        uBody: { value: tint(r, look.body) },
        uPale: { value: tint(r, look.pale, 0.06) },
        uStain: { value: tint(r, look.stain) },
        uSheath: { value: tint(r, look.sheath) },
        uSplits: { value: shape.userData.splits },
      };
    },
  };
}
