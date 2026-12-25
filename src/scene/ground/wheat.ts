/** A threshing floor: loess that a stone roller has pressed hard and pale, swept where people sit down, and threshed straw all round. */
export const WHEAT = {
  shape: /* glsl */ `
#define WANDER .8
#define WIDTH .037
#define DEPTH .036
#define WORDS_DEPTH .092

// How far a spot lies outside the swept ground, in units; negative inside it. Any board fits in there, in a
// window of either shape, and so does the title. The tile that repeats is all straw, thicker and thinner.
float afield(vec2 p) {
  float wob = .60 * noise(p, .5, 70);
  if (uPeriod > 0.) return 2.4 + 2.2 * noise(p, .25, 72) + wob;
  vec3 x = abs(vec3(p.x, p.x, p.x + 1.)) - vec3(4.7, 2.8, 2.5), y = abs(vec3(p.y, p.y, p.y - 6.2)) - vec3(2.7, 4.6, 1.8);
  vec3 a = max(x, 0.), b = max(y, 0.), d = sqrt(a * a + b * b) + min(max(x, y), 0.);
  return min(d.x, min(d.y, d.z)) - 1.35 + wob;
}

// The finest cracks. Large pieces first, then each of them broken across, and those halves once more, so that
// a later crack always ends at an earlier one. Returns how dark it is there.
float cracks(vec2 p) {
  vec2 q = p * .5; int n = cells(.5);
  q += .22 * vec2(fbm(p, .5, 3, 30), fbm(p, .5, 3, 34)) + .028 * vec2(noise(p, 4., 37), noise(p, 4., 38)) + .011 * vec2(noise(p, 13., 39), noise(p, 13., 40)) + .0035 * vec2(noise(p, 37., 41), noise(p, 37., 42));
  ivec2 i = ivec2(floor(q)); vec2 f = q - vec2(i);
  ivec2 mg = ivec2(0); vec2 mr = vec2(0.); float md = 8.;
  for (int b = -1; b <= 1; b++) for (int a = -1; a <= 1; a++) {
    vec2 r = vec2(a, b) + rnd(i + ivec2(a, b), n, 31) - f; float d = dot(r, r);
    if (d < md) { md = d; mr = r; mg = ivec2(a, b); }
  }
  vec3 far_ = vec3(8.);
  for (int b = -2; b <= 2; b++) for (int a = -2; a <= 2; a++) {
    ivec2 g = mg + ivec2(a, b); vec2 r = vec2(g) + rnd(i + g, n, 31) - f;
    if (dot(mr - r, mr - r) > 1e-5) far_.x = min(far_.x, dot(.5 * (mr + r), normalize(r - mr)));
  }
  vec2 k = rnd(i + mg, n, 32), way = vec2(cos(k.x * 6.283), sin(k.x * 6.283));
  float half_ = dot(mr, way) + .16 * (k.y - .5);
  vec2 t = rnd(i + mg, n, half_ > 0. ? 33 : 35);
  far_.y = abs(half_);
  way = normalize(vec2(-way.y, way.x) + .7 * (t.x - .5) * way);
  far_.z = abs(dot(mr, way) + .34 * (t.y - .5));
  // some have closed again, and none is open along its whole length
  float open_ = noise(p, 1.5, 63) + .5 * noise(p, 5., 64);
  vec3 w = vec3(.0036, .0025, .0019) * (.5 + smoothstep(vec3(-.6, -.25, -.1), vec3(.3, .5, .7), vec3(open_)));
  float least = .40 * uRect.z;                                 // never finer than the texels: fainter instead
  vec3 c = (1. - smoothstep(max(w, least) * .4, max(w, least) + least, far_)) * min(w / least, 1.) * smoothstep(vec3(-.75, -.35, -.2), vec3(-.35, .05, .25), vec3(open_));
  return max(c.x, max(c.y * .85, c.z * .7));
}

// The ribs of the roller lie across its way, and it goes round and round. Waves along it, and how much of them is left.
vec2 rolled(vec2 p) {
  vec2 c = p - vec2(-19., 15.);
  float turn = atan(c.y, c.x), r = length(c), left = smoothstep(-.10, .40, fbm(p, .25, 2, 76));
  return vec2(sin(turn * 118. + .30 * noise(p, .5, 77) + step(20.5, r) * 2.), left);
}

// Fine marks of the broom: arcs, drawn from more than one place.
float swept(vec2 p) {
  float which = noise(p, .25, 78);
  vec2 c = which > .0 ? vec2(-13., -9.) : vec2(12., -14.);
  float r = length(p - c), turn = atan(p.y - c.y, p.x - c.x);
  return (gn(vec2(r * 15., turn * 9.), 0, 79) + .6 * gn(vec2(r * 37., turn * 17.), 0, 80)) * smoothstep(.0, .22, abs(which));
}

struct Lie { float h, bit; };

// Threshed straw. Each of these is a lattice of long cells with one stalk in every cell, turned by whole numbers so
// that all of them repeat with the tile: two numbers for the way they point, and how many cells fit along and across.
const ivec4 WAYS[14] = ivec4[14](
  ivec4(1, 0, 12, 55), ivec4(-1, 4, 4, 13), ivec4(2, 1, 5, 25), ivec4(-3, 4, 2, 11), ivec4(3, 4, 4, 12), ivec4(-2, 1, 9, 28), ivec4(1, 4, 2, 13),
  ivec4(0, 1, 22, 60), ivec4(4, 1, 3, 13), ivec4(-1, 2, 6, 24), ivec4(4, 3, 4, 11), ivec4(-4, 3, 3, 11), ivec4(1, 2, 10, 27), ivec4(-4, 1, 3, 13));
// The second argument is how far p lies outside the swept ground, and how that changes along x and z.
Lie straw(vec2 p, vec3 out_) {
  Lie best = Lie(-1., 0.);
  vec2 bent = p + .09 * vec2(noise(p, .75, 141), noise(p, .75, 142));
  for (int k = 0; k < SORTS(14); k++) {
    ivec4 w = WAYS[k];
    int s = w.x * w.x + w.y * w.y, n = uPeriod > 0. ? w.z * w.w * s : 0;
    vec2 along = vec2(w.xy) / sqrt(float(s)), over = vec2(-along.y, along.x), cell = 12. / sqrt(float(s)) / vec2(w.zw);
    vec2 q = vec2(dot(bent, along), dot(bent, over)) / cell;
    ivec2 i = ivec2(floor(q)); vec2 f = q - vec2(i);
    for (int b = -1; b <= 1; b++) for (int a = -1; a <= 1; a++) {
      ivec2 c = i + ivec2(a, b), key = ivec2(w.x * c.x * w.w - w.y * c.y * w.z, w.y * c.x * w.w + w.x * c.y * w.z);
      vec2 r = rnd(key, n, 200 + 3 * k), e = rnd(key, n, 201 + 3 * k), o = (f - vec2(a, b) - e) * cell;
      // Whether a stalk lies here is asked at its own middle, or it would be cut off where the layer ends.
      vec2 mid = bent - o.x * along - o.y * over;
      float there = smoothstep(-.1, 2.3, out_.x + dot(out_.yz, mid - bent));
      float swathe = sin(mid.x * .5235988 * float(1 + k % 3) + float(k) * 2.1) * sin(mid.y * .5235988 * float(1 + (k + 1) % 3) + float(k) * 4.7);
      if (r.x > min(1.5 * there + .5 * swathe * smoothstep(0., .5, there), .94)) continue;
      vec2 t = rnd(key, n, 202 + 3 * k);
      // it may lean and bend, but not out of the cells that are looked through here
      float lean = min(.44, 1.6 * cell.y / cell.x) * (t.x - .5), u = o.x + o.y * lean, v = o.y - o.x * lean, len = cell.x * mix(.25, .98, sqrt(t.y));
      v += (r.y - .5) * .24 * (u * u - .3 * len * len);
      if (abs(u + clamp(v, -.03, .03) * (6. * e.y - 3.)) > len) continue;
      float leaf = step(.90, fract(r.y * 13.)), wide = mix(mix(.0085, .0205, fract(e.x * 7.)), .030, leaf);
      float node = exp(-sq((u - len * (e.y - .5)) / .016)) * (1. - leaf);
      wide = max(wide * (1. + .25 * node), .55 * uRect.z);
      float d = abs(v) / wide;
      if (d > 1.) continue;
      float h = max(there, .12) * (.012 + .135 * fract(e.y * 7. + r.y)) + wide * (leaf > .5 ? .3 + .5 * d * d : 1.15 * sqrt(1. - .9 * d * d)) + (t.x - .5) * .10 * there * u;
      if (h > best.h) best = Lie(h, node > .45 || abs(u) > len - .010 ? 4. + .98 * t.y : 3. + .98 * fract(e.y * 5.3 + leaf * .5));
    }
  }
  return best;
}

// Husks, and splinters of straw: cells a unit, how many of them hold one, half length, half width. The last two sorts are pressed into the floor.
const vec4 BITS[7] = vec4[7](vec4(7., .8, .055, .016), vec4(10., .9, .038, .012), vec4(6., .9, .085, .0075), vec4(4., .8, .16, .0100), vec4(12., .9, .036, .0070), vec4(4., .46, .110, .0070), vec4(9., .40, .034, .0070));
Lie bits(vec2 p, vec2 much) {
  Lie best = Lie(-1., 0.);
  for (int k = 0; k < SORTS(7); k++) {
    vec4 w = BITS[k]; float fill = w.y * (k < 5 ? much.x : much.y);
    if (fill <= .004) continue;
    vec2 q = p * w.x; ivec2 i = ivec2(floor(q)); vec2 f = q - vec2(i); int n = cells(w.x);
    for (int b = -1; b <= 1; b++) for (int a = -1; a <= 1; a++) {
      ivec2 c = i + ivec2(a, b);
      vec2 r = rnd(c, n, 180 + 3 * k);
      if (r.x > fill) continue;
      vec2 o = (f - vec2(a, b) - rnd(c, n, 181 + 3 * k)) / w.x, t = rnd(c, n, 182 + 3 * k);
      vec2 way = vec2(cos(t.x * 6.283), sin(t.x * 6.283));
      float size = .45 + .55 * t.y, u = dot(o, way) / (w.z * size), wide = max(w.w * (.6 + .4 * size), .5 * uRect.z), v = dot(o, vec2(-way.y, way.x)) / wide;
      v += (r.y - .5) * 1.4 * (u * u - .4);
      // a husk is a pointed boat; what lies in the swept ground has been pressed flat into it
      bool husk = k < 2;
      float d = husk ? max(abs(v) / max(1. - u * u, .02), abs(u)) : max(abs(v), abs(u));
      if (d > 1.) continue;
      float h = k < 5 ? wide * (husk ? .25 + .55 * (1. - v * v) : 1. - .7 * v * v) + .022 * much.x * r.y : .0022 * (1. - .7 * v * v);
      if (h > best.h) best = Lie(h, k < 5 ? 2. + .98 * (husk ? .5 + .5 * fract(r.y * 9.) : .49 * fract(r.y * 9.)) : 1.5 + .48 * fract(r.y * 9. + t.y));
    }
  }
  return best;
}

void ground(vec2 p, inout Spot o) {
  float d = afield(p), clean = 1. - smoothstep(-1.4, .4, d), calm = max(bare(p), titled(p));
  vec2 roll = rolled(p);
  o.h += .016 * fbm(p, .25, 3, 20) * (1. - .5 * calm);
  o.h += .0050 * fbm(p, 1.5, 3, 24);
  o.h += .0042 * roll.x * roll.y * (1. - .55 * calm);
  if (uFine < .5) return;
  // what sprang off the crust, thin as a fingernail
  float worn = smoothstep(.02, .10, fbm(p, 1.25, 4, 54) - .30 - .16 * calm);
  o.h -= .0045 * worn;
  o.h += .0016 * swept(p) * clean + .0030 * fbm(p, 17., 4, 46) * (.7 + worn) - .0050 * smoothstep(.30, .62, noise(p, 9., 47));
  o.seam = cracks(p) * mix(1., .8, calm);
  o.h -= .010 * o.seam;
  vec2 grit = lumps(p, 13., .05 + .10 * worn, .05, .26, 130);
  if (grit.x > .002) { o.h += grit.x; o.bit = 1. + .48 * grit.y; }
  // the broom leaves chaff in drifts along the edge, and splinters that have been rolled into the floor
  float drift = d + .75 * noise(p, 1.5, 50) + .45 * noise(p, 4., 51) + .30 * swept(p);
  Lie b = bits(p, vec2(sq(smoothstep(-1.5, 1.0, drift)), mix(1.5, 1., clean)));
  if (b.h > 0.) { o.h += b.h; o.bit = b.bit; }
  if (d < -1.5) return;
  Lie s = straw(p, vec3(d, (afield(p + vec2(.5, 0.)) - d) * 2., (afield(p + vec2(0., .5)) - d) * 2.));
  if (s.h > max(b.h, 0.)) { o.h += s.h - max(b.h, 0.); o.bit = s.bit; }
}

const vec4 CRUMBS[3] = vec4[3](vec4(19., .40, .14, .40), vec4(37., .75, .2, .5), vec4(23., .55, .12, .42));

// q is 0 on the line the tine followed and 1 at the edge of the cut.
void dig(vec2 p, float q, vec2 way, float depth, float press, float bank, float heap, inout Spot o) {
  if (q > 3. && heap < .012) return;
  float ragged = noise(p, 19., 150), lump = noise(p, 8., 151), chip = noise(p, 44., 153);
  float slim = min(DEPTH / depth, 1.);                       // 1 for a line, less for the broad strokes of the title
  if (uFine < .5) {
    o.h = mix(o.h, -depth * press, 1. - smoothstep(.1, 1.15, q));
    return;
  }
  // The crust is hard: it does not give way but springs off along the edge.
  q += (.24 * ragged + .13 * lump + .13 * chip) * max(slim, .8) * smoothstep(.35, 1., q);
  float inside = 1. - smoothstep(.93, 1.06, q);
  float thrown = max(.60 * bank * (1. + .9 * lump) * exp(-sq((q - 1.35) / .45)), heap) * step(1., q) * press;
  float fallen = 0., beside = 0.;
  for (int i = inside > 0. ? 0 : 2; i < (thrown < .02 ? 2 : 3); i++) {
    float h = lumps(p, CRUMBS[i].x, CRUMBS[i].y, CRUMBS[i].z, CRUMBS[i].w, i < 2 ? 155 + 2 * i : 163).x;
    if (i < 2) fallen = max(fallen, h * (i < 1 ? 1. : .7)); else beside = h;
  }
  if (inside > 0.) {
    // A broad stroke is scratched again and again, and each time the tine leaves a groove of its own.
    float groove = gn(vec2(way.x * mix(26., 96., slim), way.y * 1.3), 0, 152) + .5 * gn(vec2(way.x * 110., way.y * 2.1), 0, 154);
    float bed = -depth * press * (1. - pow(min(q, 1.), mix(5.5, 1.6, sqrt(slim)))) + mix(.024, .0034, sqrt(slim)) * groove + .003 * ragged + .002 * chip;
    o.h = mix(o.h, bed + fallen, inside);
  }
  o.seam *= 1. - inside;
  if (inside > .5) o.bit = 0.;
  o.cut = mix(o.cut, mix(1.95 - .35 * q * q, 1.6 - .75 * min(q, 1.), slim * slim), inside);
  if (thrown < .02) return;
  o.h += (thrown * min(depth, .05) * (.5 + .6 * lump + .4 * ragged) + smoothstep(.06, .4, thrown + .2 * ragged) * beside) * smoothstep(1., 1.1, q);
  o.cut = max(o.cut, .55 * smoothstep(.05, .5, thrown));
}
`,
  look: /* glsl */ `
#define PENUMBRA .06
vec4 look(vec2 p, Spot o, vec2 slope) {
  float n = fbm(p, .25, 4, 200), m = fbm(p, 1.25, 4, 210), s = fbm(p, 9., 4, 220), d = afield(p);
  float worn = smoothstep(.02, .10, fbm(p, 1.25, 4, 54) - .30 - .16 * max(bare(p), titled(p)));
  vec2 roll = rolled(p);
  vec3 c = mix(vec3(.455, .355, .222), vec3(.620, .515, .360), smoothstep(-.5, .5, n + .8 * m));
  c = mix(c, c * vec3(1.05, .96, .84), smoothstep(-.1, .4, noise(p, .75, 230)));
  // burnished where the ribs went, powdery between them
  c = mix(c, vec3(.660, .565, .420), .34 * roll.y * smoothstep(-.2, 1., -roll.x));
  c = mix(c, vec3(.400, .300, .180), .75 * worn);
  c *= 1. + .20 * s + .07 * swept(p) * (1. - smoothstep(-1.4, .4, d)) - .10 * smoothstep(.30, .62, noise(p, 9., 47));
  vec2 grain = rnd(ivec2(floor(p * 170.)), cells(170.), 240), fine = rnd(ivec2(floor(p * 90.)), cells(90.), 241);
  c *= 1. + .16 * (grain.x - .5) + .11 * (fine.x - .5);
  c = mix(c, vec3(.76, .69, .56), .45 * step(.986, grain.y));
  c = mix(c, vec3(.17, .120, .075), .5 * step(fine.y, .009));
  // the dust of husks lies along the edge and under all the straw
  c = mix(c, vec3(.560, .405, .175) * (1. + .5 * s), .70 * smoothstep(-1.2, 1.2, d + .7 * m));
  float rough = mix(.92, .80, roll.y * .6), id = fract(o.bit);
  if (o.bit >= 4.) { c = mix(vec3(.240, .130, .036), vec3(.420, .265, .090), id); rough = .7; }
  else if (o.bit >= 3.) {
    // most of it golden, some gone grey or brown, and leaves nearly white
    c = mix(vec3(.480, .290, .072), vec3(.760, .545, .205), sqrt(id));
    c = mix(c, vec3(.440, .350, .205), step(.80, fract(id * 7.3)) * .8);
    c = mix(c, vec3(.430, .225, .060), step(.86, fract(id * 5.1)) * .7);
    c = mix(c, vec3(.840, .700, .420), step(.84, fract(id * 11.7)));
    c *= 1. + .20 * s;
    rough = .40;
  } else if (o.bit >= 2.) { c = id < .5 ? mix(vec3(.460, .290, .085), vec3(.760, .560, .240), id * 2.) : mix(vec3(.560, .390, .150), vec3(.840, .690, .400), id * 2. - 1.); rough = .55; }
  else if (o.bit >= 1.5) { c = mix(c, mix(vec3(.430, .275, .085), vec3(.800, .660, .380), id * 2. - 1.), .70); rough = .72; }
  else if (o.bit >= 1.) c = mix(c * mix(.72, 1.18, fract(id * 14.)), vec3(.56, .52, .46), .7 * step(.42, id));
  // the deeper, the less the sun has dried it
  c = mix(c, vec3(.215, .140, .072) * (1.9 - .9 * max(o.cut, 1.)) * (1. + .32 * s + .2 * (grain.x - .5)), .94 * min(o.cut, 1.));
  c = mix(c, vec3(.165, .112, .062), .85 * o.seam);
  return vec4(c, rough);
}
`,
};
