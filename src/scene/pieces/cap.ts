import * as THREE from 'three';
import type { Quality } from '../types';
import { drift, pick, tint } from './dress';
import { covered } from './earth';
import { Form, type Traits, type Vec } from './form';
import { MIRROR } from './metal';
import { between, random, type Rng } from './random';
import { rough } from './solid';
import type { Kind } from './surface';

const { smoothstep } = THREE.MathUtils;
const TAU = Math.PI * 2;
const bell = (x: number, w: number) => Math.exp(-((x / w) ** 2));

/** Every crown cap in the world has this many. */
const TEETH = 21;
/** From its middle to the tips of the teeth, how high it is, and how far the teeth stand out and in. */
const [WIDE, HIGH, DEEP] = [0.35, 0.145, 0.05];
/** How far the sheet is folded outwards at some angle: the teeth are a little narrower than what is between them. The shader has the slope of the same formula. */
const SHARP = 0.16;
const fold = (a: number) => (Math.cos(a) + SHARP * Math.cos(2 * a)) / (1 + SHARP);

/** How far out, how high and how deeply folded, in parts of the above: from the middle of the face down to the teeth, and back up the wall on the inside. */
type Row = readonly [out: number, high: number, folded: number];
const OUTSIDE: readonly Row[] = [[0, 1, 0], [0.36, 0.994, 0], [0.66, 0.98, 0], [0.77, 0.95, 0], [0.816, 0.88, 0], [0.843, 0.76, 0.1], [0.864, 0.58, 0.5], [0.887, 0.36, 0.87], [0.914, 0.15, 1], [0.948, 0, 1]];
const INSIDE: readonly Row[] = [[0.918, 0.01, 1], [0.884, 0.18, 1], [0.858, 0.38, 0.85], [0.836, 0.57, 0.45]];
/** What the inside ends in. Face down it is the liner, as thick as a real one. */
const LINER: readonly Row[] = [[0.755, 0.8, 0], [0, 0.828, 0]];
/**
 * Face up it is a ceiling that nobody looks at. It is lower, because a heap feels only the lower three quarters of what lies on it,
 * and the crown of the cap below would come through the face.
 */
const CEILING: readonly Row[] = [[0.75, 0.71, 0], [0, 0.72, 0]];

/** Where the inside begins if the sheet has no thickness. */
const TIPS = OUTSIDE[OUTSIDE.length - 1];
/** How far above the tips the lid of a cup is. */
const LID = 0.16;

interface Cut {
  /** where round a tooth there are corners. 0 is its tip. */
  tooth: readonly number[];
  outside: readonly Row[];
  inside: readonly Row[];
}
const some = (rows: readonly Row[], ...which: number[]) => which.map((i) => rows[i]);

function cuts(q: Quality, up: boolean): Cut {
  const end = up ? CEILING : LINER;
  return {
    low: up
      ? { tooth: [0, 0.5], outside: some(OUTSIDE, 0, 3, 5, 7, 9), inside: [TIPS, ...end] }
      : { tooth: [0, 0.5], outside: some(OUTSIDE, 0, 3, 7, 9), inside: [TIPS, INSIDE[3], ...end] },
    mid: { tooth: [-0.13, 0.13, 0.5], outside: some(OUTSIDE, 0, 2, 4, 5, 7, 9), inside: [...some(INSIDE, 0, 2), ...end] },
    high: { tooth: [-0.12, 0.12, 0.35, 0.65], outside: OUTSIDE, inside: [...INSIDE, ...end] },
  }[q];
}

/**
 * A cap from a bottle, `up` or face down. The paint lies on it as it was printed on the flat sheet.
 * Traits: where in the picture, 0 outside … 1 inside, how deeply folded.
 */
function crown(r: Rng, { tooth, outside, inside }: Cut, up: boolean) {
  const form = new Form();
  form.plain = true;
  form.sink = up ? 0.008 : 0.004;
  // The opener bent the sheet over a line, and lifted the edge beyond it.
  const way = r() * TAU;
  const dent = { cos: Math.cos(way), sin: Math.sin(way), off: between(r, 0.28, 0.6), by: between(r, 0.12, 0.46) };
  const bent = (x: number, y: number, z: number): Vec => {
    const across = x * dent.cos + z * dent.sin;
    const along = z * dent.cos - x * dent.sin;
    const [du, dy] = [across - dent.off * WIDE, y - HIGH];
    const by = dent.by * smoothstep(du / WIDE, -0.14, 0.18);
    const pressed = 0.16 * HIGH * bell(du / WIDE + 0.03, 0.06) * bell(along / WIDE, 0.34) * Math.min(1, dent.by * 3.5);
    const u = dent.off * WIDE + du * Math.cos(by) - dy * Math.sin(by);
    const v = HIGH + du * Math.sin(by) + dy * Math.cos(by) - pressed;
    const at: Vec = [u * dent.cos - along * dent.sin, v, u * dent.sin + along * dent.cos];
    return up ? at : [at[0], -at[1], -at[2]];
  };
  const rays = Array.from({ length: TEETH }, (_, i) =>
    tooth.map((t) => {
      const a = ((i + t) / TEETH) * TAU;
      return { c: Math.cos(a), s: Math.sin(a), out: fold(t * TAU) };
    }),
  ).flat();
  const oval = [between(r, 0.985, 1.015), between(r, 0.985, 1.015)];
  const hoops = (rows: readonly Row[], side: number) => {
    // along the sheet from the middle of its face to here, 1 where the rounding of the edge begins
    let far = 0;
    return rows.map(([out, high, folded], i) => {
      if (i) far += Math.hypot(out - rows[i - 1][0], ((high - rows[i - 1][1]) * HIGH) / WIDE) / 0.8;
      const way = side ? out / 0.8 : far;
      const ring = (e: (typeof rays)[number]) => {
        const at = (k: number) => bent(e.c * k * WIDE * oval[0], (high + (high < 0.1 ? 0.045 * (1 - e.out) : 0)) * HIGH, e.s * k * WIDE * oval[1]);
        const traits: Traits = [e.c * way, e.s * way, side, folded];
        return form.vertex(...at(out + DEEP * folded * e.out), traits, at(out));
      };
      return out ? rays.map(ring) : [ring(rays[0])];
    });
  };
  const rows = [...hoops(outside, 0), ...hoops(inside, 1)];
  // Over a cup there is a lid that is never drawn. A heap knows how high it is at a few points only, and between those a rim as thin
  // as this would come up through the floor of the next cup. It lies a little higher than the rim, since pieces press into each other.
  const [lid] = up ? [[]] : hoops([[TIPS[0], -LID, 1]], 0);
  const n = rays.length;
  for (let i = 0; i + 1 < rows.length; i++) {
    if (i + 1 === outside.length && inside[0] === TIPS) continue;
    for (let k = 0; k < n; k++) {
      const l = (k + 1) % n;
      if (!i) form.tri(rows[0][0], rows[1][l], rows[1][k]);
      else if (i + 2 === rows.length) form.tri(rows[i + 1][0], rows[i][k], rows[i][l]);
      else form.quad(rows[i][k], rows[i][l], rows[i + 1][l], rows[i + 1][k]);
    }
  }
  // Face up it stands on its teeth, with a crumb of earth under some of them.
  const lean = r() * TAU;
  const g = up ? form.build(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(Math.cos(lean), 0, Math.sin(lean)), between(r, 0.01, 0.07))) : form.settle();
  g.userData.dent = new THREE.Vector4(dent.cos, dent.sin, dent.off / 0.8, dent.by);
  if (up) return g;
  const drawn = g.index!.array;
  g.setIndex([...drawn, ...lid.slice(2).flatMap((c, k) => [lid[0], lid[k + 1], c])]);
  g.setDrawRange(0, drawn.length);
  g.userData.height -= LID * HIGH;
  return g;
}

/** Where a face has slid over other things, all in one direction. */
const SCRATCHES = /* glsl */ `
#if FINE > 0
  vec4 e = grain(vec3(vTraits.xy*mat2(uDent.x, uDent.y, -uDent.y, uDent.x), 0.) + uShift, vec3(.05, 1.7, 1.), .5);
  gone = max(gone, .8*crease(e, .010).w*smoothstep(-.10, .25, a.w + .8*b.w + uUsed.x)*smoothstep(1.02, .92, far)*(1. - inside));
#endif
`;

const CAP = (up: boolean) => /* glsl */ `
uniform vec3 uRed, uPale, uWarm, uLiner;
uniform vec4 uPrint;    // which picture, how many rays it has, and how far beside the middle it was printed
uniform vec4 uDent;     // which way the opener was, how far out, and how far it bent the sheet
uniform vec4 uUsed;     // how much paint has gone, how much rust there is, how much soda has dried on the liner, and whether that is cork
float metal;
float within(float d, float px){ return 1. - smoothstep(-px, px, d); }
float bump(float x){ return exp(-x*x); }
// A line, so wide on either side. One that is thinner than a pixel gets fainter, or it would look wider from afar.
float line(float d, float wide, float px){ return within(abs(d) - wide, px)*wide/(wide + .19*max(0., px - wide)); }
// What is printed in the pale colour and what in the warm one. All of it is drawn once and repeated round the middle.
// Red rules on every one of them: from afar these caps have to be darker than those that show their liner.
vec2 picture(vec2 q, float px){
  float r = length(q), w = 6.2831853/uPrint.y, turn = atan(q.y, q.x);
  float a = mod(turn + (uPrint.x > 3.5 ? 1.5*r : 0.), w) - .5*w;
  vec2 f = r*vec2(cos(a), abs(sin(a)));
  // rings, the outer ones with a scalloped edge
  if (uPrint.x < .5) {
    float wave = .045*cos(6.2831853*a/w);
    return vec2(max(within(r - .12, px), max(line(r - .26, .020, px), max(line(r - .47 + wave, .034, px), line(r - .66 + wave, .015, px)))), 0.);
  }
  // a slice of orange
  if (uPrint.x < 1.5) return vec2(line(r - .59, .020, px), within(max(r - .51, max(.026 - r*sin(.5*w - abs(a)), .10 - r)), px));
  // a star with eight points, as it is sewn on children's shoes
  if (uPrint.x < 2.5) return vec2(max(within(dot(f - vec2(.64, 0.), vec2(.2686, .9633)), px), within(length(r*vec2(cos(.5*w - abs(a)), sin(.5*w - abs(a))) - vec2(.62, 0.)) - .036, px)), within(r - .11, px));
  // the sun as a child draws it
  if (uPrint.x < 3.5) return vec2(0., max(within(r - .28, px), within(length(vec2(f.x - clamp(f.x, .43, .62), f.y)) - .034, px)));
  // a pinwheel
  return vec2(within(max(-min(r*sin(a), r*sin(.36*w - a)), max(r - .66, .10 - r)), px), 0.);
}
void skin(inout Skin s, vec3 p, vec3 n){
  vec3 q = p + uShift;
  vec4 a = grain(q, vec3(1.6), 0.);
  vec4 b = grain(q, vec3(5.2), .37);
  vec4 c = FROM_MID(fleck(q, vec3(5.5), .71));
  vec4 d = ONLY_HIGH(fleck(q, vec3(15.), .13));
  float far = length(vTraits.xy), round = atan(vTraits.y, vTraits.x)*${TEETH}.;
  float px = .7*length(fwidth(vTraits.xy));
  float tooth = vTraits.w*(cos(round) + ${SHARP}*cos(2.*round))/${1 + SHARP};
  float inside = smoothstep(.3, .7, vTraits.z);

  // the paint, and where it has gone: at the rounding, on the teeth, where the opener stood, and in scratches
  vec2 print = ${up ? 'far < 1.05 ? picture((vTraits.xy + uPrint.zw)/1.2, px/1.2) : ' : ''}vec2(0.);
  vec3 paint = mix(mix(uRed, uPale, print.x), uWarm, print.y)*(1. + .22*a.w + .12*b.w + .12*c.w);
  float bend = (dot(vTraits.xy, uDent.xy) - uDent.z)/.045;
  float rub = .36*bump((far - .99)/.06) + .62*smoothstep(.3, 1., tooth)*smoothstep(1.05, 1.45, far) + 1.5*uDent.w*bump(bend) + uUsed.x;
  float gone = smoothstep(.0, .06, rub + .55*b.w + .75*c.w + .8*d.w + .3*a.w - .62);
${up ? SCRATCHES : ''}  float rust = smoothstep(.0, .14, uUsed.y*(.25 + smoothstep(1.32, 1.56, mix(far, far + .38, inside))) + .4*b.w + .3*a.w + .7*c.w + .6*d.w - .44)*max(gone, inside);
  vec3 tin = mix(vec3(.40, .39, .37), vec3(.60, .59, .56), inside)*(1. + .16*a.w + .12*b.w + .16*c.w + .3*d.w);

  // the liner, and the ring that the bottle has left in it
  float r = far, lined = inside*within(r - .86, px);
  float trough = 0., steps = 0.;
  vec3 liner = uLiner;
  if (lined > 0.) {
    trough = smoothstep(.61, .64, r)*(1. - smoothstep(.72, .75, r));
    steps = bump((r - .735)/.02) - bump((r - .625)/.02) - 1.3*bump((r - .855)/.022) + .45*bump((r - .30)/.02);
    liner *= 1. + .10*a.w + .10*b.w + .10*c.w - .14*trough;
    liner *= 1. - uUsed.w*(.38*smoothstep(.10, .24, c.w + .3*b.w) + .25*smoothstep(.0, .3, d.w));
    liner = mix(liner, liner*vec3(.60, .38, .17), uUsed.z*smoothstep(.0, .3, a.w + .5*b.w + .25*trough - .02));
  }

  float bare = max(gone, inside)*(1. - lined);
  vec3 col = mix(paint, tin, bare);
  // earth that no rubbing gets at
  float deep = smoothstep(.1, -.6, tooth)*vTraits.w*(1. - inside) + inside*bump((r - .93)/.07);
  col = mix(col, vec3(.23, .165, .10), .45*deep*smoothstep(-.25, .25, b.w + .6*c.w));
  col = mix(col, mix(vec3(.060, .022, .010), vec3(.19, .072, .026), .5 + 1.3*c.w + 1.2*d.w + .6*b.w), rust*(1. - lined));
  s.colour = mix(col, liner, lined);
  metal = .88*bare*(1. - rust)*(1. - .5*deep);
  float corner = inside*smoothstep(.70, .93, r)*(1. - smoothstep(.95, 1.16, r));
  s.hollow = clamp(.45*deep + .55*corner + .35*lined*trough + .3*lined*smoothstep(.80, .86, r) - .3*c.w, 0., 1.);
  s.rough = mix(.30 + .25*b.w + .35*c.w + .3*d.w + .2*max(0., a.w), .34 + .3*c.w + .25*b.w + .3*d.w, bare);
  s.rough = mix(mix(s.rough, .95, rust), .5 + .35*uUsed.w, lined);
  // the folds of the teeth, and the steps of the liner
  s.slope = cross(vec3(0., 1., 0.), n)*(${up ? '' : '-'}1.*vTraits.w*${((DEEP * TEETH) / (1 + SHARP)).toFixed(4)}*(sin(round) + ${2 * SHARP}*sin(2.*round)));
  s.slope += lined*.55*steps*vec3(p.x, 0., p.z)/max(length(p.xz), .02);
  s.slope += a.xyz*.0045 + b.xyz*.0013 + c.xyz*.0003*(1. + 2.*rust) + (1. - 2.*inside)*gone*(1. - gone)*(.55*b.xyz + .75*c.xyz)*-.004;
}`;

/** Years in pockets have scuffed the paint. With all of its gloss a face, flat as it is, would mirror the sky as a whole, and red would be pink from afar. */
const SCUFFED = /* glsl */ `
{
  float dull = 1. - .55*(1. - metal);
  reflectedLight.directSpecular *= dull;
  reflectedLight.indirectSpecular *= dull;
}
`;

/** Which picture, how many rays, the pale colour and the warm one. All of them are our own. */
const PRINTS = [
  { kind: 0, rays: 10, pale: '#e9ddc0', warm: '#e9ddc0' },
  { kind: 3, rays: 11, pale: '#e9ddc0', warm: '#e2a53a' },
  { kind: 2, rays: 8, pale: '#e8dec4', warm: '#7b1c17' },
  { kind: 4, rays: 7, pale: '#e9dfc6', warm: '#e9dfc6' },
  { kind: 1, rays: 9, pale: '#ecdfba', warm: '#d4751c' },
];
const REDS = ['#731915', '#7e2217', '#6a1518', '#781c16'];

const caps = (name: string, up: boolean, first: number) =>
  (q: Quality): Kind => {
    rough(q);
    return {
      name,
      shapes: 7,
      shape: (i) => crown(random(first + i), cuts(q, up), up),
      glsl: CAP(up),
      lit: up ? SCUFFED + MIRROR : MIRROR,
      // a cup fills up
      stiff: covered(up ? undefined : '.035*traits.z*smoothstep(1.12, 1.03, length(traits.xy))'),
      dress(seed, shape) {
        const r = random(seed * 7 + first);
        const print = pick(seed, PRINTS);
        const [way, off] = [r() * TAU, between(r, 0, 0.05)];
        const cork = r() < 0.12;
        return {
          uShift: { value: drift(r) },
          uRed: { value: tint(r, REDS[Math.floor(r() * REDS.length)], 0.12) },
          uPale: { value: tint(r, print.pale, 0.06) },
          uWarm: { value: tint(r, print.warm, 0.06) },
          uLiner: { value: tint(r, cork ? '#b5a07b' : '#d6d3c6', 0.07) },
          uPrint: { value: new THREE.Vector4(print.kind, print.rays, Math.cos(way) * off, Math.sin(way) * off) },
          uDent: { value: shape.userData.dent },
          uUsed: { value: new THREE.Vector4(between(r, -0.06, 0.2), between(r, 0.1, 0.5), r() < 0.4 ? between(r, 0.3, 0.8) : 0, +cork) },
        };
      },
    };
  };

export const faces = caps('cap', true, 1500);
export const backs = caps('capback', false, 1600);
