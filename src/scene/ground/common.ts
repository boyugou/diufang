/** Noise, and what every kind of ground is told about the marks made in it. */
export const COMMON = /* glsl */ `
precision highp float;
precision highp int;
precision highp sampler2D;
uniform vec4 uRect;         // corner of this target in the world, and the size of a texel
uniform float uFine;        // 0 for the coarse height the mesh is bent by
uniform float uReach;       // how far light is followed across the ground
uniform float uGrit;        // how much of the finest grit stands up; under a low lamp all of it would be too much
uniform float uPeriod;      // side of the repeating tile, or 0 for ground that never repeats
uniform vec2 uGrid;         // columns and rows, 0 when there is no board
uniform float uPitch;       // how far apart they are, and the measure of everything about them
uniform float uThin;        // how much thinner than that the lines are, or many of them would be more line than ground
uniform vec4 uRows[15];     // where each line begins, ends, has got to, and its own seed
uniform vec4 uCols[15];
uniform vec4 uDias[2];
uniform sampler2D uWords;   // depth inside the stroke, when the stick passed, how far beyond its end, place across it
uniform vec4 uWordsBox;     // centre and half size
uniform vec2 uWordsDown;    // which way is down for whoever reads them
uniform vec2 uWordsRun;     // how far the stick has got, and 1 if there are any words
uniform vec2 uWipe;         // how far along x a hand has rubbed out the board and the words
uniform sampler2D uClean;   // the ground before anybody drew on it
uniform float uKeep;        // 1 while that is being painted
uniform ivec2 uShift;       // from this target's texels to those of the one that is read

struct Spot {
  float h;                  // height
  float cut;                // earth opened by the stick, or chalk
  float seam;               // crack, joint
  float bit;                // 0 ground, else a loose thing lying on it; the fraction picks its tint
};
// It is kept in four bytes: two for the height, one for the cut, and one for either the seam or
// what lies there. All targets being of one kind saves drivers from preparing for another.
vec4 keep(Spot o) {
  float h = round(clamp(o.h + .25, 0., .5) * 131070.), top = floor(h / 256.);
  return vec4(top, h - top * 256., round(o.cut * 127.), round(o.bit > 0. ? 16. + 48. * o.bit : 63. * o.seam)) / 255.;
}
#define HEIGHT(k) (dot((k).rg, vec2(65280., 255.) / 131070.) - .25)
Spot recall(vec4 k) {
  float last = round(k.a * 255.);
  bool lies = last > 63.;
  return Spot(HEIGHT(k), k.b * 255. / 127., lies ? 0. : last / 63., lies ? (last - 16.) / 48. : 0.);
}

float unit = 1.;            // what is dug is this much smaller than usual, with all that falls into it or lies beside it

uvec2 pcg(uvec2 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * 1664525u; v.y += v.x * 1664525u;
  v ^= v >> 16u;
  v.x += v.y * 1664525u; v.y += v.x * 1664525u;
  return v ^ (v >> 16u);
}
// two random numbers for a lattice cell, wrapping every n cells
vec2 rnd(ivec2 c, int n, int salt) {
  if (n > 0) c = (c + n * 4096) % n;
  return vec2(pcg(uvec2(c + 1048576) ^ uvec2(uint(salt) * 7919u, uint(salt) * 104729u))) / 4294967296.;
}
int cells(float f) { return int(uPeriod * f + .5); }

float gn(vec2 q, int n, int s) {
  ivec2 i = ivec2(floor(q)); vec2 f = q - vec2(i);
  vec2 u = f * f * f * (f * (f * 6. - 15.) + 10.);
  #define G(a, b) dot(rnd(i + ivec2(a, b), n, s) * 2. - 1., f - vec2(a, b))
  return 1.6 * mix(mix(G(0, 0), G(1, 0), u.x), mix(G(0, 1), G(1, 1), u.x), u.y);
}
float noise(vec2 p, float f, int s) { return gn(p * f, cells(f), s); }

// The octaves are turned by a whole-number matrix, so that they still wrap.
float fbm(vec2 p, float f, int octaves, int s) {
  float a = .55, v = 0.; int n = cells(f); vec2 q = p * f;
  for (int i = 0; i < octaves; i++) { v += a * gn(q, n, s + i); q = mat2(2., 1., -1., 2.) * q; a *= .45; }
  return v;
}
float sq(float x) { return x * x; }
float line1(float x, float seed) { return gn(vec2(x, seed * 13.7 + .5), 0, 90); }

// 1 where someone has brushed the ground clean to play on. Every board fits in it, so that
// drawing another one does not change the ground around it.
float bare(vec2 p) {
  if (uPeriod > 0.) return 0.;
  vec2 e = abs(p) - vec2(3.55, 3.9);
  return 1. - smoothstep(-.3, .9, max(e.x, e.y) + .5 * noise(p, .5, 70));
}

// 1 in front of the board, where the title is written. Nothing there may pass for a stroke.
float titled(vec2 p) {
  if (uPeriod > 0.) return 0.;
  vec2 e = abs(p - vec2(-1., 6.5)) - vec2(3.9, 3.2);
  return 1. - smoothstep(-.2, .9, max(e.x, e.y));
}

// Loose lumps: x height, y random id. Fill is the share of cells that hold one. A driver copies this to
// every place that calls it, so several sorts go through one loop. Its end has to be one that the driver
// cannot know beforehand, or it would write the loop out and be back at as many copies.
#define SORTS(n) n * int(uFine)
vec2 lumps(vec2 p, float f, float fill, float small, float large, int s) {
  vec2 q = p * f; ivec2 i = ivec2(floor(q)); vec2 fr = q - vec2(i); int n = cells(f);
  float wob = gn(q * 3., n * 3, s + 40);
  vec2 best = vec2(0.);
  for (int b = -1; b <= 1; b++) for (int a = -1; a <= 1; a++) {
    ivec2 c = i + ivec2(a, b);
    vec2 k = rnd(c, n, s + 1);
    if (k.x > fill) continue;
    vec2 o = fr - vec2(a, b) - rnd(c, n, s);
    float r = mix(small, large, k.y * k.y);
    float l = length(o * vec2(1., 1.25)) / r + .22 * wob;
    float h = r * (1.0 * sqrt(max(1. - l * l, 0.)) - .22);
    if (h > best.x) best = vec2(h, fract(k.x * 91.7 + k.y * 37.1));
  }
  return vec2(best.x / f, best.y);
}
// Chips and small stones: a tilted top cut off by five broken faces.
vec2 chips(vec2 p, float f, float fill, float small, float large, int s) {
  vec2 q = p * f; ivec2 i = ivec2(floor(q)); vec2 fr = q - vec2(i); int n = cells(f);
  float wob = .10 * gn(q * 5., n * 5, s + 40);
  vec2 best = vec2(0.);
  for (int b = -1; b <= 1; b++) for (int a = -1; a <= 1; a++) {
    ivec2 c = i + ivec2(a, b);
    vec2 k = rnd(c, n, s + 1);
    if (k.x > fill) continue;
    vec2 o = fr - vec2(a, b) - rnd(c, n, s);
    float r = mix(small, large, k.y * k.y * k.y);
    if (dot(o, o) > 2.6 * r * r) continue;
    vec2 t = rnd(c, n, s + 2);
    float h = r * (.42 + .35 * t.x) + dot(o, t - .5) * .7, turn = t.y * 6.283;
    for (int m = 0; m < 5; m++) {
      vec2 v = fract(t * float(7 + 5 * m) + float(m) * .37);
      turn += 1.2566 + .7 * (v.x - .5);
      h = min(h, (r * (.80 + .35 * v.y) - dot(o, vec2(cos(turn), sin(turn)))) * (1.0 + 1.8 * v.x));
    }
    h += wob * r;
    if (h > best.x) best = vec2(h, fract(k.x * 91.7 + k.y * 37.1));
  }
  return vec2(best.x / f, best.y);
}
`;

/**
 * Turns the lines of the board and the words into strokes and hands each to `dig`, which
 * every kind of ground has its own version of. The later stroke cuts through the earlier.
 * All of them go through one loop: a driver copies `dig` to every place that calls it, and
 * on an old machine each copy takes half a second to build.
 */
export const STROKES = /* glsl */ `
struct Stroke {
  float q;                  // 0 on the line the stick followed, 1 at the edge of the cut
  vec2 way;                 // place across it and along it
  float depth, press;
  float bank, heap;         // earth thrown up beside it, and where it stops
};
const Stroke NONE = Stroke(99., vec2(0.), 0., 0., 0., 0.);

// Row, column and the two diagonals that pass here. Lines are 1 apart for it.
Stroke line(int i, vec2 p) {
  vec2 g = p + (uGrid - 1.) * .5;
  if (g.x < -.7 || g.y < -.7 || g.x > uGrid.x - .3 || g.y > uGrid.y - .3) return NONE;
  vec2 d = vec2(p.x + p.y, p.x - p.y) * .70710678, at = clamp(floor(g + .5), vec2(0.), uGrid - 1.);
  float s = g.x, v = g.y - at.y, width = WIDTH * uThin; vec4 k = uRows[int(at.y)];
  Stroke o = Stroke(99., vec2(0.), DEPTH * uThin, 0., 0., 0.);
  if (i == 1) { s = g.y; v = at.x - g.x; k = uCols[int(at.x)]; }
  if (i > 1) { s = i == 2 ? d.x : d.y; v = i == 2 ? d.y : -d.x; k = uDias[i - 2]; width *= .9; o.depth *= .85; }
  // it runs from k.x to k.y and has got to k.z
  float beyond = s - k.z, before = k.x - s, near_ = max(4.4 * width, .25);
  if (k.z <= k.x || beyond > near_ || before > near_ || abs(v) > near_) return o;
  // the hand wanders, the stick chatters
  v += WANDER * (.050 * line1(s * .7, k.w) + .016 * line1(s * 3.7, k.w + 3.) + .006 * line1(s * 11., k.w + 4.));
  o.press = .95 + .46 * line1(s * 1.1, k.w + 5.) + .20 * line1(s * 5.3, k.w + 6.);
  o.press += .22 * exp(-sq((s - k.x) / .13));
  o.press *= mix(.40, 1., smoothstep(-.02, .5, k.y - s));
  float e = max(max(beyond, before), 0.);
  o.q = length(vec2(e * .9, v)) / (width * (.76 + .30 * o.press));
  o.way = vec2(v, s + k.w * 9.);
  o.bank = (v > 0. ? 1. : .58) * smoothstep(-.40, .20, .55 * line1(s * 2.1, k.w + 11.) + .22);
  o.heap = exp(-sq((beyond - .055) / .075) - sq(v / .085));
  return o;
}

Stroke words(vec2 p) {
  vec2 at = p - uWordsBox.xy;
  at = vec2(at.x * uWordsDown.y - at.y * uWordsDown.x, dot(at, uWordsDown));
  vec2 over = max(abs(at) - uWordsBox.zw, 0.);
  if (over.x + over.y > .5) return NONE;
  vec4 k = textureLod(uWords, at / (2. * uWordsBox.zw) + .5, 0.);
  float unit = 2. * uWordsBox.w;                        // side of one character
  float q = 1. - k.r + length(over) / (.045 * unit);
  float done = smoothstep(0., .16, uWordsRun.x - k.g);
  if (q > 3.4 || done <= 0.) return NONE;
  float v = k.a * unit, press = .9 + .5 * noise(p, 1.3, 170) + .2 * noise(p, 5., 171);
  float bank = (v > 0. ? 1. : .6) * smoothstep(-.5, .2, noise(p, 1.7, 172) + .15);
  float heap = smoothstep(.0, .02, k.b) * exp(-sq((q - 1.5) / .8) - sq(k.a / .05));
  return Stroke(mix(6., q, done), vec2(v, k.g * unit), WORDS_DEPTH, press * done, bank, heap);
}

// Leaves the ground as it was.
void rub(vec2 p, float upTo, Spot was, inout Spot o) {
  if (upTo - p.x < -.9) return;
  float k = smoothstep(-.12, .30, upTo - p.x + .35 * noise(p, .8, 80) + .12 * noise(p, 3., 81));
  if (k <= 0.) return;
  o.h = mix(o.h, was.h, k); o.cut = mix(o.cut, was.cut, k); o.seam = mix(o.seam, was.seam, k);
  if (k > .5) o.bit = was.bit;
}

layout(location = 0) out vec4 result;
void main() {
  vec2 p = uRect.xy + gl_FragCoord.xy * uRect.z;
  Spot o = Spot(0., 0., 0., 0.);
  if (uPeriod == 0. && uFine > .5 && uKeep < .5) o = recall(texelFetch(uClean, clamp(ivec2(gl_FragCoord.xy) + uShift, ivec2(0), textureSize(uClean, 0) - 1), 0));
  else ground(p, o);
  if (uPeriod == 0. && uKeep < .5) {
    Spot was = o;
    for (int i = uGrid.x > .5 ? 0 : 4; i < (uWordsRun.y > .5 ? 5 : 4); i++) {
      Stroke k;
      unit = i < 4 ? uPitch : 1.;
      if (i < 4) k = line(i, p / unit); else k = words(p);
      if (k.q < 90.) {
        o.h /= unit;
        dig(p / unit, k.q, k.way, k.depth, k.press, k.bank, k.heap, o);
        o.h *= unit;
      }
      if (i < 3) continue;
      rub(p, i < 4 ? uWipe.x : uWipe.y, was, o);
      was = o;
    }
  }
  // Things on the board stand at y = 0, so nothing around them may rise above it.
  // Where lines cross the ground gives way less, or a stone would straddle a hole.
  if (uFine < .5) {
    o.h = mix(o.h, min(o.h, 0.), 1. - smoothstep(3.7, 4.3, max(abs(p.x), abs(p.y) - .5)));
    if (uGrid.x > .5) {
      vec2 g = p / uPitch + (uGrid - 1.) * .5, at = clamp(floor(g + .5), vec2(0.), uGrid - 1.);
      if (uRows[int(at.y)].z > at.x && uCols[int(at.x)].z > at.y) o.h = max(o.h, mix(-.022 * uPitch, -1., smoothstep(.20, .62, length(g - at))));
    }
  }
  result = uFine < .5 ? vec4(o.h) : keep(o);
}
`;

/** Reads the heights back and works out slope, occlusion, the ground's shadow on itself, and colour. */
export const LOOK = /* glsl */ `
uniform sampler2D uShape;
uniform vec4 uLight;        // where the light is, or with w = 0 the direction towards it
layout(location = 0) out vec4 albedo;
layout(location = 1) out vec4 relief;
#define H(o) HEIGHT(texelFetch(uShape, c + (o), 0))

void main() {
  ivec2 c = ivec2(gl_FragCoord.xy) + uShift;
  vec2 p = uRect.xy + (vec2(c) + .5) * uRect.z;
  Spot o = recall(texelFetch(uShape, c, 0));
  float e = uRect.z, h = o.h;
  vec2 g = vec2(H(ivec2(1, 0)) - H(ivec2(-1, 0)), H(ivec2(0, 1)) - H(ivec2(0, -1))) / (2. * e);

  vec2 j = rnd(ivec2(floor(p / e + .5)), 0, 300);
  float open_ = 0.;
  for (int a = 0; a < 8; a++) {
    float t = (float(a) + j.x) * .7853982; vec2 d = vec2(cos(t), sin(t));
    float top = 0.;
    for (int k = 0; k < 5; k++) {
      float r = e * 1.2 + .20 * pow((float(k) + j.y) / 5., 2.);
      top = max(top, (H(ivec2(round(d * r / e))) - h) / r);
    }
    open_ += top / sqrt(1. + top * top);
  }
  float ao = 1. - open_ / 8.;

  vec3 l = uLight.w > .5 ? normalize(uLight.xyz - vec3(p.x, h, p.y)) : uLight.xyz;
  float run = length(l.xz), climb = l.y / run, sun = 1.;
  vec2 d = l.xz / run;
  float reach = min(uReach, .16 / climb);
  for (int k = 0; k < 22; k++) {
    float r = e * .8 + reach * pow((float(k) + j.y) / 22., 1.7);
    float clear_ = h + r * climb - H(ivec2(round(d * r / e)));
    sun = min(sun, clear_ / (r * PENUMBRA + .0012) + .5);
  }
  sun = smoothstep(0., 1., sun);

  albedo = look(p, o, g);
  relief = vec4(normalize(vec3(-g.x, 1., -g.y)).xz * .5 + .5, ao, sun);
}
`;
