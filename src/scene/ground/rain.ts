/** Large square slabs of bluestone under the eaves of a farmhouse, laid cornerwise and worn by feet. The lines are chalk. */
export const RAIN = {
  shape: /* glsl */ `
#define WANDER .75
#define WIDTH .056
#define DEPTH .004
#define WORDS_DEPTH .006

const float SIDE = 8.4852814;     // of a slab; laid cornerwise they repeat every twelve units

struct Slab {
  ivec2 id; vec2 at;              // which one, and where on it, from its middle
  vec2 own;                       // the same place in a field of noise where no other slab has been
  vec2 r; float edge;
};
// Cornerwise no joint can be taken for a line of the board, and none runs through a point of it.
Slab slab(vec2 p) {
  vec2 q = (vec2(p.x + p.y, p.x - p.y) + vec2(4.5, -2.5)) / 12.;
  ivec2 i = ivec2(floor(q));
  Slab s;
  s.at = (q - vec2(i) - .5) * SIDE;
  s.id = uPeriod > 0. ? ivec2((i.x + i.y) & 1, 0) : i;
  s.r = rnd(s.id, 0, 50);
  s.own = p + floor(s.r * 90.);
  // corners are worn round, no edge is quite straight, and some have lost a piece
  vec2 e = .5 * SIDE - .030 - .035 * rnd(s.id, 0, 51) - abs(s.at);
  float worn = .10 + .30 * s.r.y;
  vec2 m = max(worn - e, 0.);
  s.edge = min(min(e.x, e.y), worn - length(m)) + .040 * noise(s.own, .75, 52) + .016 * noise(s.own, 5., 53);
  s.edge -= .13 * smoothstep(.30, .62, noise(s.own, 1.25, 56)) * (.7 + .5 * noise(s.own, 9., 59));
  return s;
}

// How much is left of the mason's work: feet have taken it from the middle of every slab.
float raw(Slab b, vec2 p, float clean) {
  float out_ = 1. - smoothstep(.2, 2.4, b.edge + 1.3 * fbm(b.own, .5, 3, 40) - .8 * (b.r.x - .5));
  return out_ * (1. - .8 * clean);
}
// Rows of short cuts from his chisel, another way on every slab.
float dressing(Slab b, vec2 p) {
  float a = 1.05 + 1.3 * rnd(b.id, 0, 41).x + (b.r.x > .5 ? 1.5708 : 0.);
  vec2 q = vec2(b.at.x * cos(a) + b.at.y * sin(a), b.at.y * cos(a) - b.at.x * sin(a)) + .05 * vec2(noise(p, 1.5, 42), noise(p, 1.5, 43));
  float row = q.x * .62 + .12 * gn(q * vec2(.3, 1.4), 0, 44);
  float bite = gn(vec2(q.y * 8.5 + 3.7 * floor(row), q.x * 1.6), 0, 45);
  float ends = smoothstep(0., .12, fract(row)) * smoothstep(1., .88, fract(row));
  return smoothstep(-.10, .45, bite) * mix(.5, 1., ends);
}
// The stone has split along its bed: thin sheets have come off, one below the other. x counts them, y is the edge of one.
vec2 sheets(Slab b, vec2 p) {
  float f = 5.5 * fbm(b.own, .25, 4, 48) + .16 * noise(p, 3., 49) + .07 * noise(p, 13., 39);
  float k = floor(f), t = fract(f);
  return vec2(k + smoothstep(0., .13, t), 1. - smoothstep(.0, .16, abs(t - .07)));
}

const vec4 PITS[2] = vec4[2](vec4(15., .15, .08, .36), vec4(3.5, .09, .03, .17));
float pits(vec2 p) {
  vec2 q = p + .05 * vec2(noise(p, 7., 61), noise(p, 7., 62));
  float many = smoothstep(-.20, .40, noise(p, .75, 63));          // they come in swarms
  float deep = 0.;
  for (int i = 0; i < SORTS(2); i++) deep = max(deep, lumps(q, PITS[i].x, PITS[i].y * many, PITS[i].z, PITS[i].w, 64 + 4 * i).x);
  return deep;
}
float skin(vec2 p) { return .0026 * fbm(p, 9., 5, 46); }

void ground(vec2 p, inout Spot o) {
  float clean = bare(p);
  Slab b = slab(p);
  vec2 lean = rnd(b.id, 0, 54) - .5;
  float top = .012 * (b.r.x - .5) + dot(b.at, lean) * .003 - .008 * (1. - clean) + .010 * fbm(b.own, .5, 3, 55);
  float rim = exp(-max(b.edge, 0.) * 10.);
  float chip = smoothstep(.10, .24, fbm(b.own, 2., 3, 57) + .40 * exp(-max(b.edge, 0.) * 5.) - .22);
  top -= .014 * chip * smoothstep(0., .10, b.edge) + .036 * rim;
  float gap = 1. - smoothstep(-.030, .028, b.edge);
  // Dust fills the joints, in some places to the brim, with a crumb of stone in it here and there.
  float bed = mix(-.058, -.034, clean) + .022 * noise(p, .75, 58) + .012 * fbm(p, 5., 4, 38);
  o.seam = gap;
  if (uFine > .5) {
    top += skin(p) - .75 * pits(p) + .0024 * noise(p, 48., 47) - .0085 * dressing(b, p) * raw(b, p, clean);
    top += .0065 * sheets(b, p).x * mix(1., .55, clean);
  }
  if (uFine > .5 && gap > 0.) bed += .5 * chips(p, 14., .16, .10, .40, 70).x + .0016 * noise(p, 55., 74);
  o.h = mix(top, bed, gap);
}

// Chalk only takes where it touches: not in the pits, hardly in the joints, and thinner at the edges.
void dig(vec2 p, float q, vec2 way, float depth, float press, float bank, float heap, inout Spot o) {
  if (q > 2.1) return;
  q += .24 * noise(p, 23., 150) + .15 * noise(p, 60., 151);
  if (q > 1.6 || uFine < .5) return;
  float drag = gn(vec2(way.x * 46., way.y * 1.3), 0, 152);
  float tooth = .75 * noise(p, 34., 154) + .9 * noise(p, 75., 155);         // the grain of the stone
  float again = smoothstep(1., 1.4, depth / DEPTH);         // words are gone over until they show, joints and all
  float touch = .95 * (press - .38) + .42 * again + skin(p) * 140. - pits(p) * 80. + .42 * drag - .80 * q * q + mix(.60, .45, again) * tooth;
  float on = smoothstep(-.10, .62, touch) * (1. - mix(.45, .20, again) * o.seam);
  float dust = .16 * press * exp(-sq(max(q - .8, 0.) / .5)) * (.6 + .8 * tooth) * (1. - o.seam);
  o.cut = max(o.cut, clamp(max(on * .95, dust), 0., 1.));
  o.h += .0035 * on;
}
`,
  look: /* glsl */ `
#define PENUMBRA .35
vec4 look(vec2 p, Spot o, vec2 slope) {
  Slab b = slab(p);
  float clean = bare(p);
  float n = fbm(b.own, .25, 4, 200), m = fbm(b.own, 1.25, 5, 210), s = fbm(p, 9., 4, 220);
  vec2 kind = rnd(b.id, 0, 231);
  vec3 c = mix(vec3(.190, .204, .210), vec3(.300, .312, .310), clamp(.5 + .7 * n + .5 * m + .5 * (kind.x - .5), 0., 1.));
  c = mix(c, c * vec3(1.07, 1.0, .90), kind.y);                                     // some are browner, some greener
  vec2 sheet = sheets(b, p);
  c *= 1. + .055 * sin(sheet.x * 2.4 + 6. * b.r.x) + .20 * s;
  // clots, paler fragments and single grains, as in any limestone
  vec2 f = lumps(p, 3., .45, .05, .26, 226);
  if (f.x > 0.) c *= mix(.86, 1.16, f.y);
  vec2 g = rnd(ivec2(floor(p * 96.)), cells(96.), 241);
  c *= 1. + .16 * (rnd(ivec2(floor(p * 160.)), cells(160.), 240).x - .5) - .22 * step(.945, g.x) + .20 * step(.955, g.y);
  float cuts = raw(b, p, clean) * dressing(b, p);
  c = mix(c, c * 1.25 + vec3(.016, .016, .014), .5 * cuts);                         // bruised where the chisel struck
  // water that came in here has dried and left its marks
  float mark = fbm(p, .5, 5, 250) + .05 * noise(p, 6., 256);
  c *= 1. - .13 * smoothstep(.13, .19, mark) - .10 * (1. - smoothstep(.0, .022, abs(mark - .145)));
  // yellow dust lies in everything that is low and along the joints; the rim is rubbed pale
  float low = smoothstep(.002, .014, pits(p) - skin(p));
  float along = exp(-max(b.edge, 0.) * 2.6) * smoothstep(-.35, .35, m + .6 * s);
  c = mix(c, c * 1.14 + .012, .6 * exp(-sq((b.edge - .10) / .07)));
  c = mix(c, vec3(.40, .345, .255), clamp(.10 + .16 * m + .30 * low + .10 * n + .34 * along, 0., .65) * (1. - .30 * clean));
  c = mix(c, mix(vec3(.170, .142, .105), vec3(.255, .212, .152), clean) * (1. + .5 * s + .25 * noise(p, .75, 58)), .94 * o.seam);
  c = mix(c, vec3(.88, .88, .85), o.cut);
  // Under the eaves it gets darker with every step away from the yard.
  if (uPeriod <= 0.) c *= mix(1.04, .80, smoothstep(-5., 10., p.y));
  return vec4(c, mix(.80 + .10 * m, .95, max(o.cut, o.seam)));
}
`,
};
