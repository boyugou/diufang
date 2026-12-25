/** Fine river sand, damp below and dry on top, rippled by the water that has gone, and smoothed by hand where the board is. */
export const SHORE = {
  shape: /* glsl */ `
#define WANDER .8
#define WIDTH .104
#define DEPTH .050
#define WORDS_DEPTH .105

// How far outside the smoothed patch this is. The hand has gone over it in strokes, so its edge is a row of arcs.
float beyond(vec2 p) {
  if (uPeriod > 0.) return 9.;
  vec2 e = abs(p) - vec2(3.75, 4.05);
  float d = length(max(e, 0.)) + min(max(e.x, e.y), 0.) + .55 * noise(p, .5, 70);
  return d + .16 * abs(sin(1.3 * p.x - .9 * p.y + 2. * noise(p, .25, 71)));
}

// Further out the ground is a tile that repeats. All of this repeats as that does, near the board as well, so that the two
// are one and the same where they pass into each other: no crest ends there, and no pebble is only half there.
int wrap(float f) { return int(12. * f + .5); }
float even(vec2 p, float f, int s) { return gn(p * f, wrap(f), s); }
float vary(vec2 p, float f, int octaves, int s) {
  float a = .55, v = 0.; vec2 q = p * f;
  for (int i = 0; i < octaves; i++) { v += a * gn(q, wrap(f), s + i); q = mat2(2., 1., -1., 2.) * q; a *= .45; }
  return v;
}

const vec2 WAVE = vec2(2., 16.) / 12.;      // crests to one unit; whole numbers of them in the tile

// Each spot has crests of nearly its own direction, and they run on into those beside them. Now and then one forks:
// the more the spots differ, the oftener, and too often looks like tiles that do not meet.
// x is the height, 0 to 1, and y tells one side of a crest from the other.
vec2 ripples(vec2 p) {
  vec2 w = p + vec2(.46, .92) * vec2(even(p, .25, 30), even(p, .25, 31)) + .10 * vec2(0., even(p, 1., 32));
  vec2 q = w * .5, sum = vec2(0.); ivec2 i = ivec2(floor(q)); int n = wrap(.5);
  for (int b = -1; b <= 1; b++) for (int a = -1; a <= 1; a++) {
    ivec2 c = i + ivec2(a, b);
    vec2 r = rnd(c, n, 33), t = rnd(c, n, 34) - .5, at = vec2(c) + r, o = q - at;
    vec2 own = WAVE * (1. + .11 * t.x) + vec2(.24 * t.y, 0.);
    float turn = 12.5663706 * (dot(WAVE, at) + dot(own, o)) + 1.1 * t.x;
    // nothing is left of it where the cells after the next begin, or the crests would break off there
    sum += sq(max(1. - dot(o, o), 0.)) * vec2(cos(turn), sin(turn));
  }
  float whole = smoothstep(.0, .22, length(sum));
  vec2 c = sum / (length(sum) + 1e-4);
  c.x = cos(atan(c.y, c.x) - .45 * c.y);    // steeper on the side the water ran to
  return vec2(pow(.5 + .5 * c.x, 1.7) * whole, c.y * whole);
}
// how much of their height they have kept
float rippled(vec2 p) {
  float k = smoothstep(-.34, .22, vary(p, .25, 3, 60) + .10 * even(p, 1., 61));
  return mix(.16, 1., k) * smoothstep(.15, .75, beyond(p)) * (1. - .86 * titled(p));
}

// Where a puddle has dried up it left a skin of silt. 1 in the middle, 0 where there is none.
float puddle(vec2 p) {
  const vec4 AT[3] = vec4[3](vec4(-7.5, -2.3, 1.30, 1.9), vec4(7.7, 3.4, .90, 1.5), vec4(11.1, 8.7, 1.5, 1.7));
  float in_ = 0.;
  for (int i = 0; i < 2 * int(uPeriod == 0.); i++) in_ = max(in_, 1. - length((p - AT[i].xy) / AT[i].zw));
  if (uPeriod > 0.) in_ = 1. - length((mod(p - AT[2].xy + 6., 12.) - 6.) / AT[2].zw);
  return clamp(in_, 0., 1.);
}
// It has shrunk into scales whose edges curl up.
struct Scale { float skin, edge, id; };     // how much of it there is, how far the nearest edge is, which scale
Scale silt(vec2 p, float low) {
  float in_ = puddle(p);
  Scale o = Scale(0., 1., 0.);
  if (in_ <= 0.) return o;
  o.skin = smoothstep(.0, .10, in_ * .8 - .22 - .34 * low + .16 * noise(p, 2., 80));
  if (o.skin <= 0.) return o;
  vec2 q = p * 1.75 + .16 * vec2(noise(p, 3., 81), noise(p, 3., 82)); int n = cells(1.75);
  ivec2 i = ivec2(floor(q)), mg = ivec2(0); vec2 f = q - vec2(i), mr = vec2(0.); float md = 8.;
  for (int b = -1; b <= 1; b++) for (int a = -1; a <= 1; a++) {
    vec2 r = vec2(a, b) + rnd(i + ivec2(a, b), n, 83) - f; float d = dot(r, r);
    if (d < md) { md = d; mr = r; mg = ivec2(a, b); }
  }
  md = 8.;
  for (int b = -2; b <= 2; b++) for (int a = -2; a <= 2; a++) {
    ivec2 g = mg + ivec2(a, b); vec2 r = vec2(g) + rnd(i + g, n, 83) - f;
    if (dot(mr - r, mr - r) > 1e-5) md = min(md, dot(.5 * (mr + r), normalize(r - mr)));
  }
  o.edge = md / 1.75 - .010 - .012 * noise(p, 9., 84);
  o.id = rnd(i + mg, n, 85).x;
  if (o.id < .10) o.skin = 0.;              // this one has come off
  return o;
}

// sand, grit, gravel, and a pebble here and there with its better half in the ground
const vec4 GRIT[4] = vec4[4](vec4(74., .60, .12, .44), vec4(16., .035, .10, .34), vec4(5., .030, .10, .30), vec4(1.5, .075, .10, .26));
const int SEEDS[4] = int[4](130, 134, 120, 124);

// like lumps() in the ground that all places share
vec2 stones(vec2 p, vec4 kind, float fill, int s) {
  vec2 q = p * kind.x; ivec2 i = ivec2(floor(q)); vec2 fr = q - vec2(i), best = vec2(0.); int n = wrap(kind.x);
  float wob = gn(q * 3., n * 3, s + 40);
  for (int b = -1; b <= 1; b++) for (int a = -1; a <= 1; a++) {
    ivec2 c = i + ivec2(a, b);
    vec2 k = rnd(c, n, s + 1);
    if (k.x > fill) continue;
    float r = mix(kind.z, kind.w, k.y * k.y), l = length((fr - vec2(a, b) - rnd(c, n, s)) * vec2(1., 1.25)) / r + .22 * wob;
    float h = r * (sqrt(max(1. - l * l, 0.)) - .22);
    if (h > best.x) best = vec2(h, fract(k.x * 91.7 + k.y * 37.1));
  }
  return vec2(best.x / kind.x, best.y);
}

void ground(vec2 p, inout Spot o) {
  float d = beyond(p), hand = 1. - smoothstep(-.10, .45, d), r = rippled(p);
  vec2 wave = ripples(p);
  Scale s = silt(p, wave.x);
  float lie = 1. - .8 * s.skin;
  o.h += .030 * vary(p, .25, 3, 20) * (1. - .6 * hand);
  o.h += .066 * r * (wave.x + .08 * wave.y - .40) * lie;
  o.h += .0075 * vary(p, 2.5, 3, 24) * (1. - .6 * hand) * lie;
  if (s.skin > 0.) {
    float curl = sq(1. - smoothstep(.0, .19, s.edge)) * (.35 + .65 * fract(s.id * 7.3)), on = s.skin * smoothstep(.0, .008, s.edge);
    o.h += on * (.016 + .075 * curl) - .012 * s.skin * (1. - on);
    o.seam = s.skin * (1. - smoothstep(-.004, .008, s.edge));
  }
  // what the hand has pushed along lies where it stopped
  float edge = uPeriod > 0. ? 0. : exp(-sq((d - .30) / .17)) * smoothstep(-.35, .35, noise(p, .75, 72));
  o.h += .030 * edge * (1. + .5 * noise(p, 5., 73));
  if (uFine < .5) return;
  if (hand > 0.) {
    // it leaves the faintest streaks, round the spot where whoever did it was kneeling
    vec2 at = p - vec2(1.5, 9.);
    o.h += .0030 * hand * gn(vec2(length(at) * 5.5, atan(at.x, -at.y) * 3.), 0, 74);
  }
  o.h += (.0032 * vary(p, 14., 3, 28) + .0014 * vary(p, 60., 2, 46)) * (1. - .7 * s.skin);
  for (int i = 0; i < SORTS(4); i++) {
    vec2 g = stones(p, GRIT[i], GRIT[i].y * (i < 1 ? 1. - .8 * s.skin : 1. - (i < 3 ? .85 : 1.) * max(hand, titled(p))), SEEDS[i]);
    o.h += g.x * (i < 1 ? .55 : .8);
    if (i > 0 && g.x > .002) o.bit = float(i) + .98 * g.y;
  }
}

// A finger is round and pushes the sand aside instead of breaking it.
void dig(vec2 p, float q, vec2 way, float depth, float press, float bank, float heap, inout Spot o) {
  if (q > 3.6 && heap < .012) return;
  float lump = noise(p, 4., 151), fine = noise(p, 19., 150);
  q += (.08 * lump + .035 * fine * uFine) * min(DEPTH / depth, 1.) * smoothstep(.3, .9, q);
  float in_ = max(1. - sq(q / 1.12), 0.), inside = smoothstep(.0, .16, in_);
  float rim = (.60 + .40 * bank) * (1. + .4 * lump) * exp(-sq((q - 1.50) / .42));
  float pushed = max(rim, 1.5 * heap) * smoothstep(.9, 1.35, q) * press;
  if (inside > 0.) {
    float bed = -depth * press * pow(in_, 1.25);
    if (uFine > .5) bed += .0012 * gn(vec2(way.x * 46., way.y * 1.1), 0, 152) * in_ + .0012 * fine;
    o.h = mix(o.h, bed, inside);
    o.bit *= step(inside, .5);
  }
  o.h += .42 * min(depth, .070) * pushed;
  o.cut = max(o.cut * (1. - .5 * pushed), inside * (.75 + .85 * in_));
}
`,
  look: /* glsl */ `
#define PENUMBRA .34
vec4 look(vec2 p, Spot o, vec2 slope) {
  float n = vary(p, .25, 4, 200), m = vary(p, 1.25, 4, 210), s = vary(p, 9., 3, 220);
  float d = beyond(p), hand = 1. - smoothstep(-.10, .45, d), r = rippled(p);
  vec2 wave = ripples(p);
  Scale k = silt(p, wave.x);
  // the crests have dried and are pale, the hollows between them are damp
  float dry = smoothstep(-.60, .70, .9 * n + .45 * m + .25 * s + 1.3 * r * (wave.x - .40) - .10 * hand);
  vec3 c = mix(vec3(.285, .258, .212), vec3(.545, .508, .435), dry);
  c = mix(c, mix(vec3(.350, .322, .270), vec3(.462, .428, .364), smoothstep(-.5, .5, .8 * m + n)), .70 * hand);
  c *= 1. + .12 * s;
  vec2 grain = rnd(ivec2(floor(p * 170.)), wrap(170.), 240), fine = rnd(ivec2(floor(p * 95.)), wrap(95.), 241);
  float sharp = 1. - .75 * k.skin;
  c *= 1. + (.30 * (grain.x - .5) + .10 * (fine.x - .5)) * sharp;
  c = mix(c, vec3(.80, .77, .70), .55 * step(.975, grain.y) * sharp);
  c = mix(c, vec3(.10, .095, .09), .60 * step(grain.y, .030) * sharp);
  if (k.skin > 0.) {
    vec3 clay = mix(vec3(.400, .345, .275), vec3(.560, .500, .415), smoothstep(-.4, .5, m + .5 * s + 1.2 * (k.id - .5)));
    clay *= 1. + .22 * smoothstep(.10, .0, k.edge);
    c = mix(c, clay, k.skin * smoothstep(.0, .008, k.edge));
  }
  float rough = mix(.80, .96, dry), id = fract(o.bit);
  if (o.bit >= 1.) {
    vec3 t = mix(vec3(.30, .285, .26), vec3(.50, .46, .40), fract(id * 7.));
    t = mix(t, vec3(.66, .63, .57), step(.80, id));
    t = mix(t, vec3(.33, .22, .165), step(.93, id));
    if (o.bit >= 3.) t = mix(vec3(.215, .225, .210), vec3(.360, .325, .275), fract(id * 7.)) + vec3(.09, .01, -.02) * step(.72, id);
    c = t * (1. + .25 * s); rough = .6;
  }
  c = mix(c, vec3(.170, .148, .116), .75 * o.seam);
  c = mix(c, vec3(.215, .186, .145) * (1. + .10 * s + .22 * (grain.x - .5)), min(.52 * o.cut, .85));
  return vec4(c, rough);
}
`,
};
