/** Settled snow on a cold morning, about as deep as a finger is wide. */
export const SNOW = {
  shape: /* glsl */ `
#define WANDER 1.
#define WIDTH .104
#define DEPTH .112
#define WORDS_DEPTH .15

const vec4 LOOSE[3] = vec4[3](vec4(6., .55, .10, .42), vec4(44., .60, .15, .50), vec4(14., .035, .10, .32));

void ground(vec2 p, inout Spot o) {
  float clean = bare(p);
  o.h += .075 * fbm(p, .25, 3, 20) * (1. - .7 * clean);
  o.h += .020 * fbm(p, 1.25, 3, 24) * (1. - .4 * clean);
  // low ripples the wind has left, lying across it
  vec2 w = p + .5 * vec2(noise(p, .5, 30), noise(p, .5, 31));
  o.h += .010 * gn(vec2(w.x * .75 + w.y * .25, w.y * 2.25 - w.x * .75), cells(.25), 33) * (1. - .8 * clean) * step(uPeriod, 0.);
  // where a clump has dropped from the branches the snow is dented and lies in crumbs
  float fell = smoothstep(.30, .52, fbm(p, .75, 3, 100) + .10 * noise(p, 5., 104)) * (1. - clean);
  o.h -= .034 * fell * (1. + .8 * noise(p, 3., 105));
  if (uFine < .5) return;
  o.h += .0090 * fbm(p, 6., 4, 46) + .0030 * fbm(p, 30., 3, 47);
  vec3 high = vec3(.8 * fell, .22, .8);
  for (int i = 0; i < SORTS(3); i++) o.h += high[i] * lumps(p, LOOSE[i].x, LOOSE[i].y, LOOSE[i].z, LOOSE[i].w, i < 1 ? 107 : 126 + 4 * i).x;
}

const vec4 CRUMBS[4] = vec4[4](vec4(10., .36, .14, .42), vec4(27., .8, .2, .5), vec4(6.5, .75, .14, .46), vec4(15., .7, .15, .45));

void dig(vec2 p, float q, vec2 way, float depth, float press, float bank, float heap, inout Spot o) {
  if (q > 3.2 && heap < .012) return;
  float ragged = noise(p, 13., 150), lump = noise(p, 5., 151), crumb = noise(p, 31., 153);
  q += (.10 * ragged + .10 * lump + .07 * crumb * uFine) * min(DEPTH / depth, 1.) * smoothstep(.3, .9, q);
  float inside = 1. - smoothstep(.36, 1.22, q);
  float thrown = max(.8 * bank * smoothstep(-.10, .35, lump + .10) * exp(-sq((q - 1.6) / .55)), heap) * step(1., q) * press;
  float fallen = 0., beside = 0.;                           // crumbs, on the floor of the cut and beside it
  for (int i = inside > 0. ? 0 : 2; i < SORTS((thrown < .02 ? 2 : 4)); i++) {
    float h = lumps(p, CRUMBS[i].x, CRUMBS[i].y, CRUMBS[i].z, CRUMBS[i].w, i < 2 ? 155 + 2 * i : 154 + 3 * i).x;
    if (i < 2) fallen += h * (i < 1 ? .9 : .6); else beside = max(beside, h);
  }
  if (inside > 0.) {
    float bed = -depth * (.55 + .45 * press) + .012 * ragged + .006 * crumb + fallen;
    o.h = mix(o.h, bed, inside);
  }
  // the lip sinks in a little all along
  o.h -= .16 * depth * exp(-sq((q - 1.1) / .42)) * press * step(.6, q) * (1. - inside);
  o.cut = max(o.cut, inside);
  if (thrown < .02) return;
  float pile = thrown * .034 * (.8 + .8 * lump + .4 * ragged) + smoothstep(.10, .6, thrown + .2 * ragged) * beside;
  o.h += pile * smoothstep(1.1, 1.35, q);
}
`,
  look: /* glsl */ `
#define PENUMBRA .30
vec4 look(vec2 p, Spot o, vec2 slope) {
  float n = fbm(p, .25, 3, 200), s = fbm(p, 14., 3, 220);
  vec3 c = vec3(.865, .885, .915) * (1. + .035 * n + .05 * s);
  c = mix(c, vec3(.70, .80, .93), .55 * o.cut);
  // specks of bark and dust that have come down with it
  c = mix(c, vec3(.24, .20, .17), .7 * smoothstep(.0, .002, lumps(p, 14., .008, .06, .20, 240).x));
  return vec4(c, .78);
}
`,
};
