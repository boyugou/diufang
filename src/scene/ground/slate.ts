/** The top of an old stone table: blue-grey limestone, dressed with a chisel and since worn smooth. The lines are scratched. */
export const SLATE = {
  shape: /* glsl */ `
#define WANDER .55
#define WIDTH .050
#define DEPTH .010
#define WORDS_DEPTH .016

// 1 where hands and sleeves have polished the stone, 0 where it is as the mason left it
float worn(vec2 p) {
  if (uPeriod > 0.) return 0.;
  vec2 e = abs(p) - vec2(5.2, 3.4);
  return 1. - smoothstep(-1.2, 2.2, max(e.x, e.y) + 1.5 * fbm(p, .5, 3, 40));
}
const vec4 PITS[2] = vec4[2](vec4(14., .22, .08, .36), vec4(3., .13, .03, .16));
float pits(vec2 p) {
  vec2 w = .045 * vec2(noise(p, 7., 66), noise(p, 7., 67)) + .02 * vec2(noise(p, 21., 68), noise(p, 21., 69));
  float many = smoothstep(-.25, .35, noise(p, .75, 65));          // they come in swarms
  float deep = 0.;
  for (int i = 0; i < SORTS(2); i++) deep = max(deep, (i < 1 ? 1. : 1.1) * lumps(p + (i < 1 ? 1. : 1.6) * w, PITS[i].x, PITS[i].y * many, PITS[i].z, PITS[i].w, 60 + 4 * i).x);
  return deep;
}
// Crusts of lichen where nobody rubs them off: how thick, and which kind.
vec2 lichen(vec2 p, float w) {
  vec2 q = p + .16 * vec2(noise(p, 2.5, 90), noise(p, 2.5, 91)) + .05 * vec2(noise(p, 9., 92), noise(p, 9., 93));
  vec2 l = vec2(0.);
  for (int i = 0; i < SORTS(2); i++) {
    vec2 a = lumps(q, i < 1 ? 1.25 : 3., i < 1 ? .34 : .22, .08, i < 1 ? .40 : .34, 94 + 3 * i);
    if (a.x >= l.x) l = a;
  }
  return vec2(l.x * smoothstep(.1, .7, 1. - w) * (1. - titled(p)) * smoothstep(-.15, .2, fbm(p, .5, 2, 100)), l.y);
}
// Rows of fine cuts from the mason's chisel, all leaning the same way.
float dressing(vec2 p) {
  vec2 q = vec2(p.x * .82 + p.y * .57, p.y * .82 - p.x * .57) + .035 * vec2(noise(p, 1.5, 70), noise(p, 1.5, 71));
  float row = q.x * .55 + .10 * gn(q * vec2(.3, 1.6), 0, 73);
  float bite = gn(vec2(q.y * 13. + 3.7 * floor(row), q.x * 1.7), 0, 72);
  float ends = smoothstep(0., .10, fract(row)) * smoothstep(1., .90, fract(row));
  return smoothstep(-.18, .42, bite) * mix(.55, 1., ends) * (.75 + .5 * noise(p, 1., 74));
}
// Thin threads of calcite, where the stone cracked and healed long ago.
float veins(vec2 p) {
  if (uPeriod > 0.) return 0.;
  vec2 q = p + .5 * vec2(fbm(p, .5, 4, 76), fbm(p, .5, 4, 78)) + .008 * noise(p, 12., 79);
  float a = dot(q, vec2(.42, .91)) - 1.9, b = dot(q, vec2(-.63, .78)) + 4.3, c = dot(q, vec2(.87, .49)) + 6.1;
  float w = .010 + .012 * max(noise(p, .9, 80), 0.);
  float fade = smoothstep(-.20, .20, noise(p, .5, 81)) * (1. - bare(p)) * (1. - titled(p));
  return fade * max(max(1. - smoothstep(w * .4, w, abs(a)), .7 * (1. - smoothstep(w * .3, w * .8, abs(b)))), .8 * (1. - smoothstep(w * .3, w * .8, abs(c))));
}

void ground(vec2 p, inout Spot o) {
  float w = worn(p);
  o.h += .012 * fbm(p, .5, 3, 20);
  if (uFine < .5) return;
  o.h -= .0105 * dressing(p) * mix(1., .10, w);
  o.h += .0034 * fbm(p, 6., 4, 46) * mix(1.5, .55, w);
  o.h += .0012 * fbm(p, 40., 3, 49);
  o.h -= pits(p) * mix(.8, .5, w);
  float crust = lichen(p, w).x;
  if (crust > .004) o.h += .006 + .010 * noise(p, 26., 103);
}

// A sharp stone drawn over it a few times: a sheaf of pale hairs, none quite on top of another.
void dig(vec2 p, float q, vec2 way, float depth, float press, float bank, float heap, inout Spot o) {
  if (q > 1.3 || uFine < .5) return;
  float again = smoothstep(1., 1.5, depth / DEPTH);         // words are gone over more often than lines
  float touch = .62 * (press - .35) + .55 * again - .95 * q * q + .22 * noise(p, 40., 154) + .16 * noise(p, 9., 155) - pits(p) * 25.;
  float on = 0.;
  float texel = uRect.z / unit;
  int looks = texel > .006 ? 4 : 1;                         // one is not enough where the hairs are finer than a texel
  for (int i = 0; i < looks; i++) {
    float x = way.x + texel * ((float(i) + .5) / float(looks) - .5);
    float hair = gn(vec2(x * 105., way.y * .55), 0, 152), fine = gn(vec2(x * 260., way.y * 1.1), 0, 153);
    on += smoothstep(.02, .55, touch + 1.15 * hair + .45 * fine) / float(looks);
  }
  on *= 1. - smoothstep(1., 1.3, q);
  o.cut = max(o.cut, on);
  o.h -= depth * on * (.4 + .6 * (1. - min(q * q, 1.)));
}
`,
  look: /* glsl */ `
#define PENUMBRA .30
vec4 look(vec2 p, Spot o, vec2 slope) {
  float n = fbm(p, .25, 4, 200), m = fbm(p, 1.25, 5, 210), s = fbm(p, 9., 4, 220);
  float w = worn(p);
  vec3 c = mix(vec3(.112, .124, .129), vec3(.188, .200, .201), smoothstep(-.42, .42, .8 * n + .7 * m));
  c *= (1. + .30 * s) * mix(1.12, .86, w);
  // darker clots and paler fragments, as in any limestone
  vec2 f = lumps(p, 3., .5, .06, .30, 226) ;
  if (f.x > 0.) c *= mix(.80, 1.24, f.y) ;
  c = mix(c, vec3(.42, .435, .43), .75 * veins(p));
  float raw = (1. - w) * dressing(p);
  c = mix(c, c * 1.4 + vec3(.020, .019, .015), .6 * raw);                        // bruised where the chisel struck
  c = mix(c, vec3(.190, .165, .120), .30 * smoothstep(.10, .45, fbm(p, .5, 4, 240) + .25 * m) * (1. - .6 * w));
  c *= 1. + .14 * (rnd(ivec2(floor(p * 120.)), cells(120.), 250).x - .5);
  float hole = smoothstep(.002, .012, pits(p));
  c = mix(c, mix(c * .55, vec3(.230, .208, .165), .4), .75 * hole);                // shade and dust in the pits
  vec2 l = lichen(p, w);
  if (l.x > 0.) {
    vec3 grey = mix(vec3(.300, .330, .290), vec3(.440, .470, .410), smoothstep(.10, .0, l.x));
    vec3 kind = l.y < .78 ? grey : mix(vec3(.430, .290, .070), vec3(.540, .400, .140), smoothstep(.06, .0, l.x));
    c = mix(c, kind * (1. + .5 * s), .85 * smoothstep(.0, .014, l.x + .010 * s));
  }
  float rough = mix(.78, .46 + .16 * m, w) + .25 * hole;
  c = mix(c, vec3(.66, .67, .645), .92 * o.cut);
  return vec4(c, mix(rough, .92, o.cut));
}
`,
};
