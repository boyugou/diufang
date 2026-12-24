/** Packed yellow earth, trodden smooth, with a dry crust, grit, cracks and bits of straw. */
export const LOESS = {
  shape: /* glsl */ `
#define WANDER 1.
#define WIDTH .066
#define DEPTH .046
#define WORDS_DEPTH .080

vec2 cracks(vec2 p) {       // depth, and how far the edges have lifted
  float where_ = smoothstep(.20, .42, fbm(p, .25, 3, 60) + .12 * noise(p, 1., 61)) * (1. - bare(p)) * (1. - titled(p));
  if (where_ <= 0.) return vec2(0.);
  vec2 q = p * .5; int n = cells(.5);
  q += .30 * vec2(fbm(p, .5, 3, 30), fbm(p, .5, 3, 34)) + .05 * vec2(noise(p, 4., 37), noise(p, 4., 38)) + .012 * vec2(noise(p, 13., 39), noise(p, 13., 40));
  ivec2 i = ivec2(floor(q)); vec2 f = q - vec2(i);
  ivec2 mg = ivec2(0); vec2 mr = vec2(0.); float md = 8.;
  for (int b = -1; b <= 1; b++) for (int a = -1; a <= 1; a++) {
    vec2 r = vec2(a, b) + rnd(i + ivec2(a, b), n, 31) - f; float d = dot(r, r);
    if (d < md) { md = d; mr = r; mg = ivec2(a, b); }
  }
  md = 8.;
  for (int b = -2; b <= 2; b++) for (int a = -2; a <= 2; a++) {
    ivec2 g = mg + ivec2(a, b); vec2 r = vec2(g) + rnd(i + g, n, 31) - f;
    if (dot(mr - r, mr - r) > 1e-5) md = min(md, dot(.5 * (mr + r), normalize(r - mr)));
  }
  float w = .0075 * where_ * (.45 + .9 * smoothstep(-.3, .5, noise(p, 1.5, 63) + .4 * noise(p, 6., 64)));
  return vec2(1. - smoothstep(w * .4, w + .003, md), (1. - smoothstep(0., .05, md)) * where_);
}

// Dry stalks. Returns height and id.
vec2 straw(vec2 p, float f, float fill, int s) {
  vec2 q = p * f; ivec2 i = ivec2(floor(q)); vec2 fr = q - vec2(i); int n = cells(f);
  vec2 best = vec2(0.);
  for (int b = -1; b <= 1; b++) for (int a = -1; a <= 1; a++) {
    ivec2 c = i + ivec2(a, b);
    vec2 k = rnd(c, n, s + 1);
    if (k.x > fill) continue;
    vec2 o = (fr - vec2(a, b) - rnd(c, n, s)) / f;
    vec2 t = rnd(c, n, s + 2) * 2. - 1.; t /= length(t) + 1e-4;
    float u = dot(o, t), v = dot(o, vec2(-t.y, t.x)), len = mix(.06, .34, k.y * k.y);
    v += (k.x / fill - .5) * 1.4 * (u * u - len * len);
    float r = mix(.007, .014, fract(k.y * 7.3)) * (1. - .35 * smoothstep(.0, len, u));
    float d = length(vec2(max(abs(u) - len, 0.), v)) / r;
    if (d < 1.) { float h = r * (sqrt(1. - d * d) + .7); if (h > best.x) best = vec2(h, fract(k.y * 17. + k.x)); }
  }
  return best;
}

// 1 where feet have packed the ground hard, 0 where it is loose.
float trodden(vec2 p) {
  return max(smoothstep(-.16, .20, fbm(p, .25, 3, 10) + .10 * noise(p, 1.5, 13)), bare(p) * .8);
}
// Thin dry crust that has come away in places. 1 where it is still there.
float crust(vec2 p) {
  return smoothstep(-.03, .03, fbm(p, .75, 5, 54) + .24 + .06 * noise(p, 14., 58));
}

const vec4 GRIT[3] = vec4[3](vec4(36., .22, .52, 130.), vec4(19., .14, .42, 134.), vec4(10., .10, .36, 120.));

void ground(vec2 p, inout Spot o) {
  float clean = bare(p), tread = trodden(p), loose = 1. - tread;
  o.h += .026 * fbm(p, .5, 3, 20) * (1. - .55 * clean);
  o.h += .012 * fbm(p, 2.5, 3, 24) * (.45 + loose);
  o.h += .0065 * crust(p) * (.4 + .6 * tread);
  o.h += .0050 * fbm(p, 11., 3, 28) * (.55 + loose);
  vec2 c = cracks(p);
  o.seam = c.x;
  o.h += .006 * c.y - .034 * c.x;
  if (uFine < .5) return;
  float litter = mix(1., .22, clean);
  float drift = smoothstep(-.20, .34, fbm(p, .75, 3, 50));        // crumbs gather in drifts
  // grit all over, then crumbs, then the odd stone
  vec3 fill = vec3(.92, .22 + .5 * loose, (.07 + .43 * loose) * mix(.12, 1., drift) * mix(1., .6, clean));
  vec2 d = vec2(0.); float bed = 0.;
  for (int i = 0; i < SORTS(3); i++) {
    d = lumps(p, GRIT[i].x, fill[i], GRIT[i].y, GRIT[i].z, int(GRIT[i].w));
    if (i < 2) bed = max(bed, d.x * (i < 1 ? .35 + .7 * loose : 1.) * uGrit);
  }
  vec2 b = chips(p, 5., .30 * litter * drift, .10, .30, 110);
  vec2 a = chips(p, 1.75, .20 * litter * drift, .06, .17, 100);
  vec2 top = a.x > b.x ? a : b;
  o.h += .0022 * fbm(p, 60., 2, 46);
  o.h += max(max(top.x, d.x * (.4 + .6 * uGrit)), bed);
  if (top.x > .001) o.bit = 1. + .98 * top.y;
  else if (d.x > .002) o.bit = 2. + .98 * d.y;
  vec2 s = straw(p, .75, .26 * mix(1., .2, clean), 140);
  if (s.x > 0.) { o.h += s.x + .004; o.bit = 3. + .98 * s.y; }
}

const vec4 CRUMBS[3] = vec4[3](vec4(15., .34, .14, .42), vec4(33., .8, .2, .5), vec4(17., .85, .16, .46));

// q is 0 on the line the stick followed and 1 at the edge of the cut.
void dig(vec2 p, float q, vec2 way, float depth, float press, float bank, float heap, inout Spot o) {
  if (q > 3. && heap < .012) return;
  float ragged = noise(p, 17., 150), lump = noise(p, 7., 151), chip = noise(p, 38., 153);
  // the crust breaks off along the edge in flakes, which are no larger beside a wide stroke
  float flake = min(DEPTH / depth, 1.);
  if (uFine < .5) {
    q += .16 * lump * flake * smoothstep(.40, 1., q);
    o.h = mix(o.h, -depth * press, 1. - smoothstep(.08, 1.18, q));
    o.h += max(.72 * bank * (1. + .8 * lump) * exp(-sq((q - 1.5) / .5)), heap) * smoothstep(1., 1.3, q) * press * min(depth, .06) * .8;
    return;
  }
  q += (.20 * ragged + .16 * lump + .10 * chip) * flake * smoothstep(.40, 1., q);
  float inside = 1. - smoothstep(.94, 1.08, q);
  // Earth is thrown out: more on the side the stick leans away from, and a heap where it stops.
  float thrown = max(.72 * bank * (1. + .8 * lump) * exp(-sq((q - 1.4) / .5)), heap) * step(1., q) * press;
  float fallen = 0., beside = 0.;                           // crumbs, on the floor of the cut and beside it
  for (int i = inside > 0. ? 0 : 2; i < (thrown < .02 ? 2 : 3); i++) {
    float h = lumps(p, CRUMBS[i].x, CRUMBS[i].y, CRUMBS[i].z, CRUMBS[i].w, i < 2 ? 155 + 2 * i : 163).x;
    if (i < 2) fallen = max(fallen, h * (i < 1 ? 1. : .7)); else beside = h;
  }
  if (inside > 0.) {
    // splinters on the stick's end leave grooves along the floor
    float groove = gn(vec2(way.x * 88., way.y * 1.7), 0, 152);
    float bed = -depth * press * (1. - pow(min(q, 1.), 2.1)) + .0036 * groove + .004 * ragged + .003 * chip;
    o.h = mix(o.h, bed + fallen, inside);
  }
  o.seam *= 1. - inside;
  if (inside > .5) o.bit = 0.;
  o.cut = mix(o.cut, 1.6 - .6 * flake - .40 * flake * sq(min(q, 1.)), inside);      // deep down it is damper
  if (thrown < .02) return;
  float pile = thrown * min(depth, .06) * (.78 + .6 * lump + .4 * ragged);
  vec2 big = chips(p, 7., .85, .12, .36, 160);
  pile += smoothstep(.06, .42, thrown + .16 * ragged) * max(big.x, beside);
  if (big.x > .004) o.bit = 0.;
  o.h += pile * smoothstep(1.0, 1.10, q);
  o.cut = max(o.cut, .62 * smoothstep(.05, .5, thrown));
}
`,
  look: /* glsl */ `
#define PENUMBRA .10
vec4 look(vec2 p, Spot o, vec2 slope) {
  float n = fbm(p, .25, 4, 200), m = fbm(p, 1.25, 4, 210), s = fbm(p, 9., 4, 220);
  float tread = trodden(p), skin = crust(p);
  vec3 c = mix(vec3(.365, .275, .158), vec3(.500, .392, .240), smoothstep(-.45, .45, n + .7 * m));
  c = mix(c * vec3(.94, .91, .87), mix(c, vec3(.600, .488, .320), .45), skin);        // pale dust on the crust, darker earth under it
  c = mix(c, vec3(.640, .528, .360), .45 * tread * smoothstep(-.1, .5, m + .4 * s));
  float damp = smoothstep(.20, .42, fbm(p, .25, 3, 230) + .10 * m) * (1. - .8 * bare(p));
  c = mix(c, c * vec3(.66, .61, .56), .8 * damp);
  c *= 1. + .30 * s;
  vec2 grain = rnd(ivec2(floor(p * 170.)), cells(170.), 240), fine = rnd(ivec2(floor(p * 90.)), cells(90.), 241);
  c *= 1. + .20 * (grain.x - .5) + .10 * (fine.x - .5);
  c = mix(c, vec3(.74, .68, .58), .55 * step(.988, grain.y));
  c = mix(c, vec3(.12, .095, .075), .60 * step(fine.y, .010));
  float rough = mix(.97, .86, tread * .7 + damp * .5);
  float id = fract(o.bit);
  if (o.bit >= 3.) { c = mix(vec3(.42, .335, .185), vec3(.66, .56, .35), id); rough = .62; }
  else if (o.bit >= 1.) {
    // mostly crumbs of the same earth; a few lime nodules, brick, dark grit
    vec3 t = c * mix(.80, 1.30, fract(id * 7.));
    t = mix(t, vec3(.62, .58, .50) * (1. + .3 * s), step(.84, id));
    t = mix(t, vec3(.30, .165, .115), step(.94, id));
    t = mix(t, vec3(.20, .185, .17), step(.97, id));
    c = o.bit < 2. ? t : mix(c, t, .65);
  }
  c = mix(c, vec3(.236, .160, .084) * (1.9 - .9 * max(o.cut, 1.)) * (1. + .30 * s + .20 * (grain.x - .5)), .90 * min(o.cut, 1.));
  c = mix(c, vec3(.15, .105, .06), .8 * o.seam);
  return vec4(c, rough);
}
`,
};
