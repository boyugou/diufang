import * as THREE from 'three';
import type { Quality } from '../types';
import { drift, pick, tint } from './dress';
import { covered } from './earth';
import { Form, type Traits } from './form';
import { between, random, type Rng } from './random';
import { rough, type Solid } from './solid';
import type { Kind } from './surface';

const TAU = Math.PI * 2;
type Spot = readonly [x: number, z: number];

/** Every shard is from a dish like this one, half as wide as this. Its middle lies at z = -away from that of the shard. */
const DISH = 1.75;

interface Cut {
  around: number;
  rings: number;
  /** How high on the break there are corners: 0.5 is the painted face, -0.5 the one below. */
  wall: readonly number[];
}
const CUTS: Record<Quality, Cut> = {
  low: { around: 40, rings: 1, wall: [0] },
  mid: { around: 68, rings: 2, wall: [0.16, -0.16] },
  high: { around: 112, rings: 4, wall: [0.22, 0, -0.22] },
};

/** Three to five sharp corners, in order round the shard. With `lip` the first side is a piece of the dish's rim. */
function corners(r: Rng, n: number, lip: boolean, away: number): Spot[] {
  if (!lip) {
    const turn = r() * TAU;
    return Array.from({ length: n }, (_, i) => {
      // a triangle has little to show, and must not become a splinter
      const a = turn + ((i + between(r, -0.2, 0.2) * (n === 3 ? 0.5 : 1)) / n) * TAU;
      const far = n === 3 ? between(r, 0.36, 0.42) : between(r, 0.28, 0.39);
      return [Math.cos(a) * far, Math.sin(a) * far];
    });
  }
  const ends = [between(r, 0.25, 0.34), -between(r, 0.25, 0.34)].map((x): Spot => [x, Math.sqrt(DISH * DISH - x * x) - away]);
  const rest = Array.from({ length: n - 2 }, (_, i): Spot => {
    const a = Math.PI * (1.14 + (0.72 * (i + 0.5 + between(r, -0.25, 0.25))) / (n - 2));
    const far = between(r, 0.27, 0.38);
    return [Math.cos(a) * far, Math.sin(a) * far];
  });
  return [...ends, ...rest];
}

/**
 * A shard of a bowl or a plate. Traits: where it is on the shard as it was before it was bent, 0 glaze … 1 break,
 * 1 on the side without a painting.
 */
function shard(r: Rng, { around, rings, wall }: Cut, noise: Solid['at'], n: number, lip: boolean) {
  const form = new Form();
  form.sink = 0.008;
  const o = r() * 9;
  const away = lip ? DISH - between(r, 0.19, 0.25) : 0;
  const thick = between(r, 0.066, 0.086);
  const bend = between(r, 0.65, 1.05) * (r() < 0.6 ? 1 : -1);

  const at = corners(r, n, lip, away);
  const sides = at.map((from, i) => {
    const to = at[(i + 1) % n];
    // out or in, but three straight sides would leave little to see
    return { from, to, long: Math.hypot(to[0] - from[0], to[1] - from[1]), bow: n === 3 ? between(r, 0.03, 0.065) : between(r, -0.036, 0.036), start: 0 };
  });
  let length = 0;
  for (const s of sides) {
    s.start = length;
    length += s.long;
  }
  // Even steps round the outline, but for those next to a corner, which go right to it.
  const steps = Array.from({ length: around }, (_, i) => (i / around) * length);
  for (const s of sides) steps[Math.round((s.start / length) * around) % around] = s.start;
  const rim = steps.map((s) => {
    const i = sides.reduce((found, side, k) => (side.start <= s ? k : found), 0);
    const { from, to, long, bow, start } = sides[i];
    const t = (s - start) / long;
    const glazed = lip && i === 0 && t > 0;
    let [x, z] = [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t];
    if (glazed) z = Math.sqrt(DISH * DISH - x * x) - away;
    else {
      const off = (bow * 4 + 0.09 * noise(o + x * 2.4, z * 2.4, 0.1)) * t * (1 - t);
      [x, z] = [x + ((to[1] - from[1]) / long) * off, z - ((to[0] - from[0]) / long) * off];
    }
    const far = Math.hypot(x, z);
    // where the edge flaked, the glaze ends further in
    const flake = [1, -1].map((face) => (glazed ? 0 : 0.055 * Math.max(0, noise(o + x * 1.5, z * 1.5, face * 0.6) - 0.1)));
    return { x: x / far, z: z / far, far, glazed, flake, jag: (h: number) => (glazed ? 0 : 0.013 * noise(o + x * 2, z * 2, h * 0.9)) };
  });
  type Ray = (typeof rim)[number];

  /** `h` is the height within the sheet, and the dish is a ball as far as one can see. */
  const vertex = (x: number, z: number, h: number, traits: Traits) => {
    const wide = 1 + h * thick * bend;
    return form.vertex(x * wide, h * thick - ((x * x + z * z) * bend) / 2, z * wide, traits);
  };
  const hoop = (f: (e: Ray) => { k: number; h: number; raw: number }) =>
    rim.map((e) => {
      const { k, h, raw } = f(e);
      const [x, z] = [e.x * (e.far + k), e.z * (e.far + k)];
      return vertex(x, z, h, [x, z, e.glazed ? 0 : raw, +(h < 0)]);
    });
  const side = (up: 1 | -1) => {
    const flake = (e: Ray) => e.flake[up > 0 ? 0 : 1];
    return [
      hoop((e) => ({ k: e.glazed ? -0.024 : -0.006 - flake(e), h: up * 0.5, raw: 0 })),
      hoop((e) => ({ k: e.glazed ? -0.007 : -0.5 * flake(e), h: up * (e.glazed ? 0.41 : 0.43 - 4 * flake(e)), raw: 1 })),
    ];
  };
  // The side below comes first: a heap keeps the first corner it finds in each place, and what it has to know is the side a piece lies on.
  const [bottom, lower] = [vertex(0, 0, -0.5, [0, 0, 0, 1]), side(-1)];
  const [top, upper] = [vertex(0, 0, 0.5, [0, 0, 0, 0]), side(1)];
  const flat = Array.from({ length: rings }, (_, i) => hoop((e) => ({ k: -e.far * (1 - (i + 1) / (rings + 1)), h: 0.5, raw: 0 })));
  const rows = [...flat, ...upper, ...wall.map((h) => hoop((e) => ({ k: e.jag(h), h, raw: 1 }))), ...lower.reverse()];
  // The outline goes from +x to +z, which is clockwise from above.
  for (let k = 0; k < around; k++) {
    const l = (k + 1) % around;
    form.tri(top, rows[0][l], rows[0][k]);
    for (let i = 0; i + 1 < rows.length; i++) form.quad(rows[i][k], rows[i][l], rows[i + 1][l], rows[i + 1][k]);
    form.tri(bottom, rows[rows.length - 1][k], rows[rows.length - 1][l]);
  }
  const g = form.settle();
  g.userData.away = away;
  return g;
}

const PORCELAIN = /* glsl */ `
#define DISH ${DISH}
uniform vec3 uGlaze, uBody, uSoil;
uniform vec3 uInk;       // what the cobalt swallows of red, green and blue
uniform vec4 uPlace;     // how far from the middle of the dish this was, where round it, and how it is turned
uniform vec4 uKept;      // how dark it is painted, how stained the break is, how much earth is left, and how crackled the glaze is
float press;    // how hard the brush was pressed on
// A stroke that is thinner than a pixel gets fainter, or it would look wider from afar.
float brush(float d, float wide, float soft){
  wide *= max(press, .05);
  return (1. - smoothstep(wide - soft, wide + soft, abs(d)))*wide/(wide + .19*max(0., soft - wide));
}
// A petal or a leaf from end to end of x = -1…1: a dark outline with a vein, and a pale wash in it.
float leaf(float x, float y, float wide, float soft){
  float d = abs(y) - wide*(1. - x*x);
  return max(max(brush(d, .009, soft), .26*step(d, 0.)*(1. - .35*x)), .8*brush(y, .005, soft)*smoothstep(.85, .55, abs(x)));
}
// What was painted on the dish: rings, a tendril that winds round between them, and a flower in the middle.
float painted(vec2 at, float soft){
  float r = length(at), turn = atan(at.x, at.y);
  float ink = max(max(brush(r - 1.648, .018, soft), brush(r - 1.590, .008, soft)), max(brush(r - .780, .016, soft), brush(r - .726, .007, soft)));
  if (r < .70) {
    float y = (fract(turn*${(11 / TAU).toFixed(5)}) - .5)*${(TAU / 11).toFixed(5)}*r;
    vec2 net = abs(fract(at*9.) - .5)/9.;
    return max(ink, max(leaf((r - .42)/.21, y, .078, soft), max(brush(r - .165, .012, soft), step(r, .165)*.75*brush(min(net.x, net.y), .006, soft))));
  }
  if (r > 1.56 || r < .82) return ink;
  // Seven waves, each half of which is an arch, once upright and once upside down.
  float t = turn*${(14 / TAU).toFixed(5)}, f = fract(t) - .5;
  vec2 q = vec2(f*${((TAU / 14) * 1.19).toFixed(5)}, mod(floor(t), 2.) < .5 ? r - 1.19 : 1.19 - r);
  float rise = sin(3.14159*f);
  ink = max(ink, brush((q.y - .125*cos(3.14159*f))/sqrt(1. + .55*rise*rise), .015, soft));
  // two leaves stand on it
  vec2 v = vec2(abs(q.x), q.y) - vec2(.115, .230);
  ink = max(ink, leaf(dot(v, vec2(.766, .643))/.125, dot(v, vec2(-.643, .766)), .046, soft));
  // and a flower hangs from it
  v = q - vec2(0., -.105);
  float far = length(v);
  if (far < .2) {
    float y = (fract(atan(v.x, v.y)*${(8 / TAU).toFixed(5)}) - .5)*${(TAU / 8).toFixed(5)}*far;
    ink = max(ink, max(leaf((far - .100)/.062, y, .036, soft), brush(far, .024, soft)));
  }
  return max(ink, brush(length(vec2(q.x, q.y - clamp(q.y, .055, .12))), .009, soft));
}
void skin(inout Skin s, vec3 p, vec3 n){
  vec3 q = p + uShift;
  vec4 a = grain(q, vec3(1.2), 0.);
  vec4 b = grain(q, vec3(4.1), .37);
  vec4 c = FROM_MID(fleck(q, vec3(4.6), .71));
  vec4 d = ONLY_HIGH(fleck(q, vec3(13.), .13));
  float raw = smoothstep(.25, .60, vTraits.z);

  // cobalt under the glaze: it ran a little, and lies thick where the brush stood
  float soft = max(.0065, .7*length(fwidth(vTraits.xy)));
  vec2 at = vec2(dot(vTraits.xy, uPlace.zw), dot(vTraits.xy, vec2(-uPlace.w, uPlace.z)) + uPlace.x);
  at = vec2(at.x*cos(uPlace.y) + at.y*sin(uPlace.y), at.y*cos(uPlace.y) - at.x*sin(uPlace.y));
  press = 1. + .6*b.w + 1.9*a.w;
  float ink = painted(at + vec2(.05*a.w + .014*b.w, .014*c.w - .05*a.w), soft)*(1. - vTraits.w);
  float thick = uKept.x*(1. + 1.7*a.w + 1.4*b.w + 1.5*c.w);
  // From afar a pixel holds both ink and white, and then it is mostly their light that is mixed. Ink spread thin over all of it would make a shard blue.
  vec3 light = mix(exp(-ink*thick*uInk), 1. - ink*(1. - exp(-thick*uInk)), .55*smoothstep(.0065, .020, soft));
  // the glaze is bluer where it is thick
  vec3 col = uGlaze*(1. + vec3(.34, .20, .10)*a.w + .06*b.w)*light;
  // the lip of the dish was dipped in brown
  col = mix(col, vec3(.085, .040, .017)*(1. + 1.5*b.w + 1.5*c.w), .92*smoothstep(-.024, -.012, length(at) - DISH + .04*b.w)*(1. - vTraits.w));

  // The glaze is crackled, and brown has crept into the cracks. They end on one another, like the joints
  // of a wall, so that is what they are: a wall of bricks pushed out of shape.
  vec2 wall = at*vec2(5.2, 6.4) + vec2(1.2*a.w + .30*b.w, .34*b.w - 1.1*a.w), thin = fwidth(wall);
  wall.x += .37*floor(wall.y);
  vec2 joint = .5 - abs(fract(wall) - .5);
  joint = (1. - smoothstep(vec2(0.), max(thin, .013), joint))*min(vec2(1.), .013/thin);
  float hair = max(joint.x, joint.y)*smoothstep(-.08, .16, a.w + uKept.w)*(1. - vTraits.w);
  col *= 1. - hair*vec3(.40, .52, .64);

  // the break: matt, and stained by the earth it lay in
  vec3 body = uBody*(1. + .30*b.w + .45*c.w + .45*d.w);
  body = mix(body, body*vec3(.84, .72, .56), uKept.y*smoothstep(-.25, .30, a.w + .8*b.w + .3*c.w));
  col = mix(col*(1. - .22*smoothstep(.02, .3, vTraits.z)), body, raw);
  float soil = smoothstep(.0, .36, uKept.z + 1.2*a.w + .6*b.w + .25*c.w + .12*d.w - .42 + .12*raw);
  s.colour = mix(col, uSoil*(1. + .4*b.w + .6*c.w + .4*d.w), .62*soil);
  s.hollow = clamp(raw*(.18 - .5*b.w - .6*c.w) + .2*soil, 0., 1.);
  s.rough = mix(mix(.15 + .10*max(0., b.w) + .25*hair, .92, raw), .97, soil);
  s.slope = a.xyz*.0016 + b.xyz*mix(.0004, .0052, raw) + c.xyz*mix(.00006, .0046, raw) + (c.xyz*.0012 + d.xyz*.0003)*soil + d.xyz*.0011*raw;
}`;

/** How many corners, and which are from the rim of the dish. */
const SHAPES = [
  { n: 4 },
  { n: 4, lip: true },
  { n: 3 },
  { n: 5 },
  { n: 4, lip: true },
  { n: 3 },
  { n: 4 },
  { n: 4 },
  { n: 5, lip: true },
  { n: 3 },
  { n: 4 },
];

export const porcelain = (q: Quality): Kind => ({
  name: 'porcelain',
  shapes: SHAPES.length,
  shape: (i) => shard(random(1800 + i), CUTS[q], rough(q).at, SHAPES[i].n, !!SHAPES[i].lip),
  glsl: PORCELAIN,
  stiff: covered(),
  dress(seed, shape) {
    const r = random(seed * 7 + 1800);
    // from the middle of the dish, from where the tendril is, or from near the rim
    const away = shape.userData.away || pick(seed, [1.17, 0.42, 1.3, 1.12, 0.52]) + between(r, -0.05, 0.05);
    const turn = shape.userData.away ? 0 : r() * TAU;
    return {
      uShift: { value: drift(r) },
      uGlaze: { value: tint(r, pick(seed + 3, ['#bccbce', '#aec1c7', '#c5ceca', '#b3c6d0']), 0.05) },
      uBody: { value: tint(r, '#d9d2c5', 0.07) },
      uSoil: { value: tint(r, '#a48a66', 0.12) },
      uInk: { value: new THREE.Vector3(between(r, 2.4, 2.8), between(r, 1.75, 2.05), between(r, 0.85, 1.25)) },
      uPlace: { value: new THREE.Vector4(away, r() * TAU, Math.cos(turn), Math.sin(turn)) },
      uKept: { value: new THREE.Vector4(between(r, 1.1, 1.8), between(r, 0, 0.8), between(r, -0.16, 0.13), between(r, -0.2, 0.2)) },
    };
  },
});
