/** An old courtyard paved with grey brick on edge to edge, moss in the joints. The lines are chalk. */
export const BRICK = {
  shape: /* glsl */ `
#define WANDER .75
#define WIDTH .058
#define DEPTH .004
#define WORDS_DEPTH .006

const float W = 2.1213203;    // width of a brick; its diagonal pattern then repeats every three units

struct Brick { ivec2 id; vec2 at; vec2 r; float edge; };
// Herringbone, laid at 45 degrees so that no joint can be taken for a line of the board, and
// half a unit aside so that none runs through a point of it.
Brick brick(vec2 p) {
  vec2 q = vec2(p.x + p.y + .5, p.y - p.x - .5) / 3.;
  ivec2 i = ivec2(floor(q)); vec2 f = q - vec2(i);
  int k = (i.x - i.y) & 3;
  vec2 a;               // along and across the brick, in widths
  if (k == 0) a = f; else if (k == 1) { a = f + vec2(1., 0.); i.x--; }
  else if (k == 3) a = f.yx; else { a = vec2(f.y + 1., f.x); i.y--; }
  vec2 mid = k < 2 ? vec2(i) + vec2(1., .5) : vec2(i) + vec2(.5, 1.);
  vec2 c = vec2(mid.x - mid.y, mid.x + mid.y) * 1.5;            // back in the world
  Brick b;
  b.id = ivec2(round(c / .75)) * 2 + (k < 2 ? 0 : 1);
  b.at = (a - vec2(1., .5)) * W;
  int n = cells(1. / .75) * 2;
  b.r = rnd(b.id, n, 50);
  // corners are worn round, and no edge is quite straight
  vec2 e = vec2(W, .5 * W) - .045 - .03 * rnd(b.id, n, 51) - abs(b.at);
  float worn = .16 + .22 * b.r.y;
  vec2 m = max(worn - e, 0.);
  b.edge = min(min(e.x, e.y), worn - length(m)) + .030 * noise(p, 2.5, 52) + .014 * noise(p, 11., 53);
  return b;
}

const vec4 PORES[3] = vec4[3](vec4(23., .12, .10, .38), vec4(6., .05, .06, .26), vec4(1.5, .07, .05, .16));
float pores(vec2 p) {
  vec2 q = p + .05 * vec2(noise(p, 7., 61), noise(p, 7., 62));       // no two alike
  float deep = 0.;
  for (int i = 0; i < SORTS(3); i++) deep += (i < 1 ? 1. : i < 2 ? 1.2 : .55) * lumps(q, PORES[i].x, PORES[i].y, PORES[i].z, PORES[i].w, 60 + 4 * i).x;
  return deep;
}
float skin(vec2 p) { return .0040 * fbm(p, 9., 5, 46); }

const vec4 SAND[3] = vec4[3](vec4(17., .7, .15, .5), vec4(38., .8, .2, .5), vec4(26., .95, .3, .6)); // and moss

// Where people sit and sweep, sand fills the joints and moss gets no hold. It reaches past the letters beside the board.
#define TRODDEN(clean) smoothstep(.0, .55, clean)

void ground(vec2 p, inout Spot o) {
  float clean = bare(p), trod = TRODDEN(clean);
  Brick b = brick(p);
  b.edge += .020 * trod;
  int n = cells(1. / .75) * 2;
  vec2 lean = rnd(b.id, n, 54) - .5;
  float top = .020 * (b.r.x - .5) + dot(b.at, lean) * .014 - .012 * (1. - clean) + .012 * fbm(p, .75, 3, 55);
  // the face is hollowed by feet, and flakes have come off the edges
  float flake = smoothstep(.10, .30, fbm(p, 2.5, 3, 57) + .5 * exp(-max(b.edge, 0.) * 9.) - .16);
  top -= .012 * flake * smoothstep(0., .10, b.edge) + .030 * exp(-max(b.edge, 0.) * 14.);
  // here and there one has cracked right through
  float split = dot(b.at, normalize(rnd(b.id, n, 56) - .5)) + .10 * noise(p, 1.5, 59) + .03 * noise(p, 7., 65);
  float broken = step(.80, rnd(b.id, n, 67).x) * (1. - smoothstep(.004, .018, abs(split)));
  float gap = max(1. - smoothstep(-.030, .028, b.edge), .8 * broken);
  float bed = mix(-.070, -.022, trod) + .016 * fbm(p, 4., 3, 58);
  o.seam = gap;
  // Moss fills the joints where nobody treads and creeps over the edges. Elsewhere a little of it lives on deep down.
  float ragged = noise(p, 1.25, 83);
  float damp = smoothstep(.0, .24, fbm(p, .25, 3, 80) + .22 * ragged - .60 * trod - .16 * titled(p));
  float cushion = damp * (.080 + .055 * noise(p, 3., 84) + .04 * noise(p, 9., 85)) - max(b.edge, -.02) - .010 * trod * (1. + 1.6 * ragged), tuft = 0.;
  if (uFine > .5) top += skin(p) - .75 * pores(p) + .003 * noise(p, 48., 47);
  for (int i = 0; i < SORTS((cushion > 0. ? 3 : 2)); i++) {
    float h = lumps(p, SAND[i].x, SAND[i].y, SAND[i].z, SAND[i].w, i < 2 ? 70 + 2 * i : 86).x;
    if (i < 2) bed += h; else tuft = .9 * h;
  }
  o.h = mix(top, bed, gap);
  if (cushion > 0.) {
    float m = sqrt(cushion / .10);
    o.h = max(o.h, bed + .075 * min(m, 1.3) + tuft);
    if (cushion > .012) o.bit = 4. + min(cushion * 6., .98);
  }
}

// Chalk only takes where it touches: not in the pores, hardly in the joints, and thinner at the edges.
void dig(vec2 p, float q, vec2 way, float depth, float press, float bank, float heap, inout Spot o) {
  if (q > 2.1) return;
  q += .26 * noise(p, 23., 150) + .16 * noise(p, 60., 151);
  if (q > 1.6 || uFine < .5) return;
  float drag = gn(vec2(way.x * 46., way.y * 1.3), 0, 152);
  float tooth = .8 * noise(p, 34., 154) + .9 * noise(p, 75., 155);         // the sandy face of the brick
  float again = smoothstep(1., 1.4, depth / DEPTH);         // words are gone over until they show, joints and all
  float touch = .95 * (press - .38) + .42 * again + skin(p) * 130. - pores(p) * 80. + .42 * drag - .80 * q * q + mix(.62, .45, again) * tooth;
  bool moss = o.bit > 4.;
  float joint = moss ? .6 : o.seam;                         // moss lies in the joints and over their edges
  float on = smoothstep(-.10, .62, touch) * (1. - mix(.45, .20, again) * joint) * (moss ? mix(.55, .80, again) : 1.);
  float dust = .16 * press * exp(-sq(max(q - .8, 0.) / .5)) * (.6 + .8 * tooth) * (1. - joint);
  o.cut = max(o.cut, clamp(max(on * .95, dust), 0., 1.));
  o.h += .0035 * on;
}
`,
  look: /* glsl */ `
#define PENUMBRA .07
vec4 look(vec2 p, Spot o, vec2 slope) {
  float n = fbm(p, .25, 4, 200), m = fbm(p, 1.75, 4, 210), s = fbm(p, 11., 4, 220);
  Brick b = brick(p);
  int k = cells(1. / .75) * 2;
  vec2 t = rnd(b.id, k, 230);
  vec3 c = mix(vec3(.122, .142, .158), vec3(.222, .242, .250), t.x);
  c = mix(c, vec3(.205, .185, .165), .5 * smoothstep(.80, 1., t.y));
  c *= 1. + .26 * m + .34 * s + .16 * n;
  c = mix(c, vec3(.36, .37, .36), .45 * smoothstep(.20, .55, fbm(p, .75, 4, 235) + .10 * s) * smoothstep(.45, .9, rnd(b.id, k, 236).x));   // lime sweated out
  // yellow dust has settled in everything that is low; what stands out is rubbed pale
  float low = smoothstep(.002, .016, pores(p) - skin(p));
  float clean = bare(p), trod = TRODDEN(clean);
  c = mix(c, vec3(.34, .29, .21), (.09 + .16 * m + .22 * low) * (1. - .4 * clean));
  c *= 1. + .20 * (rnd(ivec2(floor(p * 130.)), cells(130.), 240).x - .5);
  c = mix(c, mix(vec3(.175, .145, .105), vec3(.130, .121, .104), trod) * (1. + .5 * s), .92 * o.seam);
  float rough = .88;
  if (o.bit >= 4.) {
    float thick = fract(o.bit);
    c = mix(vec3(.052, .070, .026), vec3(.125, .148, .050), smoothstep(-.4, .5, s + .8 * m)) * (.8 + .5 * thick);
    c = mix(c, vec3(.170, .135, .068), .65 * smoothstep(.05, .45, n + .5 * m));      // brown where it has dried
    c = mix(c, vec3(.062, .064, .046) * (1. + .5 * s), .85 * trod);
    rough = 1.;
  }
  c = mix(c, vec3(.88, .87, .82), o.cut);
  return vec4(c, rough);
}
`,
};
