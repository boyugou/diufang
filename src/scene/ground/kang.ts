/**
 * The top of an old low table: two boards of elm, lacquered brownish red long ago and since worn down to
 * the wood wherever sleeves and bowls have rubbed. The lines are chalk. Around it, on the tile that repeats,
 * lies the mat of the kang, woven from split reed.
 */
export const KANG = {
  shape: /* glsl */ `
#define WANDER .55
#define WIDTH .047
#define DEPTH .0010
#define WORDS_DEPTH .0016

// ---- the table
const float SEAM = 4.28;      // where the two boards meet, clear of every board and of the title
// How the year rings run through the wood: 0 soft, 1 hard.
float rings(vec2 p, out float fibre) {
  bool near_ = p.y > SEAM;
  vec2 c = near_ ? vec2(11., 9.6) : vec2(-13., -1.7);
  vec2 q = p + vec2(0., .16 * noise(vec2(p.x * .35, p.y), .55, 20) + .035 * noise(vec2(p.x * .3, p.y), 2.6, 21));
  float r = length((q - c) * vec2(.085, 1.)) * (near_ ? 4.6 : 3.7);
  r += .55 * noise(vec2(p.x * .22, p.y * .6), .7, 22);
  float g = fract(r);
  fibre = gn(vec2(p.x * 1.1, p.y * 34.), 0, 23) + .6 * gn(vec2(p.x * 2.7, p.y * 76.), 0, 24);
  return smoothstep(.12, .86, g) * (1. - smoothstep(.90, 1., g)) * (.72 + .28 * rnd(ivec2(int(floor(r)), near_ ? 1 : 0), 0, 25).x);
}
// Round places where bowls have stood for years.
float bowls(vec2 p) {
  const vec3 AT[5] = vec3[5](vec3(-6.9, .6, 1.25), vec3(6.8, 1.9, 1.35), vec3(-5.0, 7.4, 1.2), vec3(4.7, 7.6, 1.3), vec3(3.2, -4.9, 1.0));
  float k = 0.;
  for (int i = 0; i < 5; i++) k = max(k, 1. - length((p - AT[i].xy) * vec2(.9, 1.)) / AT[i].z);
  return k;
}
// How much of the lacquer is left: 1 as it was, 0 bare wood. In between it is rubbed thin.
float lacquer(vec2 p) {
  float play = bare(p), quiet = max(play, titled(p));
  vec2 s = vec2(p.x * .45, p.y * 1.25);                       // everything is wiped along the boards
  float broad = fbm(s, .38, 3, 30), fine = fbm(s, 2.1, 4, 34);
  float gone = .62 * broad + .50 * fine + (.55 + .5 * fine) * smoothstep(-.2, .8, bowls(p) + .5 * fine) * (1. - quiet) - .30;
  gone += .50 * exp(-abs(p.y - SEAM) * 5.);
  gone = mix(gone, .13 + .13 * broad + .09 * fine, play);    // where people play it has gone evenly
  return 1. - smoothstep(-.12, .36, gone);
}
// Hairlines from knives, bowls and grit, running every way.
float scratches(vec2 p) {
  float k = 0.;
  for (int i = 0; i < 3 * int(uFine); i++) {
    float a = i == 0 ? .10 : i == 1 ? -.62 : 1.05;
    vec2 q = mat2(cos(a), sin(a), -sin(a), cos(a)) * p + float(i) * 7.3;
    q.y += .05 * sin(q.x * .7 + float(i));
    float deep = gn(vec2(q.x * .55, q.y * 41.), 0, 40 + i) + .30 * gn(vec2(q.x * .8, q.y * 110.), 0, 44 + i);
    k = max(k, smoothstep(.60, .80, deep + .22 * noise(q, .55, 47 + i)) * (i == 0 ? 1. : .75));
  }
  return k * (1. - .7 * titled(p));
}
// The white bloom that a hot mug leaves on lacquer.
float mugs(vec2 p) {
  const vec2 AT[3] = vec2[3](vec2(6.85, -3.15), vec2(-6.95, 5.95), vec2(-6.45, 6.55));
  float k = 0.;
  for (int i = 0; i < 3; i++) {
    vec2 q = p - AT[i];
    float r = length(q) - .73, turn = atan(q.y, q.x);
    float band = smoothstep(.050, .018, abs(r + .010 * sin(turn * 3. + float(i))));
    k = max(k, band * smoothstep(-.35, .30, sin(turn + 2.1 * float(i)) + .7 * noise(p, 2.4, 50 + i)));
  }
  return k;
}
float seam(vec2 p) { return abs(p.y - SEAM - .012 * noise(vec2(p.x, 0.), 1.3, 55) - .004 * noise(vec2(p.x, 0.), 9., 56)); }

// ---- the mat
const float STRIP = .15;      // width of a strip of reed: eighty to a tile
// Over two, under two, and one further along in each row. That the step turns round every ten makes the herringbone.
bool lies(ivec2 c) {
  int m = ((c.y % 20) + 20) % 20;
  return ((c.x + abs(m - 10)) % 4 + 4) % 4 < 2;
}
struct Reed {
  bool along;                 // it runs along x
  vec2 at;                    // place across it, 0 to 1, and along it
  float end;                  // how far it is to where it goes under another
  vec2 r;
};
Reed reed(vec2 p) {
  vec2 g = p / STRIP; ivec2 c = ivec2(floor(g)); vec2 f = g - vec2(c);
  Reed k;
  k.along = lies(c);
  ivec2 on = k.along ? ivec2(1, 0) : ivec2(0, 1);
  float t = k.along ? f.x : f.y;
  k.at = k.along ? vec2(f.y, p.x) : vec2(f.x, p.y);
  k.end = min(lies(c - on) == k.along ? 1. : t, lies(c + on) == k.along ? 1. : 1. - t);
  k.r = rnd(k.along ? ivec2(c.y, 7) : ivec2(c.x, 8), int(uPeriod / STRIP + .5), 60);
  return k;
}

void ground(vec2 p, inout Spot o) {
  if (uFine < .5) return;
  if (uPeriod > 0.) {
    Reed k = reed(p);
    float across = abs(k.at.x - .5) * 2.;
    float under_ = smoothstep(0., .42, k.end);
    o.h += .0125 * under_ * (1. - .55 * pow(across, 3.)) + .003 * (k.r.x - .5);
    o.h += .0007 * gn(vec2(k.at.x * 9., k.at.y * 1.0 + k.r.y * 40.), 0, 62) + .010 * noise(p, .5, 63);
    o.seam = max(smoothstep(.86, 1., across), 1. - smoothstep(0., .16, k.end));
    return;
  }
  float fibre, hard = rings(p, fibre), left = lacquer(p);
  o.h += .010 * fbm(p, .3, 2, 26);                                                  // boards never stay flat
  o.h += (1. - left) * (.0016 * hard + .0007 * fibre) + .0005 * left * (hard + fibre * .4);
  o.h += .0026 * smoothstep(.02, .55, left) + .0002 * fbm(p, 16., 3, 27);
  o.h -= .0005 * scratches(p);
  float gap = seam(p);
  o.seam = (1. - smoothstep(.004, .016, gap)) * (.55 + .45 * smoothstep(-.3, .2, noise(vec2(p.x, 0.), 1.7, 57)));
  o.h -= .018 * o.seam + .004 * exp(-gap * 16.);
}

// Chalk catches where the wood stands up and skips over the rest. Lines leave a thin film there too, or they would be lost in the shade.
void dig(vec2 p, float q, vec2 way, float depth, float press, float bank, float heap, inout Spot o) {
  if (q > 1.4 || uFine < .5) return;
  float again = smoothstep(1., 1.5, depth / DEPTH);         // words are gone over more often than lines
  float streak = gn(vec2(way.x * 62., way.y * .9), 0, 150) + .5 * gn(vec2(way.x * 130., way.y * 2.2), 0, 151);
  float tooth = .50 * noise(p, 58., 152) + .34 * noise(p, 21., 153) + .34 * gn(vec2(p.x * 7., p.y * 54.), 0, 154);
  float body = 1. - smoothstep(.62, 1.10, q + .22 * noise(p, 17., 155) + .14 * noise(p, 46., 156));
  float on = body * mix(.32 * (1. - again), 1., smoothstep(-.50, .42, tooth + .55 * streak + 1.0 * (press - .74) + .30 * again));
  // what crumbles off lies close beside it, here and there
  float dust = .26 * smoothstep(1.36, .9, q) * smoothstep(.05, .60, noise(p, 3.1, 157) + .9 * tooth) * step(.0, bank);
  o.cut = max(o.cut, clamp(on + dust * (1. - on), 0., 1.));
  o.h += .0009 * on * (.7 + .8 * tooth);
}
`,
  look: /* glsl */ `
#define PENUMBRA .30
vec4 look(vec2 p, Spot o, vec2 slope) {
  if (uPeriod > 0.) {
    Reed k = reed(p);
    float fibre = gn(vec2(k.at.x * 11., k.at.y * .7 + k.r.y * 40.), 0, 200), blotch = fbm(p, .5, 3, 201);
    vec3 c = mix(vec3(.310, .193, .083), vec3(.470, .334, .171), clamp(k.r.x + .5 * blotch, 0., 1.));
    c = mix(c, vec3(.226, .130, .057), .55 * step(.88, k.r.y));                       // some are from an older bed of reeds
    c *= 1. + .20 * fibre + .10 * (k.along ? 1. : -1.);
    float node = abs(fract(k.at.y / 3. + k.r.y) - .5) * 3.;                          // the knots of the reed
    c *= 1. - .30 * (1. - smoothstep(.012, .035, node)) - .10 * (1. - smoothstep(.0, .22, node));
    c = mix(c, vec3(.063, .036, .019), .85 * o.seam);
    return vec4(c, .46 + .10 * fibre + .35 * o.seam);
  }
  float fibre, hard = rings(p, fibre), left = lacquer(p), play = bare(p);
  float n = fbm(p, .22, 3, 210), m = fbm(vec2(p.x * .5, p.y), 1.6, 4, 212);
  vec3 wood = mix(vec3(.222, .168, .114), vec3(.135, .092, .058), hard) * (1. + .20 * fibre + .20 * m);
  wood = mix(wood, wood * vec3(.62, .58, .55), .5 * smoothstep(.1, .5, fbm(p, .8, 4, 214)) * (1. - play));    // sweat and soot
  vec3 red = mix(vec3(.061, .022, .019), vec3(.105, .040, .032), smoothstep(-.4, .45, n + .5 * m)) * (1. + .10 * fibre - .16 * hard);
  vec3 thin = wood * vec3(.80, .62, .56);
  vec3 c = mix(wood, thin, smoothstep(.0, .30, left));
  c = mix(c, red, smoothstep(.28, .92, left));
  float rim = smoothstep(.0, .10, left) * (1. - smoothstep(.10, .26, left));
  c *= 1. - .24 * rim * (1. - play);                                                // dirt along the edge of the lacquer
  float s = scratches(p);
  c = mix(c, mix(wood, c * 1.4, .5), .28 * s);
  c = mix(c, vec3(.36, .29, .23), .34 * mugs(p));
  // what a sleeve leaves of all the boards that were drawn here before
  float old = smoothstep(-.35, .55, fbm(vec2(p.x * .5, p.y * 1.3), .9, 4, 216)) * play;
  c = mix(c, vec3(.55, .50, .44), .085 * old * (.6 + .8 * smoothstep(-.3, .4, fibre)));
  c = mix(c, vec3(.022, .014, .010), .92 * o.seam);
  float rough = mix(.60, .34 + .10 * m, smoothstep(.10, .8, left)) + .10 * play + .12 * s;
  c = mix(c, vec3(.84, .83, .78), .93 * o.cut);
  return vec4(c, mix(rough, .95, max(o.cut, o.seam)));
}
`,
};
