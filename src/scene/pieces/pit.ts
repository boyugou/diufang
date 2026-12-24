import * as THREE from 'three';
import type { Quality } from '../types';
import { drift, spin, tint } from './dress';
import { Form, lathe, type Traits } from './form';
import { between, random, type Rng } from './random';
import { rough, type Solid } from './solid';
import type { Kind } from './surface';

const { smoothstep } = THREE.MathUtils;
const bell = (x: number, w: number) => Math.exp(-((x / w) ** 2));

/** Angles round a stone whose seam runs along angle 0, with rows of their own for its ridges. */
function seamed(n: number) {
  const near = n < 25 ? [0.08, 0.18, 0.36] : [0.05, 0.11, 0.18, 0.26, 0.35, 0.46];
  const last = near[near.length - 1];
  const rest = Array.from({ length: n - near.length * 2 - 1 }, (_, i) => last + ((i + 1) / (n - near.length * 2)) * (Math.PI - last) * 2);
  return [0, ...near, ...rest, ...near.map((a) => Math.PI * 2 - a).reverse()];
}

/** An apricot stone: a flattened almond with a sharp keel along the seam. Traits: hollow, keel. */
function pit(r: Rng, rings: number, around: number, noise: Solid['at']) {
  const form = new Form();
  const [long, wide, deep] = [between(r, 0.285, 0.32), between(r, 0.2, 0.225), between(r, 0.11, 0.135)];
  const keel = between(r, 0.013, 0.021);
  const point = between(r, 1.3, 1.65);
  const belly = between(r, 0.02, 0.06);
  const o = r() * 9;
  const rays = seamed(around).map((a) => {
    const off = Math.min(a, Math.PI * 2 - a);
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const ridge = keel * bell(off, 0.07) - 0.006 * bell(off - 0.17, 0.06) + 0.007 * bell(off - 0.31, 0.08);
    const back = -0.006 * bell(Math.PI - off, 0.07) + 0.005 * bell(Math.PI - off - 0.17, 0.09);
    return { c, s, flat: Math.sign(s) * Math.abs(s) ** 1.25, out: (ridge + back) * Math.sign(c), groove: 0.9 * bell(off - 0.17, 0.07), seam: bell(off, 0.09) };
  });
  lathe(form, rings, rays, (t) => {
    const x = -Math.cos(Math.PI * t);
    const s = Math.sin(Math.PI * t);
    // blunt where the stalk was, pointed at the other end
    const swell = s ** THREE.MathUtils.lerp(0.78, point, smoothstep(x, -0.6, 1));
    const [high, out, seam] = [deep * swell ** 0.9, Math.min(1, s * 1.8), Math.min(1, s * 2)];
    return (e) => {
      const lump = 1 + 0.05 * noise(o + x * 0.35, e.s * 0.3, e.c * 0.3);
      return { at: [x * long, high * e.flat * lump, wide * swell * e.c * lump + out * e.out + belly * s * 0.5], traits: [e.groove, e.seam * seam, 0, 0] };
    };
  });
  return form.settle(new THREE.Vector3(1, 0, 0));
}

const PIT = /* glsl */ `
uniform mat3 uFrame;
uniform vec3 uBody, uPale, uDark;
void skin(inout Skin s, vec3 p, vec3 n){
  vec3 q = uFrame*p + uShift;
  vec4 a = grain(q, vec3(1.1), 0.);
  vec4 b = grain(q, vec3(4.2), .37);
  vec4 c = fleck(q, vec3(3.1), .71);
  vec4 d = FROM_MID(fleck(q, vec3(6.7), .13));
  vec4 f = ONLY_HIGH(fleck(q, vec3(17.), .29));
  vec4 e = grain(p + uShift, vec3(1.3, 9., 9.), .5);   // woody streaks from end to end
  // fine shallow pits all over but on the keel, and a deeper one here and there
  float flesh = 1. - .85*vTraits.y;
  float pit = flesh*smoothstep(.20, .40, -c.w - .3*b.w);
  float pock = flesh*smoothstep(.04, .28, -d.w - .25*c.w);
  vec3 col = mix(uBody, uPale, smoothstep(-.45, .45, .5*a.w + .6*b.w + .9*e.w));
  col = mix(col, uDark, .30*pit + .22*pock + .12*smoothstep(.0, .3, -e.w));
  col = mix(col, uDark*.7, vTraits.x*.8);
  col = mix(col, uPale*1.1, vTraits.y*.55*(1. - pock));
  col *= 1. + .18*c.w + .30*d.w + .55*f.w;
  s.colour = col;
  s.hollow = clamp(.1 + .4*pit + .55*pock + .6*vTraits.x, 0., 1.);
  s.rough = mix(.62, .95, s.hollow);
  s.slope = (a.xyz*.005 + b.xyz*.0040 + c.xyz*(.0030 + .0060*pit) + d.xyz*(.0010 + .0042*min(1., 3.*pock)) + f.xyz*.0004)*uFrame + e.xyz*.0014;
}`;

export function pits(q: Quality): Kind {
  const [rings, around] = { low: [11, 18], mid: [20, 30], high: [34, 44] }[q];
  return {
    name: 'pit',
    shapes: 11,
    shape: (i) => pit(random(500 + i), rings, around, rough(q).at),
    glsl: PIT,
    matte: true,
    dress(seed) {
      const r = random(seed * 7 + 3);
      return {
        uFrame: { value: spin(r) },
        uShift: { value: drift(r) },
        uBody: { value: tint(r, '#83603f', 0.14) },
        uPale: { value: tint(r, '#a58259', 0.1) },
        uDark: { value: tint(r, '#523826', 0.14) },
      };
    },
  };
}

const BREAK: Traits = [1, 0, 0, 0];

/**
 * A shard of roof tile: a curved slab with a broken outline.
 * Traits: 0 old surface … 1 fresh break, 1 on the side that lay on the cloth.
 */
function shard(r: Rng, around: number, rings: number, noise: Solid['at']) {
  const form = new Form();
  const o = r() * 9;
  const n = 4 + Math.floor(r() * 2);
  const sides = Array.from({ length: n }, (_, i) => [((i + between(r, -0.24, 0.24)) / n) * Math.PI * 2, between(r, 0.2, 0.3)]);
  const chips = Array.from({ length: 4 }, () => [r() * Math.PI * 2, between(r, 0.005, 0.02), between(r, 0.05, 0.14)]);
  const apart = (a: number, b: number) => Math.abs(((a - b + Math.PI * 9) % (Math.PI * 2)) - Math.PI);
  const outline = (a: number) => {
    let sum = 0;
    for (const [at, d] of sides) sum += Math.max(0, Math.cos(a - at) / d) ** 22;
    let rad = sum ** (-1 / 22);
    for (const [at, by, w] of chips) rad -= by * bell(apart(a, at), w);
    return Math.min(0.365, rad) + 0.01 * noise(o + Math.cos(a) * 0.9, Math.sin(a) * 0.9, 0.3);
  };
  const thick = between(r, 0.1, 0.125);
  const bend = between(r, 0.42, 0.6) * (r() < 0.5 ? 1 : -1);
  const turn = r() * Math.PI;
  const arch = (x: number, z: number) => {
    const u = x * Math.cos(turn) + z * Math.sin(turn);
    return (-u * u) / (2 * bend) + 0.004 * noise(o + x * 0.7, z * 0.7, 0.6);
  };
  const rim = Array.from({ length: around }, (_, i) => {
    const a = (i / around) * Math.PI * 2;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    // where the edge flaked, the break starts further in
    const flake = [1, -1].map((face) => 0.005 + 0.07 * Math.max(0, noise(o + c * 0.4, s * 0.4, face * 0.4) - 0.1));
    return { c, s, flake, rad: outline(a), jag: (h: number) => 0.02 * noise(o + c * 1.6, s * 1.6, h * 0.8) };
  });
  type Spot = (typeof rim)[number];
  const hoop = (traits: Traits, f: (e: Spot) => { k: number; h: number }) =>
    rim.map((e) => {
      const { k, h } = f(e);
      const [x, z] = [e.c * (e.rad + k), e.s * (e.rad + k)];
      return form.vertex(x, arch(x, z) + h * thick, z, traits);
    });
  const face = (up: 1 | -1) => {
    const old: Traits = [0, up * bend < 0 ? 1 : 0, 0, 0];
    const flake = (e: Spot) => e.flake[up > 0 ? 0 : 1];
    const middle = form.vertex(0, arch(0, 0) + up * thick * 0.5, 0, old);
    const flat = Array.from({ length: rings }, (_, i) =>
      hoop(old, (e) => {
        const edge = flake(e) + 0.03;
        return { k: -edge - (1 - (i + 1) / rings) ** 1.4 * (e.rad - edge), h: up * 0.5 };
      }),
    );
    // the worn edge, and under it the scar of the flake
    const worn = hoop([0.5, old[1], 0, 0], (e) => ({ k: -flake(e) - 0.008, h: up * 0.49 }));
    const top = hoop(BREAK, (e) => ({ k: -flake(e) + 0.004, h: up * 0.4 }));
    const scar = hoop(BREAK, (e) => ({ k: e.jag(up * 0.3) - flake(e) * 0.25, h: up * (0.32 - Math.min(0.18, (flake(e) - 0.005) * 5)) }));
    return { middle, rows: [...flat, worn, top, scar] };
  };
  const [upper, lower] = [face(1), face(-1)];
  const wall = [0.1, -0.12].map((h) => hoop(BREAK, (e) => ({ k: e.jag(h), h })));
  const skin = [...upper.rows, ...wall, ...lower.rows.reverse()];
  const next = (k: number) => (k + 1) % around;
  for (let i = 0; i + 1 < skin.length; i++) rim.forEach((_, k) => form.quad(skin[i][k], skin[i][next(k)], skin[i + 1][next(k)], skin[i + 1][k]));
  rim.forEach((_, k) => {
    form.tri(upper.middle, skin[0][next(k)], skin[0][k]);
    form.tri(lower.middle, skin[skin.length - 1][k], skin[skin.length - 1][next(k)]);
  });
  const g = form.settle(new THREE.Vector3(1, 0, 0));
  g.userData.axis = new THREE.Vector2(Math.cos(turn), Math.sin(turn));
  return g;
}

const SHARD = /* glsl */ `
uniform mat3 uFrame;
uniform vec3 uClay, uCore, uSilt;
uniform vec2 uAxis;       // the way the tile curves
void skin(inout Skin s, vec3 p, vec3 n){
  vec3 q = uFrame*p + uShift;
  vec4 a = grain(q, vec3(.9), 0.);
  vec4 b = grain(q, vec3(3.6), .37);
  vec4 c = fleck(q, vec3(3.), .71);
  vec4 d = FROM_MID(fleck(q, vec3(10.), .13));
  vec4 f = ONLY_HIGH(fleck(q, vec3(23.), .29));
  // the break is ragged, and flakes have come off along the edge
  float raw = smoothstep(.38, .62, vTraits.x + .8*b.w + .6*c.w), old = 1. - raw;
  // outside, the marks of the board the clay was smoothed with, all along the tile
  vec2 uv = vec2(dot(p.xz, uAxis), dot(p.xz, vec2(-uAxis.y, uAxis.x)));
  vec4 l = grain(vec3(uv, 0.) + uShift, vec3(7., .5, 1.), .2);
  float scraped = old*(1. - vTraits.y);
  // inside, the weave of the cloth it was laid on, worn away in places; from afar it would only shimmer
  vec2 w = (uv + .02*a.w)*330., thread = sin(w);
  float cloth = vTraits.y*smoothstep(-.16, .12, a.w + .5*b.w)*old*(1. - smoothstep(.7, 1.5, length(fwidth(w))));
  float pore = smoothstep(.17, .36, -.9*d.w - .4*c.w);
  vec3 clay = uClay*(1. + .55*a.w + .30*b.w + .35*l.w*scraped + .08*thread.x*thread.y*cloth);
  // dry silt stays in the marks and the lower places
  clay = mix(clay, uSilt, .30*smoothstep(.02, .34, -.8*a.w - .5*b.w - .6*l.w*scraped))*(1. - .35*pore);
  // the oldest breaks have gone nearly as dark as the outside
  vec3 core = mix(uClay*1.5, uCore, smoothstep(-.14, .10, a.w + .4*b.w))*(1. + .7*b.w + 1.1*c.w);
  s.colour = mix(clay, core, raw)*(1. + .25*c.w + .5*d.w + .7*f.w);
  s.hollow = clamp(.12 - .4*b.w - .5*c.w - .3*d.w - .8*l.w*scraped - .1*thread.x*thread.y*cloth + .5*pore*old, 0., 1.);
  s.rough = mix(.78, .97, max(raw, s.hollow));
  s.slope = (a.xyz*.004 + b.xyz*mix(.0018, .0070, raw) + c.xyz*mix(.0010, .0058, raw) + d.xyz*(mix(.0006, .0018, raw) + .0024*pore) + f.xyz*.0004)*uFrame;
  vec2 line = l.xy*.0035*scraped + cloth*.20*vec2(cos(w.x)*thread.y, thread.x*cos(w.y));
  s.slope.xz += line.x*uAxis + line.y*vec2(-uAxis.y, uAxis.x);
}`;

export function shards(q: Quality): Kind {
  const [around, rings] = { low: [24, 1], mid: [44, 2], high: [80, 4] }[q];
  return {
    name: 'shard',
    shapes: 11,
    shape: (i) => shard(random(700 + i), around, rings, rough(q).at),
    glsl: SHARD,
    matte: true,
    dress(seed, shape) {
      const r = random(seed * 7 + 4);
      return {
        uFrame: { value: spin(r) },
        uShift: { value: drift(r) },
        uClay: { value: tint(r, '#4b4946', 0.2) },
        uCore: { value: tint(r, '#998e7d', 0.12) },
        uSilt: { value: tint(r, '#7d776b', 0.1) },
        uAxis: { value: shape.userData.axis },
      };
    },
  };
}
