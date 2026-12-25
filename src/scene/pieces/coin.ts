import * as THREE from 'three';
import type { Quality } from '../types';
import { drift, tint } from './dress';
import { covered } from './earth';
import { Form, type Traits } from './form';
import { INSCRIPTION } from './kaiyuan';
import { MIRROR } from './metal';
import { between, random, type Rng } from './random';
import { rough, type Solid } from './solid';
import type { Kind } from './surface';

export { porcelain } from './porcelain';

const TAU = Math.PI * 2;

/** The coin of the Tang is 24 mm wide and 2 mm thick, and has a hole of 7 mm. Half of the first and last, and a little thicker, or it would look like a sticker. */
const [WIDE, THICK, HOLE] = [0.35, 0.054, 0.098];
/** How wide the raised rims are, outside and round the hole, and half of how wide a stroke is. */
const [RIM, LIP, STROKE] = [0.052, 0.018, 0.0072];

interface Cut {
  /** corners round it. The hole wants a multiple of eight. */
  around: number;
  /** The rounded edge: how far in, and how far below the face. */
  edge: readonly (readonly [number, number])[];
}
const CUTS: Record<Quality, Cut> = {
  low: { around: 32, edge: [[0.007, 0], [0, 0.009]] },
  mid: { around: 72, edge: [[0.007, 0], [0, 0.009]] },
  high: { around: 120, edge: [[0.009, 0], [0.002, 0.003], [0, 0.01]] },
};

/** Traits: where on the coin, 1 on the side with the inscription, 1 where the edge has broken away. */
function coin(r: Rng, { around, edge }: Cut, noise: Solid['at'], chipped: boolean) {
  const form = new Form();
  form.plain = true;
  form.sink = 0.007;
  const o = r() * 9;
  const [wide, thick] = [WIDE * between(r, 0.965, 1.01), THICK * between(r, 0.9, 1.1)];
  // The hole was filed by hand, and is never quite in the middle.
  const hole = { x: between(r, -0.006, 0.006), z: between(r, -0.006, 0.006), turn: between(r, -0.09, 0.09), half: HOLE * between(r, 0.94, 1.06) };
  const bite = chipped ? { at: r() * TAU, off: between(r, 0.87, 0.93) } : null;
  const rays = Array.from({ length: around }, (_, i) => {
    const a = (i / around) * TAU;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const square = hole.half / Math.max(Math.abs(c), Math.abs(s));
    const [x, z] = [c - s * hole.turn, s + c * hole.turn];
    const whole = wide * (1 + 0.012 * noise(o + c * 0.4, s * 0.4, 0.2) + 0.007 * noise(o + c * 1.9, s * 1.9, 0.5));
    const broken = bite ? (wide * bite.off * (1 + 0.09 * noise(o + c * 1.3, s * 1.3, 0.7))) / Math.max(0.2, Math.cos(a - bite.at)) : 9;
    return { c, s, in: [hole.x + x * square, hole.z + z * square], out: Math.min(whole, broken), raw: +(broken < whole), jag: (h: number) => 0.02 * noise(o + c * 1.7, s * 1.7, h * 9) };
  });
  const written = (y: number): number => +(y > thick / 2);
  const outer = (inwards: number, y: number) =>
    rays.map((e) => {
      const k = e.out - inwards * (1 - 0.5 * e.raw) + e.raw * e.jag(y);
      const traits: Traits = [e.c * k, e.s * k, written(y), e.raw];
      return form.vertex(e.c * k, y, e.s * k, traits);
    });
  const inner = (y: number) => rays.map(({ in: [x, z] }) => form.vertex(x, y, z, [x, z, written(y), 0]));
  const strip = (from: number[], to: number[]) => from.forEach((_, k) => form.quad(from[k], from[(k + 1) % around], to[(k + 1) % around], to[k]));
  // From below: a heap keeps the first corner it finds in each place, and what it has to know is the side a piece lies on.
  const rows = [inner(0), ...edge.map(([k, y]) => outer(k, y)), ...[...edge].reverse().map(([k, y]) => outer(k, thick - y)), inner(thick)];
  for (let i = 0; i + 1 < rows.length; i++) strip(rows[i + 1], rows[i]);
  strip(inner(0), inner(thick));
  const way = r() * TAU;
  const g = form.build(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(Math.cos(way), 0, Math.sin(way)), between(r, 0.03, 0.085)));
  g.userData.hole = new THREE.Vector4(hole.x, hole.z, hole.turn, hole.half);
  g.userData.rim = wide - RIM;
  return g;
}

const COIN = /* glsl */ `
uniform vec3 uBronze, uBrown, uGreen, uSoil;
uniform vec4 uHole;     // where its middle is, how far it is turned, and half its width
uniform vec4 uUsed;     // how much hands have polished it, how much verdigris and how much earth there is on it, and where its rim begins
float metal;
${INSCRIPTION}
float bump(float x){ return exp(-x*x); }
// A step from 0 to 1 at 0: how high, and how steep.
vec2 rise(float x, float soft){
  float t = clamp(.5 + .5*x/soft, 0., 1.);
  return vec2(t*t*(3. - 2.*t), 3.*t*(1. - t)/soft);
}
void skin(inout Skin s, vec3 p, vec3 n){
  vec3 q = p + uShift;
  vec4 a = grain(q, vec3(1.3), 0.);
  vec4 b = grain(q, vec3(4.4), .37);
  vec4 c = FROM_MID(fleck(q, vec3(5.), .71));
  vec4 d = ONLY_HIGH(fleck(q, vec3(14.), .13));
  float soft = max(.0040, .7*length(fwidth(vTraits.xy)));
  vec2 u = vTraits.xy + .0045*vec2(b.w, a.w - b.w);
  float raw = smoothstep(.86, .98, vTraits.w), face = smoothstep(.6, .9, abs(n.y))*(1. - raw);

  // the rims, and between them the inscription
  float r = length(u);
  vec2 v = u - uHole.xy;
  v += uHole.z*vec2(v.y, -v.x);
  float side = max(abs(v.x), abs(v.y)) - uHole.w;
  vec2 outer = rise(r - uUsed.w, soft), lip = rise(${LIP} - side, soft), ink = vec2(0.);
  vec3 near = vec3(1., 0., 1.);
  if (vTraits.z > .5 && r < uUsed.w + soft && side > ${LIP} - soft) near = written(u);
  float off = sqrt(near.z);
  // a line thinner than a pixel gets fainter, not wider
  ink = rise(${STROKE} - off, soft)*(soft > ${STROKE} ? 4.*${STROKE}*soft/((${STROKE} + soft)*(${STROKE} + soft)) : 1.);
  float high = max(max(outer.x, lip.x), ink.x);
  vec2 up = outer.y*u/max(r, .01) - lip.y*(abs(v.x) > abs(v.y) ? vec2(sign(v.x), 0.) : vec2(0., sign(v.y))) - ink.y*near.xy/max(off, .0001);
  float foot = (1. - high)*max(max(bump((uUsed.w - r)/.020), bump((side - ${LIP})/.020)), .8*bump((off - ${STROKE})/.012));
  high = mix(.8, high, face);

  // brown all over, and golden where hands have been: on all that is raised, and most along its edges
  float edge = face*(bump((r - uUsed.w - ${RIM})/.018) + .5*bump((r - uUsed.w)/.010) + .5*bump((side - .5*${LIP})/.012));
  float hand = smoothstep(-.30, .42, uUsed.x + .62*high + .16*edge - .60 + .60*a.w + .5*b.w + .22*c.w + .25*d.w)*(1. - .8*raw);
  vec3 col = mix(uBrown*(1. + .7*a.w + .6*b.w + .5*c.w + .5*d.w), uBronze*(1. + .25*a.w + .2*b.w + .25*c.w + .35*d.w), hand);
  float green = smoothstep(-.02, .16, uUsed.y + .8*a.w + .6*b.w + .5*c.w + .5*d.w - .22*high + .12*foot - .42);
  col = mix(col, uGreen*(.95 + 1.1*b.w + 1.1*c.w + .8*d.w), green);
  float soil = smoothstep(.0, .30, uUsed.z*(.18 + .75*foot)*(1. - high) + .35*b.w + .45*c.w + .5*d.w + .3*a.w - .22);
  col = mix(col, uSoil*(1. + .4*b.w + .6*c.w + .5*d.w), .9*soil);
  s.colour = col;
  metal = .9*hand*(1. - green)*(1. - soil);
  s.hollow = clamp(.10 + .35*foot + .10*(1. - high) - .4*c.w - .3*d.w, 0., 1.);
  s.rough = mix(mix(.64, .38 + .3*b.w + .3*c.w + .3*d.w, hand), .97, max(green, soil));
  // The flanks turn so fast that with this polish the sun in them would be thinner than a pixel, and look like stitches.
  float flank = max(max(outer.y, lip.y), ink.y)*soft;
  s.rough = mix(s.rough, max(s.rough, .71), face*smoothstep(.0, .05, flank));
  s.slope = .0115*face*vec3(up.x, 0., up.y);
  s.slope += a.xyz*.0035 + b.xyz*(.0016 + .004*raw) + c.xyz*(.0005 + .0014*max(green, soil) + .003*raw) + d.xyz*.0002;
}`;

export const coins = (q: Quality): Kind => ({
  name: 'coin',
  shapes: 7,
  shape: (i) => coin(random(1700 + i), CUTS[q], rough(q).at, i === 2 || i === 5),
  glsl: COIN,
  lit: MIRROR,
  stiff: covered(),
  dress(seed, shape) {
    const r = random(seed * 7 + 1700);
    return {
      uShift: { value: drift(r) },
      uBronze: { value: tint(r, '#a98050', 0.14) },
      uBrown: { value: tint(r, '#40301f', 0.24) },
      uGreen: { value: tint(r, '#587a62', 0.16) },
      uSoil: { value: tint(r, '#a48a66', 0.12) },
      uHole: { value: shape.userData.hole },
      uUsed: { value: new THREE.Vector4(between(r, -0.02, 0.42), between(r, -0.1, 0.34), between(r, 0.2, 1), shape.userData.rim) },
    };
  },
});
