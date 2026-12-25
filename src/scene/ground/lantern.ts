/** A farmyard of old grey brick in the days of the New Year: snow that has been trodden and swept, and the red paper of firecrackers. The lines are chalk. */
export const LANTERN = {
  shape: /* glsl */ `
#define WANDER .75
#define WIDTH .058
#define DEPTH .004
#define WORDS_DEPTH .006

struct Brick { ivec2 id; vec2 at; vec2 r; float edge; };
// Courses of large bricks, laid askew so that no joint can be taken for a line of the board. A slope of three in four
// and a step of 1.8 from one course to the next have the pattern repeat every twelve units, both ways.
Brick brick(vec2 p) {
  vec2 q = vec2(.8 * p.x + .6 * p.y + 1.3, .8 * p.y - .6 * p.x + .7);
  float row = floor(q.y / 2.4), u = (q.x - 1.8 * row) / 5., i = floor(u);
  Brick b;
  b.id = ivec2(i, row);
  if (uPeriod > 0.) { int m = b.id.y & 3; b.id = ivec2((b.id.x - 3 * m + 1200) % 12, 77); }
  b.at = vec2((u - i - .5) * 5., q.y - (row + .5) * 2.4);
  b.r = rnd(b.id, 0, 50);
  vec2 e = vec2(2.5, 1.2) - .030 - .045 * rnd(b.id, 0, 51) - abs(b.at);
  float worn = .08 + .24 * b.r.y * b.r.y;             // corners are worn round, and no edge is quite straight
  vec2 m = max(worn - e, 0.);
  b.edge = min(min(e.x, e.y), worn - length(m)) + .026 * noise(p, 1.25, 52) + .020 * noise(p, 9., 53);
  return b;
}

// 1 where somebody has swept: where the board is, where the title is written, and the way there.
float swept(vec2 p) {
  if (uPeriod > 0.) return 0.;
  vec2 e = abs(p - vec2(0., .3)) - vec2(5.2, 4.1);
  float a = max(e.x, e.y), b = length(max(abs(p - vec2(-1., 6.6)) - vec2(3.4, 2.4), 0.)) - .4;
  return 1. - smoothstep(-.5, 1.1, min(a, b) + .8 * noise(p, .35, 70) + .30 * noise(p, 1.3, 71));
}

// How thick the snow lies, about 1 where nobody has touched it. It has gone from the middle of the bricks first.
float drift(vec2 p, Brick b, float clean) {
  float far_ = uPeriod > 0. ? 1. : smoothstep(5.5, 9.5, length(p * vec2(.9, 1.) - vec2(0., .4)));
  float lies = 1.1 * fbm(p, .25, 3, 20) + .26 * noise(p, 1.25, 24) + .12 * noise(p, 5., 25);
  return lies + .56 * far_ - .16 - 1.5 * clean + .26 * (1. - smoothstep(-.02, .22, b.edge)) * (1. - clean);
}

// Prints of children's shoes, all over each other. How deep, and the ridges of the sole.
float prints(vec2 p) {
  vec2 q = p / 3. + .13; ivec2 i = ivec2(floor(q)); vec2 f = (q - vec2(i)) * 3.; int n = int(uPeriod / 3. + .5);
  float deep = 0.;
  p += .05 * vec2(noise(p, 3., 31), noise(p, 3., 32));
  for (int b = -1; b <= 1; b++) for (int a = -1; a <= 1; a++) {
    ivec2 c = i + ivec2(a, b);
    vec2 k = rnd(c, n, 33), t = rnd(c, n, 34);
    vec2 o = f - 3. * (vec2(a, b) + k);
    float w = t.x * 6.283, left = t.y > .5 ? 1. : -1., age = fract(t.y * 13.7);
    o = vec2(o.x * cos(w) + o.y * sin(w), (o.y * cos(w) - o.x * sin(w)) * left);
    if (abs(o.x) > 1.6 || abs(o.y) > .75) continue;
    // heel, ball and the narrow place between them
    float s = min(length((o - vec2(-.92, .02)) / vec2(.52, .40)), length((o - vec2(.52, -.05)) / vec2(.92, .52)));
    s = min(s, max(abs(o.y + .02) / .31, abs(o.x + .3) / .7));
    float in_ = 1. - smoothstep(.80, 1.04 + .3 * age, s), ridge = smoothstep(-.2, .5, sin(o.x * 19. + 2.2 * cos(o.y * 7.)));
    deep = max(deep, in_ * (1. - .5 * age) * (.72 + .28 * mix(ridge, .5, age)));
  }
  return deep;
}

// How much of the red paper has come down here: thick where a string has gone off, and swept together along the edge.
float litter(vec2 p, float clean) {
  if (uPeriod > 0.) return .06 + .7 * smoothstep(.05, .5, fbm(p, .25, 3, 90));
  vec2 a = p - vec2(8.6, -4.6), b = p - vec2(-6.8, -8.2), c = p - vec2(-8.4, 4.6);
  float burst = exp(-dot(a, a) / 9.) + .9 * exp(-dot(b, b) / 8.) + .5 * exp(-dot(c, c) / 6.);
  float seam = smoothstep(.0, .2, clean) * smoothstep(.6, .25, clean);
  return (.9 * burst + .04 + .16 * seam) * (.5 + .9 * smoothstep(-.3, .4, noise(p, .8, 91))) * (1. - smoothstep(.15, .85, clean));
}

const vec4 RAGS[3] = vec4[3](vec4(5., .055, .17, .080), vec4(2.75, .10, .27, .120), vec4(12., .016, .050, .034));
// Scraps of paper, torn across, curled and trodden flat: middling ones, large ones and crumbs. Height and id.
vec2 scraps(vec2 p, int kind, float fill, int s) {
  vec4 k0 = RAGS[kind];
  vec2 q = p * k0.x; ivec2 i = ivec2(floor(q)); vec2 fr = q - vec2(i); int n = cells(k0.x);
  vec2 best = vec2(0.), rag = .26 * k0.w * vec2(noise(p, 13., s + 5) + .7 * noise(p, 34., s + 7), noise(p, 13., s + 6) + .7 * noise(p, 34., s + 8));
  for (int b = -1; b <= 1; b++) for (int a = -1; a <= 1; a++) {
    ivec2 c = i + ivec2(a, b);
    vec2 k = rnd(c, n, s + 1);
    if (k.x > fill) continue;
    vec2 o = (fr - vec2(a, b) - rnd(c, n, s)) / k0.x + rag, t = rnd(c, n, s + 2) * 2. - 1.;
    t /= length(t) + 1e-4;
    vec2 u = vec2(dot(o, t), dot(o, vec2(-t.y, t.x))), size = vec2(mix(k0.y, k0.z, k.y * k.y), k0.w * mix(.35, 1., fract(k.y * 7.3)));
    u.x += .5 * (fract(k.y * 5.1) - .5) * u.y;
    vec2 e = abs(u) / size;
    e.x += .22 * e.y * (fract(k.x * 23.) - .5);
    if (max(e.x, e.y) > 1.) continue;
    float roll = fract(k.x * 57.);                    // some lie flat, others have kept the curve of the tube
    float h = .008 + size.y * (.10 + .5 * roll * roll) * (roll > .5 ? e.y * e.y : .7 * (1. - e.y * e.y)) + .010 * fract(k.y * 31.);
    if (h > best.x) best = vec2(h, fract(k.x * 91.7 + k.y * 37.1));
  }
  return best;
}

const vec4 PORES[3] = vec4[3](vec4(19., .10, .10, .36), vec4(5., .035, .06, .22), vec4(1.25, .06, .04, .13));
float pores(vec2 p) {
  vec2 q = p + .05 * vec2(noise(p, 7., 61), noise(p, 7., 62));
  float deep = 0.;
  for (int i = 0; i < SORTS(3); i++) deep += (i < 1 ? 1. : i < 2 ? 1.2 : .7) * lumps(q, PORES[i].x, PORES[i].y, PORES[i].z, PORES[i].w, 60 + 4 * i).x;
  return deep;
}
float skin(vec2 p) { return .0040 * fbm(p, 5., 5, 46); }

const vec4 LOOSE[3] = vec4[3](vec4(17., .7, .15, .5), vec4(38., .8, .2, .5), vec4(9., .34, .10, .40)); // sand, and crumbs of snow

void ground(vec2 p, inout Spot o) {
  float clean = swept(p);
  Brick b = brick(p);
  vec2 lean = rnd(b.id, 0, 54) - .5;
  float top = .022 * (b.r.x - .5) + dot(b.at, lean) * .020 + .012 * fbm(p, .75, 3, 55) - .075 * (1. - clean);
  float flake = smoothstep(.10, .30, fbm(p, 2.5, 3, 57) + .5 * exp(-max(b.edge, 0.) * 9.) - .14);
  top -= .012 * flake * smoothstep(0., .10, b.edge) + .030 * exp(-max(b.edge, 0.) * 11.);
  float split = dot(b.at, normalize(rnd(b.id, 0, 56) - .5)) + .10 * noise(p, 1.5, 59) + .03 * noise(p, 7., 65);
  float broken = step(.80, rnd(b.id, 0, 67).x) * (1. - smoothstep(.004, .018, abs(split)));
  float gap = max(1. - smoothstep(-.026, .020, b.edge), .8 * broken);
  float bed = mix(-.125, -.040, clean) + .014 * fbm(p, 4., 3, 58);
  o.seam = gap;
  if (uFine > .5) top += skin(p) - .75 * pores(p) + .003 * noise(p, 44., 47);
  float snow = drift(p, b, clean), crumbs = 0.;
  for (int i = 0; i < SORTS((snow > -.25 ? 3 : 2)); i++) {
    float h = lumps(p, LOOSE[i].x, LOOSE[i].y, LOOSE[i].z, LOOSE[i].w, 70 + 4 * i).x;
    if (i < 2) bed += .7 * h; else crumbs = h;
  }
  o.h = mix(top, bed, gap);
  // Trodden and frozen again: it breaks off steeply where it ends, and crumbs of it lie about.
  float thick = smoothstep(-.02, .12, snow) * (.055 + .040 * smoothstep(0., .8, snow));
  if (thick > .004) {
    float foot = prints(p);
    thick *= (1. + .35 * noise(p, 2., 26) + .22 * noise(p, 7., 27)) * (1. - .62 * foot);
    float level = mix(o.h, -.075, .55) + thick + (uFine > .5 ? .0070 * fbm(p, 8., 4, 28) * (1. - .6 * foot) + .5 * crumbs * (1. - foot) : 0.);
    if (level > o.h) { o.h = level; o.bit = 2. + .98 * min(thick * 10., 1.); }
  } else if (crumbs > .012 && snow > -.25) { o.h += .8 * crumbs; o.bit = 2.6; }
  if (uFine < .5) return;
  float fill = litter(p, clean);
  for (int i = 0; i < SORTS(3); i++) {
    vec2 s = scraps(p + float(i) * .37, i, vec3(.90, .34, 1.1)[i] * fill, 92 + 12 * i);
    if (s.x > 0.) { o.h += s.x; o.bit = 1. + .98 * s.y; }
  }
}

// Chalk only takes where it touches: not in the pores, hardly in the joints, and thinner at the edges.
void dig(vec2 p, float q, vec2 way, float depth, float press, float bank, float heap, inout Spot o) {
  if (q > 2.1) return;
  q += .26 * noise(p, 23., 150) + .16 * noise(p, 60., 151);
  if (q > 1.6 || uFine < .5) return;
  float drag = gn(vec2(way.x * 46., way.y * 1.3), 0, 152);
  float tooth = .8 * noise(p, 34., 154) + .9 * noise(p, 75., 155);
  float again = smoothstep(1., 1.4, depth / DEPTH);         // words are gone over until they show, joints and all
  float touch = .95 * (press - .38) + .42 * again + skin(p) * 130. - pores(p) * 80. + .42 * drag - .80 * q * q + mix(.62, .45, again) * tooth;
  float on = smoothstep(-.10, .62, touch) * (1. - mix(.45, .20, again) * o.seam);
  float dust = .16 * press * exp(-sq(max(q - .8, 0.) / .5)) * (.6 + .8 * tooth) * (1. - o.seam);
  o.cut = max(o.cut, clamp(max(on * .95, dust), 0., 1.));
  o.h += .0035 * on;
}
`,
  look: /* glsl */ `
#define PENUMBRA .14
vec4 look(vec2 p, Spot o, vec2 slope) {
  float n = fbm(p, .25, 3, 200), m = fbm(p, 1.75, 4, 210), s = fbm(p, 11., 4, 220);
  Brick b = brick(p);
  float clean = swept(p), snow = drift(p, b, clean);
  vec2 t = rnd(b.id, 0, 230);
  vec3 c = mix(vec3(.104, .134, .160), vec3(.186, .222, .245), t.x);
  c = mix(c, vec3(.176, .176, .170), .5 * smoothstep(.75, 1., t.y));
  c *= 1. + .26 * m + .32 * s + .16 * n;
  // feet have rubbed the middle pale, and dirt has stayed along the edges
  c *= mix(.72, 1.08, smoothstep(.0, .55, b.edge + .16 * m));
  c = mix(c, vec3(.235, .232, .215), (.08 + .10 * m) * (1. - .4 * clean));
  c *= 1. + .18 * (rnd(ivec2(floor(p * 130.)), cells(130.), 240).x - .5);
  c = mix(c, vec3(.080, .072, .064) * (1. + .5 * s), .92 * o.seam);
  // what has melted during the day has darkened the brick round it, and is freezing now
  float wet = smoothstep(-.46, -.08, snow + .12 * m) * (1. - .7 * clean);
  c *= mix(1., .52, wet);
  float rough = mix(.80 - .12 * smoothstep(.2, .7, b.edge), .50 + .20 * smoothstep(-.3, .3, s), wet);
  float id = fract(o.bit);
  if (o.bit >= 2.) {
    float deep = clamp(id * 1.02, 0., 1.);
    vec3 w = vec3(.72, .765, .84) * (1. + .05 * n + .12 * s);
    // grey where it has been trodden, with the brick showing through where it is thin
    w = mix(w, vec3(.40, .425, .47), .75 * smoothstep(-.15, .40, m + .35 * s) * (1. - .7 * deep));
    c = mix(c, w, smoothstep(.04, .50, deep));
    rough = .74;
  } else if (o.bit >= 1.) {
    // most show the red outside, some the pale inside, and a few are burnt
    c = mix(vec3(.30, .015, .015), vec3(.56, .040, .028), fract(id * 7.));
    c = mix(c, vec3(.46, .16, .12), step(.80, id) * .7);
    c = mix(c, vec3(.50, .42, .34), step(.90, id));
    c = mix(c, vec3(.075, .055, .048), step(.98, id));
    c *= 1. + .40 * s;
    rough = .80;
  }
  c = mix(c, vec3(.88, .87, .82), o.cut);
  return vec4(c, rough);
}
`,
};
