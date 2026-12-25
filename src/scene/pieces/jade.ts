import * as THREE from 'three';
import type { Quality } from '../types';
import { axis, drift, pick, spin, tint } from './dress';
import { Form, type Corner } from './form';
import { between, random, type Rng } from './random';
import { soft, type Solid } from './solid';
import type { Kind } from './surface';

const TAU = Math.PI * 2;

/** Skin over rings that lead once round a wall with a hole in the middle, the last of them next to the first. */
function hoop<T>(form: Form, rays: readonly T[], rings: readonly ((ray: T) => Corner)[]) {
  const all = rings.map((ring) => rays.map((ray) => form.corner(ring(ray))));
  all.forEach((ring, i) => {
    const next = all[(i + 1) % all.length];
    ring.forEach((a, k) => {
      const l = (k + 1) % ring.length;
      form.quad(a, next[k], next[l], ring[l]);
    });
  });
}
/** `n` steps round a quarter of a circle, starting at `from` quarters. */
const quarter = (from: number, n: number) =>
  Array.from({ length: n }, (_, i) => ((from + i / (n - 1)) * Math.PI) / 2).map((a) => [Math.cos(a), Math.sin(a)] as const);

/** 璧: a disc with a round hole, ground flat by hand and never quite even. Those without carving get thinner towards rim and hole. */
function disc(r: Rng, q: Quality, noise: Solid['at'], carved: boolean) {
  const [around, steps, under, flat] = { low: [24, 2, 2, 1], mid: [40, 3, 2, 1], high: [66, 4, 3, 3] }[q];
  const form = new Form();
  const [wide, hole] = [between(r, 0.338, 0.35), between(r, 0.108, 0.12)];
  const [thick, lens] = [between(r, 0.109, 0.119), carved ? 0.04 : between(r, 0.08, 0.15)]; // thinner ones would go under when they are buried askew
  const [rim, lip] = [between(r, 0.016, 0.027), between(r, 0.013, 0.02)];
  const [o, slope, wedge] = [r() * 9, r() * TAU, between(r, 0.03, 0.09)];
  const rays = Array.from({ length: around }, (_, i) => {
    const [c, s] = [Math.cos((i / around) * TAU), Math.sin((i / around) * TAU)];
    return {
      c,
      s,
      out: wide * (1 + 0.03 * noise(o + c * 0.12, s * 0.12, 0.5)),
      inner: hole * (1 + 0.04 * noise(o + c * 0.1, s * 0.1, 0.9)),
      high: 1 + wedge * Math.cos((i / around) * TAU - slope),
    };
  });
  type Ray = (typeof rays)[number];
  const ring = (f: (e: Ray) => [number, number]) => (e: Ray): Corner => {
    const [d, y] = f(e);
    const across = (d - e.inner) / (e.out - e.inner);
    const high = e.high * (1 - lens * Math.abs(2 * across - 1) ** 3) + 0.05 * noise(o + e.c * d, e.s * d, 0.2);
    return { at: [e.c * d, y * high, e.s * d], traits: [across, y / thick, 0, 0] };
  };
  const face = (k: number, e: Ray) => e.inner + lip + (e.out - rim - e.inner - lip) * k;
  hoop(form, rays, [
    ...quarter(-1, under).map(([c, s]) => ring((e) => [e.out - rim + rim * c, rim + rim * s])),
    ...quarter(0, steps).map(([c, s]) => ring((e) => [e.out - rim + rim * c, thick - rim + rim * s])),
    ...Array.from({ length: flat }, (_, i) => ring((e) => [face(1 - (i + 1) / (flat + 1), e), thick])),
    ...quarter(1, steps).map(([c, s]) => ring((e) => [e.inner + lip + lip * c, thick - lip + lip * s])),
    // Drilled from both sides, it is narrowest where the two met.
    ...(q === 'low'
      ? [ring((e) => [e.inner, 0])]
      : [ring((e) => [e.inner - 0.007, thick * 0.46]), ...quarter(2, under).map(([c, s]) => ring((e) => [e.inner + lip + lip * c, lip + lip * s])), ring((e) => [face(0.5, e), 0])]),
  ]);
  const g = form.build();
  Object.assign(g.userData, { hole, carved });
  return g;
}

/**
 * 琮: a square block round a tube that stands out above and below, with a groove down the middle of each side. It lies turned by
 * an eighth, since pieces are never laid along a line.
 */
function block(r: Rng, q: Quality, noise: Solid['at']) {
  const [bow, steps, under] = { low: [2, 2, 2], mid: [2, 3, 2], high: [6, 4, 3] }[q];
  const form = new Form();
  const [half, round] = [between(r, 0.262, 0.272), between(r, 0.045, 0.064)];
  const [tube, hole] = [half * between(r, 0.8, 0.83), between(r, 0.104, 0.116)]; // the tube has to stay clear of the grooves
  const [foot, high, top] = [between(r, 0.018, 0.026), between(r, 0.162, 0.178), between(r, 0.038, 0.047)];
  const [edge, lip] = [between(r, 0.012, 0.018), between(r, 0.01, 0.016)];
  const o = r() * 9;
  const turn = Math.PI / 4 + between(r, -0.12, 0.12);
  const [ct, st] = [Math.cos(turn), Math.sin(turn)];
  const straight = half - round;
  const deep = half - between(r, 0.01, 0.013);
  // One side and the corner after it. At low quality the groove is left out, and so are foot and waist.
  const plain = q === 'low';
  const side: [number, number][] = plain ? [[half, -straight], [half, 0], [half, straight]] : [[half, -straight], [half, -0.076], [deep, -0.062], [deep, 0.062], [half, 0.076], [half, straight]];
  for (let i = 1; i <= bow; i++) side.push(...[(i / (bow + 1)) * (Math.PI / 2)].map((a): [number, number] => [straight + round * Math.cos(a), straight + round * Math.sin(a)]));
  const middle = plain ? 1 : 2.5;
  const rays = [0, 1, 2, 3].flatMap((k) =>
    side.map(([x, z], i) => {
      const [c, s] = [Math.cos((k * Math.PI) / 2), Math.sin((k * Math.PI) / 2)];
      // The circles have their points evenly spread, and not where a line to those of the square would cross them.
      const a = ((k + (i - middle) / side.length) * Math.PI) / 2;
      const uneven = 1 + 0.02 * noise(o + Math.cos(a) * 0.14, Math.sin(a) * 0.14, 0.5);
      return { x: (x * c - z * s) * uneven, z: (x * s + z * c) * uneven, c: Math.cos(a), s: Math.sin(a), wob: 1 + 0.03 * noise(o + Math.cos(a) * 0.1, Math.sin(a) * 0.1, 0.9) };
    }),
  );
  type Ray = (typeof rays)[number];
  const corner = (x: number, y: number, z: number): Corner => {
    const h = y + (y > foot ? 0.005 * noise(o + x, z, 0.2) : 0);
    return { at: [x * ct - z * st, h, x * st + z * ct], traits: [x, z, ct, st] };
  };
  const square = (inset: number, y: number) => (e: Ray) => corner(e.x * (1 - inset / half), y, e.z * (1 - inset / half));
  const circle = (d: number, y: number) => (e: Ray) => corner(e.c * d * e.wob, y, e.s * d * e.wob);
  const [shoulder, whole] = [foot + high, foot + high + top];
  hoop(form, rays, [
    ...quarter(-1, under).map(([c, s]) => square(edge - edge * c, foot + edge + edge * s)),
    ...quarter(0, steps).map(([c, s]) => square(edge - edge * c, shoulder - edge + edge * s)),
    circle(tube + 0.01, shoulder),
    ...(plain ? [] : [circle(tube, shoulder + 0.01)]),
    ...quarter(0, steps).map(([c, s]) => circle(tube - lip + lip * c, whole - lip + lip * s)),
    ...quarter(1, steps).map(([c, s]) => circle(hole + lip + lip * c, whole - lip + lip * s)),
    ...(plain ? [] : [circle(hole - 0.008, whole * 0.48)]),
    circle(hole, 0),
    circle(tube, 0),
    ...(plain ? [] : [circle(tube, foot)]),
  ]);
  const g = form.build();
  Object.assign(g.userData, { half, tube, hole, shoulder, turn });
  return g;
}

/** What both have in common: the stone itself, and the light in it. */
const JADE = /* glsl */ `
uniform mat3 uFrame;
uniform vec3 uBody, uPale, uDeep, uLet;   // of the stone, of its lighter and darker clouds, and of light that has come through it
uniform vec4 uVein;                       // a plane that a vein or a crack runs along
vec3 let_;                                // what the stone here makes of that light
// What one sees of the inside lies some way behind the surface, and shifts as one looks at it from elsewhere.
vec3 behind(vec3 p, vec3 n, float deep){ return uFrame*(p - deep*(.62*(normalize(vViewPosition)*normalMatrix) + .5*n)) + uShift; }
// Broad clouds, and in them wisps that are drawn out and bent by the clouds: value of both, and the slope of a surface polished by hand.
vec2 clouds(vec3 p, vec3 n, out vec3 even){
  vec4 a = swell(behind(p, n, .06), vec3(.8, 1.5, 1.), 0.);
  vec4 b = grain(behind(p, n, .02) + .16*last, vec3(1.5, 5.4, 2.2), .3);
  even = a.xyz*uFrame;
  return vec2(a.w, b.w);
}
// A line where something crosses zero, never thinner than a pixel but fainter from afar.
float line(float off, float w){ float wide = max(w, fwidth(off)); return (1. - smoothstep(.3*wide, 1.3*wide, abs(off)))*(w/wide); }
// By the lamp green jade would turn to bronze, in blue shade to teal. An eye that is used to the light still knows it for green:
// the more colour a light has, the less of that counts.
float bright(vec3 c){ return dot(c, vec3(.2126, .7152, .0722)); }
vec3 steady(vec3 light, float by){
  float tint = 1. - min(light.r, min(light.g, light.b))/max(max(light.r, max(light.g, light.b)), 1e-4);
  return mix(light, vec3(bright(light)), min(1., by*tint)*(1. - uDust));
}
// How far it is from here to where light from e came into the stone.
float way(vec3 e);
// Light goes in, spreads, and comes out again a little way off: it reaches round every edge, and where the stone is thin right
// through it. Then it is paler than the face, never greener.
vec3 within(vec3 l, vec3 light, vec3 plain, vec3 fine, vec3 body){
  float wrap = max(0., (dot(normalize(plain + .6*fine), l) + .35)/1.35);
  float out_ = smoothstep(.62, .0, dot(plain, l))*(1. - smoothstep(.8, .98, abs(vFacing.y)));
  return steady(light, SUNNY)*(RECIPROCAL_PI*(1. - uDust))*(body*(.45*wrap) + let_*out_*exp(-SWALLOW*way(l*normalMatrix)));
}`;

// The large bias in the shadows leaves out the stone's own and keeps those of other things.
const LIGHT = /* glsl */ `
{
  vec3 body = max(diffuseColor.rgb, vec3(.004));
  reflectedLight.directDiffuse = steady(reflectedLight.directDiffuse/body, SUNNY)*body*mix(.6, 1., uDust);
  reflectedLight.indirectDiffuse = steady(reflectedLight.indirectDiffuse/body, SHADY)*body;
  // The shine of wax comes from a little way in, and has something of the stone's own colour. Edges and grains have it in full,
  // but a level face would mirror the lamp all over and look as pale as the other side.
  float level_ = smoothstep(.90, .99, dot(normal, normalize(normalMatrix[1])));
  reflectedLight.directSpecular = steady(reflectedLight.directSpecular, SUNNY)*mix(vec3(1.), body/bright(body), .6)*mix(1.4, LEVEL, level_);
}
#if NUM_DIR_LIGHTS > 0
{
  DirectionalLight sun = directionalLights[0];
  #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
  DirectionalLightShadow s = directionalLightShadows[0];
  if (receiveShadow) sun.color *= getShadow(directionalShadowMap[0], s.shadowMapSize, s.shadowIntensity, -.04, s.shadowRadius, vDirectionalShadowCoord[0]);
  #endif
  reflectedLight.directDiffuse += within(sun.direction, sun.color*shLeaves, nonPerturbedNormal, normal, diffuseColor.rgb);
}
#endif
#if NUM_POINT_LIGHTS > 0
{
  IncidentLight flame;
  getPointLightInfo(pointLights[0], geometryPosition, flame);
  #if defined(USE_SHADOWMAP) && NUM_POINT_LIGHT_SHADOWS > 0
  PointLightShadow s = pointLightShadows[0];
  if (receiveShadow) flame.color *= getPointShadow(pointShadowMap[0], s.shadowMapSize, s.shadowIntensity, -.03, s.shadowRadius, vPointShadowCoord[0], s.shadowCameraNear, s.shadowCameraFar);
  #endif
  reflectedLight.directDiffuse += within(flame.direction, flame.color, nonPerturbedNormal, normal, diffuseColor.rgb);
}
#endif
`;

const DISC = /* glsl */ `
#define SWALLOW vec3(15., 14.6, 15.8)
#define SUNNY .65
#define SHADY 2.
#define LEVEL .45
${JADE}
uniform vec4 uWork;       // hole, whether it is carved, specks, wear
float way(vec3 e){
  vec3 c = vRest - vec3(0., .5*uBulk.y, 0.);
  float in_ = dot(c.xz, e.xz), flat_ = max(dot(e.xz, e.xz), .001);
  float side = (sqrt(max(0., in_*in_ + flat_*(uBulk.x*uBulk.x - dot(c.xz, c.xz)))) - in_)/flat_;
  return max(0., min(side, (.5*uBulk.y - c.y*sign(e.y))/max(abs(e.y), .02)));
}
float hash(vec2 p){ p = fract(p*vec2(.1031, .1130)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y)*p.x); }
// 谷纹, sprouting grain: rows of round mounds, each with a tail that curls away round it. Slope, and height 0…1.
vec3 grains(vec2 q){
  const vec2 S = vec2(1., 1.7320508);
  vec2 a = mod(q, S) - .5*S, b = mod(q + .5*S, S) - .5*S, d = dot(a, a) < dot(b, b) ? a : b;
  float k = hash(floor((q - d)*4. + .5));
  d += .08*(vec2(k, fract(7.*k)) - .5);
  float r = max(length(d), .001), t = fract(atan(d.y, d.x)/6.2831853 + .14*k);
  vec2 out_ = d/r;
  float x = r/.24, u = max(0., 1. - x*x);
  vec3 mound = vec3(out_*(-4.*u*x/.24), u*u);
  float w = .15 - .115*t, y = (r - .15 - .33*t)/w, v = max(0., 1. - y*y);
  float high = .8*smoothstep(0., .14, t)*(1. - smoothstep(.55, .90, t));
  vec2 dy = out_/w - vec2(-out_.y, out_.x)*((.33 - .115*y)/(w*6.2831853*r));
  vec3 tail = vec3(dy*(-4.*v*y), v*v)*high;
  return mound.z > tail.z ? mound : tail;
}
void skin(inout Skin s, vec3 p, vec3 n){
  vec3 even;
  vec2 c = clouds(p, n, even);
  float tone = .8*c.x + .95*c.y;
  vec4 f = FROM_MID(fleck(uFrame*p + uShift + .012*even, vec3(9.), .7));
  vec3 col = mix(uBody, uPale, smoothstep(.03, .40, tone));
  col = mix(col, uDeep, .85*smoothstep(-.02, .30, -tone));
  // Darker wisps, and a pale vein that comes and goes in a cloud of its own.
  col = mix(col, uDeep, .5*smoothstep(.09, .0, abs(c.y + .5*c.x + .06))*smoothstep(-.1, .15, c.x + .05));
  float off = dot(uVein.xyz, p) - uVein.w + .24*c.x + .12*c.y;
  float milk = .45*smoothstep(.05 + .10*c.y, .0, abs(off))*smoothstep(-.14, .12, c.y);
  milk += .4*line(off - .012 - .10*c.y + .010*f.w, .0012 + .014*max(0., c.y))*smoothstep(-.08, .20, c.y + .5*c.x + .3*f.w);
  col = mix(col, uPale*1.12, milk);
  col *= 1. + .22*f.w;
  col = mix(col, uDeep*.45, uWork.z*.85*smoothstep(.19, .40, f.w)*smoothstep(.02, .22, c.x + .5*c.y));
  float r = length(p.xz), width = uBulk.x - uWork.x;
  float across = vTraits.x*width, flat_ = smoothstep(.75, .95, abs(n.y));
  float thin = max(smoothstep(.040, .0, across), smoothstep(.045, .0, width - across));
  // A narrow edge stands at rim and hole, and between them the ground lies deeper.
  vec2 away = p.xz/max(r, .01), u = clamp(vec2(r - uWork.x - .026, uBulk.x - .032 - r)/.013, 0., 1.);
  float bed = min(u.x*u.x*(3. - 2.*u.x), u.y*u.y*(3. - 2.*u.y))*uWork.y;
  vec2 slope = away*(uWork.y*.0040/.013*(6.*u.y*(1. - u.y) - 6.*u.x*(1. - u.x)));
  vec2 q = p.xz/.060;
  float worn = bed*(1. - smoothstep(.13, .28, length(fwidth(q))))*(.35 + .65*smoothstep(-.24, .06, c.x + .6*c.y));
  vec3 g = worn > 0. ? grains(q) : vec3(0.);
  slope += g.xy*(.0042/.060*worn);
  float low = bed*(1. - g.z*worn);
  col *= 1. - .16*low;
  // Along the edges, where it has been knocked and handled, the polish is gone in places.
  float sharp = 4.*n.y*n.y*(1. - n.y*n.y);
  float rub = smoothstep(.0, .10, .26*sharp + 1.5*c.y + .30*f.w + uWork.w - .50)*smoothstep(.0, .5, sharp);
  col = mix(col, uPale*vec3(1.16, 1.12, 1.02), .7*rub);
  s.colour = mix(col, uLet, .25*thin*(1. - rub));
  let_ = uLet*(.5 + .5*col/uBody);
  s.hollow = clamp(.35*low*flat_ + .6*smoothstep(.02, -.01, across)*(1. - vTraits.y), 0., 1.);
  s.rough = .42 + .14*c.y + .10*low + .3*rub;
  s.slope = even*.020 + flat_*vec3(slope.x, 0., slope.y) + f.xyz*uFrame*(.0016*rub);
}`;

const GREENS = [
  { body: '#566553', pale: '#949f86', deep: '#364639', specks: 0.3 }, // sea green
  { body: '#434f42', pale: '#6f7c64', deep: '#29332c', specks: 1 }, // spinach
  { body: '#5c674e', pale: '#959b7e', deep: '#3c4734', specks: 0 }, // the green of young wheat
];

export function discs(q: Quality): Kind {
  return {
    name: 'disc',
    shapes: 7,
    shape: (i) => disc(random(1500 + i), q, soft(q).at, i % 7 !== 3 && i % 3 !== 1),
    glsl: DISC,
    lit: LIGHT,
    dress(seed, shape) {
      const r = random(seed * 7 + 1500);
      const green = pick(seed, GREENS);
      const v = axis(r);
      return {
        uFrame: { value: spin(r) },
        uShift: { value: drift(r) },
        uBody: { value: tint(r, green.body, 0.08) },
        uPale: { value: tint(r, green.pale, 0.08) },
        uDeep: { value: tint(r, green.deep, 0.08) },
        uLet: { value: tint(r, '#87967f', 0.06) },
        uVein: { value: new THREE.Vector4(v.x, v.y * 0.3, v.z, between(r, -0.2, 0.2)) },
        uWork: { value: new THREE.Vector4(shape.userData.hole, shape.userData.carved ? 1 : 0, green.specks, between(r, 0, 0.12)) },
      };
    },
  };
}

const BLOCK = /* glsl */ `
#define SWALLOW vec3(10., 11., 13.5)
#define SUNNY .4
#define SHADY .4
#define LEVEL 1.
${JADE}
uniform vec4 uCut;        // half a side, tube, hole, shoulder
uniform vec4 uStain;      // where russet has come in, and how far
float way(vec3 e){
  // vTraits holds the place along the sides, and the turn that leads there
  vec3 half_ = vec3(uCut.x, .5*uBulk.y, uCut.x), c = vec3(vTraits.x, vRest.y - half_.y, vTraits.y);
  e.xz = vec2(vTraits.z*e.x + vTraits.w*e.z, vTraits.z*e.z - vTraits.w*e.x);
  vec3 t = (half_ - c*sign(e))/max(abs(e), .02);
  return max(0., min(t.x, min(t.y, t.z)));
}
void skin(inout Skin s, vec3 p, vec3 n){
  vec3 even;
  vec2 c = clouds(p, n, even);
  float tone = .8*c.x + .75*c.y;
  vec4 f = FROM_MID(fleck(uFrame*p + uShift, vec3(9.), .7));
  vec2 mottled = last.xz;
  vec3 col = mix(uBody, uPale, smoothstep(.0, .30, tone));
  col = mix(col, uDeep, .8*smoothstep(.02, .42, -tone));
  // Out of the earth something brown has crept in at a corner, and along a crack that begins there.
  vec3 from = p - uStain.xyz;
  float far = length(from), off = dot(uVein.xyz, from) + .22*c.x + .08*c.y;
  float split = line(off, .0022)*smoothstep(uVein.w, .12, far + .3*c.y);
  float red = far - uStain.w + .22*c.x + .30*c.y + .07*f.w - .08*exp(-30.*abs(off))*smoothstep(.45, .1, far);
  // Darkest where it came in, it thins out to honey, and is nowhere of one tone.
  float soaked = -red - .40*c.y - .14*f.w + .16*mottled.x;
  vec3 russet = mix(vec3(.47, .29, .15), vec3(.17, .080, .040), smoothstep(-.02, .24, soaked + .25*mottled.y));
  col = mix(col, vec3(.58, .45, .28), .7*smoothstep(-.20, .06, -red));
  col = mix(col, russet, .9*smoothstep(-.10, .15, soaked));
  col = mix(col, vec3(.13, .064, .036), .6*split);
  col *= 1. + .08*f.w;
  // Fine lines are cut round the corners, two and two.
  vec2 m = abs(vTraits.xy);
  float wall = smoothstep(.5, .1, abs(n.y))*smoothstep(uCut.z + .03, uCut.z + .06, length(p.xz))*smoothstep(.070, .082, min(m.x, m.y));
  float y = (p.y - .5*uCut.w - .012)/uCut.w, two = abs(abs(y) - .24) - .055, wide = max(.030, fwidth(y)), x = clamp(two/wide, -1., 1.);
  float cut = wall*(1. - abs(x))*(.030/wide);
  s.slope = even*.022;
  s.slope.y += wall*step(abs(x), .999)*sign(x)*sign(y)*sign(abs(y) - .24)*(.030/wide)*.5;
  float foot = smoothstep(.040, .0, abs(length(p.xz) - uCut.y - .004))*smoothstep(.03, .0, abs(p.y - uCut.w - .006));
  col *= mix(vec3(1.), vec3(.74, .66, .56), cut);
  s.colour = col;
  let_ = uLet*(.35 + .65*col/uBody);
  s.hollow = clamp(.7*smoothstep(.02, .0, length(p.xz) - uCut.z)*(1. - p.y/uBulk.y) + .7*foot + .5*cut + .4*split, 0., 1.);
  s.rough = .40 + .12*c.y + .2*cut;
}`;

export function blocks(q: Quality): Kind {
  return {
    name: 'block',
    shapes: 7,
    shape: (i) => block(random(1600 + i), q, soft(q).at),
    glsl: BLOCK,
    lit: LIGHT,
    dress(seed, shape) {
      const r = random(seed * 7 + 1600);
      const { half, tube, hole, shoulder, turn } = shape.userData;
      // the corner, and a plane through it that leads inwards
      const a = turn + ((Math.floor(r() * 4) + 0.5) * Math.PI) / 2;
      const b = a + Math.PI / 2 + between(r, -0.6, 0.6);
      return {
        uFrame: { value: spin(r) },
        uShift: { value: drift(r) },
        uBody: { value: tint(r, '#d3d3c3', 0.04) },
        uPale: { value: tint(r, '#e8e8de', 0.03) },
        uDeep: { value: tint(r, '#abab94', 0.05) },
        uLet: { value: tint(r, '#d0bf9d', 0.04) },
        uVein: { value: new THREE.Vector4(Math.cos(b), between(r, -0.4, 0.4), Math.sin(b), between(r, 0.2, 0.7)) },
        uCut: { value: new THREE.Vector4(half, tube, hole, shoulder) },
        uStain: { value: new THREE.Vector4(Math.cos(a) * half * 1.3, shoulder * between(r, 0.5, 1), Math.sin(a) * half * 1.3, between(r, -0.08, 0.12)) },
      };
    },
  };
}
