import * as THREE from 'three';
import { MOODS } from '../env/moods';
import { ground } from '../ground/view';
import { AHEAD, NEAR, TILE } from '../ground/painter';
import { GRAIN_SIDE } from '../ground/grain';
import { GLSL_NOISE, type Kit, type Part } from './kit';
import { yard, YARD } from './yard';

/**
 * The row of hollows that the water from the roof has worn into the stone. Everything that has to do with it knows
 * from these where each of them is, how large it is, and when the next drop strikes it.
 */
export const EAVES = /* glsl */ `
const float APART = 2.3;                                       // as wide as a tile of the roof
// where along the row it is, how far out of line, and how large; no two tiles are the same
float spout(float i) { return (i + .5)*APART + 1.05*(hash1(i*7.31 + 2.7) - .5); }
float aside(float i) { return .22*(hash1(i*2.93 + 5.5) - .5); }
float bowl(float i) { float h = hash1(i*3.17 + 9.1); return mix(.17, .46, h*(.35 + .65*h)); }
// x: seconds from one drop to the next, y: how far into that time it is; the drops do not keep it to the letter
vec2 beat(float i) { return vec2(mix(.42, 1.05, pow(hash1(i*5.13 + 1.9), 1.6)), hash1(i*11.7 + 4.3)*9.); }
float late(float i, float n) { return .34*hash2(vec2(i*3.7, mod(n, 977.))); }
// seconds since the last drop struck
float struck(float i, float time) {
  vec2 b = beat(i); float t = time/b.x + b.y, n = floor(t), k = t - n, was = late(i, n);
  return (k < was ? k + 1. - late(i, n - 1.) : k - was)*b.x;
}
`;

const VERTEX = /* glsl */ `
varying vec2 vGround, vAt;
void main() {
  vAt = vec2(position.x, -position.z);
  vec4 world = modelMatrix*vec4(position, 1.), at = viewMatrix*world;
  vGround = world.xz;
  // The ground is not quite flat: win the depth test against its bumps.
  vec4 nearer = projectionMatrix*vec4(at.xyz*(1. - .12/length(at.xyz)), 1.);
  gl_Position = projectionMatrix*at; gl_Position.z = nearer.z/nearer.w*gl_Position.w;
}
`;

const FRAGMENT = /* glsl */ `
varying vec2 vGround, vAt;               // on the ground; and along the eaves and out from under them
uniform sampler2D gNearA, gNearR, gFarA, gFarR, gGrain, uYard;
uniform vec3 gHaze, gAirAt;
uniform vec4 gForm;
uniform vec3 uAbove, uBelow, uOpen, uSun, uFrom;
uniform float uTime, uAside;
${GLSL_NOISE}
${EAVES}

/** The yard as it looks from \`at\` in direction \`d\`; \`soft\` is how much rough stone spreads it, across and up. */
vec3 mirrored(vec2 at, vec3 d, vec2 soft) {
  float k = (${YARD.away}. - at.y)/max(-d.z, .05);
  vec2 hit = vec2(at.x + d.x*k - uAside, max(d.y, .0)*k);
  vec2 uv = vec2((hit.x - ${YARD.left.toFixed(1)})/${(YARD.right - YARD.left).toFixed(1)}, hit.y/(hit.y + ${YARD.bend}.));
  vec2 dx = clamp(dFdx(uv), -.02, .02), dy = clamp(dFdy(uv), -.02, .02);
  vec3 c = textureGrad(uYard, uv, dx + vec2(soft.x, 0.), dy + vec2(0., soft.y)).rgb*2.3;
  return mix(vec3(.05, .05, .048), c, smoothstep(-.10, .15, -d.z));       // and behind us is the dark of the house
}

/** The slope of the rings where the rain strikes standing water, now here and now there. */
vec2 rings(vec2 p, float size, float pace, float seed) {
  vec2 q = p/size + seed*vec2(.37, .71), c = floor(q), h = hash22(c + seed);
  float t = uTime*pace*(.7 + .6*h.x) + h.y*7., n = floor(t), k = t - n;
  vec2 d = (q - c - .5 - (hash22(c + seed + 13.7*mod(n, 311.)) - .5)*.40)*size;
  float r = length(d), x = r - k*.46*size;
  return d/max(r, .02)*sin(x*44.)*exp(-x*x*110.)*(1. - k)*(1. - k)*smoothstep(0., .05, k)*step(hash1(h.x*91. + mod(n, 311.)), .8);
}

/** Spots where single drops have splashed on dry stone, fewer and fewer away from the wet. */
float spots(vec2 p, float size, float many, float seed, float rough) {
  vec2 q = p/size, c = floor(q), h = hash22(c + seed), j = hash22(c.yx + seed*1.7);
  float r = .09 + .22*h.y*h.y, near_ = smoothstep(-.82, -.20, (c.y + .5)*size);
  return step(h.x, many*near_)*(1. - smoothstep(r*.72, r*1.08, length(q - c - .36 - .28*j)*rough));
}

void main() {
  vec2 px = fwidth(vGround); float pixel = max(px.x, px.y);
  // the ground as it is painted, see view.ts, and its relief once more as the water smooths it
  vec4 a, r; vec2 calm;
  {
    vec2 dx = dFdx(vGround), dy = dFdy(vGround), at = vGround - vec2(0., ${AHEAD});
    float k = 1. - smoothstep(${NEAR - 1}., ${NEAR - 0.1}, max(abs(at.x), abs(at.y)));
    if (k > 0.) {
      vec2 uv = at/${2 * NEAR}. + .5, u = dx/${2 * NEAR}., v = dy/${2 * NEAR}.;
      a = textureGrad(gNearA, uv, u, v); r = textureGrad(gNearR, uv, u, v);
      #ifndef COARSE
      calm = textureLod(gNearR, uv, 3.5).xy;
      #endif
    }
    if (k < 1.) {
      vec2 uv = vGround/${TILE}., u = dx/${TILE}., v = dy/${TILE}.;
      vec4 a1 = textureGrad(gFarA, uv, u, v), r1 = textureGrad(gFarR, uv, u, v);
      a = k > 0. ? mix(a1, a, k) : a1; r = k > 0. ? mix(r1, r, k) : r1;
      #ifndef COARSE
      vec2 calm1 = textureLod(gFarR, uv, 3.).xy;
      calm = k > 0. ? mix(calm1, calm, k) : calm1;
      #endif
    }
  }
  float broad = texture2D(gGrain, vGround*.0043 + .13, 1.).b - .5, mid = texture2D(gGrain, vGround*.0127, 2.).b - .5, small = texture2D(gGrain, vGround*.083, 1.).b - .5;
  #ifdef COARSE
  // a small picture shows no grain, and the relief that is there already is smooth enough
  vec4 fine = vec4(.5); calm = mix(vec2(.5), r.xy, .6);
  #else
  vec4 fine = texture2D(gGrain, vGround/${GRAIN_SIDE}.);
  #endif

  // The hollows. The stone around each is worn down towards it, and it is full to the brim.
  float beyond = vAt.y;
  vec2 wave = vec2(0.), out_ = vec2(0., 1.);
  float inside = 0., bank = 0., deep = 0., rim = -9., off = 9.;
  float clear_ = 1. - smoothstep(.022, .075, pixel);
  if (beyond < 3.) for (int n = 0; n < 2; n++) {
    float i = floor(vAt.x/APART - .5) + float(n);
    vec2 h = vec2(vAt.x - spout(i), beyond - aside(i));
    float size = bowl(i), d = length(h), away = length(h*vec2(mix(.82, 1.05, hash1(i*1.37)), 1.06)) + .16*mid;
    vec2 to = h/max(d, .03);
    if (d < off) { off = d; out_ = to; }
    float in_ = 1. - smoothstep(size - .02, size + .015, away);
    inside = max(inside, in_);
    rim = max(rim, size + .17 - away);
    bank = max(bank, exp(-sq((away - size - .07)/(.05 + .10*size))));
    deep = max(deep, in_*smoothstep(size, .15*size, away));
    float since = struck(i, uTime), x = d - since*2.1;
    wave += vec2(to.x, -to.y)*(.35 + size)*sin(x*34.)*exp(-x*x*60. - since*2.6)*smoothstep(0., .04, since);
  }

  // The stone has drawn the wet in under the roof, here more and there less, and drops have splashed still further. But none
  // of it lies on a point of the board: on the largest, the first of them are .94 from here.
  float ragged = 1.2*mid + .4*broad + .16*small;
  float edge = max(beyond + .34, .54 - off) + (ragged > 0. ? ragged*smoothstep(-.95, -.50, beyond) : ragged);
  edge = max(edge, rim + .2*small);
  #ifdef WHOLE
  float soaked = 1.;
  #else
  float soaked = smoothstep(-.05, .09, edge);
  if (soaked < 1.) {
    float rough = 1. + 1.6*small + 1.4*(fine.b - .5);
    soaked = max(soaked, .8*max(spots(vAt, .31, .5, 5., rough), spots(vAt, .13, .34, 9., rough)));
  }
  if (soaked <= 0.) discard;
  #endif
  float film = max(smoothstep(.10, .55, edge), max(inside, .7*bank));

  // water stands where the stone is low, and most of all where all the drops come down
  float gully = smoothstep(-.35, .15, beyond)*(1. - smoothstep(.9, 3.2, beyond));
  float level = 1.9*broad + 1.5*mid + .25*small + .5*(1. - r.b) - .06 + .42*gully;
  float pool = max(smoothstep(.0, .13, level)*film*(1. - bank), inside);

  // and the rings of the rain
  if (clear_ > 0. && pool > 0.) {
    wave += .42*(rings(vGround, 1.7, .62, 3.) + rings(vGround.yx, 1.23, .55, 11.));
    #ifndef PLAIN
    wave += .42*rings(vGround + .4, .9, .7, 23.);
    #endif
  }

  vec2 lean = r.xy*2. - 1.;
  lean = lean/sqrt(max(1. - dot(lean, lean), .04)) - (fine.xy - .5)*2.*gForm.x;
  vec3 rock = normalize(vec3(lean.x, 1., lean.y));
  calm = calm*2. - 1.;
  vec3 eye = normalize(vec3(vGround.x, 0., vGround.y) - cameraPosition);
  // Seen from low down every groove would flash.
  vec2 skin = mix(calm*(.10 - .55*eye.y) - .30*bank*out_*vec2(1., -1.), vec2(.010*(small + mid)), pool) + wave*clear_*mix(.08, 1., pool);
  vec3 water = normalize(vec3(skin.x, 1., skin.y));

  // wet stone is darker and its colour deeper, and in a hollow the drops have washed it clean
  vec3 stone = a.rgb*(1. + gForm.y*(.56*fine.b - .28));
  stone = mix(stone, vec3(.34, .37, .37)*(1. + .7*small), .60*max(inside, bank));
  float grey = dot(stone, vec3(.3, .6, .1));
  stone = mix(stone, max(mix(vec3(grey), stone, 1.5), 0.)*mix(.30, .24, pool), soaked);
  vec3 light = mix(uBelow, uAbove, .5*dot(rock, uOpen) + .5)*r.b + uSun*max(dot(rock, uFrom), 0.)*r.a;
  // the side of a hollow that faces the yard has more light, the other one less, and its bottom least
  light *= max(1. - dot(out_, vec2(-.4, .9))*(.75*bank + .55*inside*(1. - .7*deep)), .1)*(1. - .50*deep);
  vec3 c = stone*light*(1. + .25*smoothstep(-.5, 6., beyond));

  float facing = clamp(-dot(eye, water), 0., 1.);
  float sheen = (.040 + .960*pow(1. - facing, 5.))*film*mix(.42*r.b*r.b, 1., pool);
  vec2 soft = mix(vec2(.012, .085), vec2(.004, .010)*min(1., 4.*length(wave)), pool);
  c = mix(c, mirrored(vAt, reflect(eye, water), soft), sheen);

  c = mix(c, gHaze, smoothstep(gAirAt.x, gAirAt.y, length(vGround))*gAirAt.z);
  gl_FragColor = vec4(c, soaked);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/**
 * What the rain has made of the ground: a film of water over everything beyond the eaves. It lies on the ground as a layer
 * of its own, for it has to follow the edge of the roof when a larger board needs more room. The stone under it is the one
 * that is painted there, only darker.
 */
export function wet(kit: Kit): Part {
  const m = MOODS.rain;
  const light = (c: string, k: number) => ({ value: new THREE.Color(c).multiplyScalar(k / Math.PI) });
  // With reduced motion the rings stand still, as in a photograph.
  const uTime = { value: 3 };
  const uAside = { value: 0 };
  const uniforms = {
    ...Object.fromEntries(['gNearA', 'gNearR', 'gFarA', 'gFarR', 'gGrain', 'gHaze', 'gAirAt', 'gForm'].map((k) => [k, ground[k]])),
    uYard: { value: yard(kit) },
    uAbove: light(m.above, m.ambient),
    uBelow: light(m.below, m.ambient),
    uOpen: { value: new THREE.Vector3(...m.open).normalize() },
    uSun: light(m.sunlight, m.power),
    uFrom: { value: new THREE.Vector3(...m.sun).normalize() },
    uTime,
    uAside,
  };
  const object = new THREE.Group();
  /** The film between two distances from the eaves. Where all is wet for certain it hides the ground: `whole`. */
  const film = (from: number, to: number, whole: boolean) => {
    const material = new THREE.ShaderMaterial({
      uniforms,
      defines: { ...(kit.quality !== 'high' && { PLAIN: '' }), ...(kit.light && { COARSE: '' }), ...(whole && { WHOLE: '' }) },
      vertexShader: VERTEX,
      fragmentShader: `float sq(float x) { return x*x; }\n${FRAGMENT}`,
      blending: whole ? THREE.NoBlending : THREE.CustomBlending,
      // The canvas stays opaque, or the page behind it would shine through where the wet ends.
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
      depthWrite: whole,
    });
    const sheet = new THREE.PlaneGeometry(130, to - from).rotateX(-Math.PI / 2).translate(0, 0, -(from + to) / 2);
    const mesh = new THREE.Mesh(kit.keep(sheet), kit.keep(material));
    mesh.frustumCulled = false;
    // What hides the ground comes before it, so that no chip works out stone that nobody sees.
    mesh.renderOrder = whole ? 0.4 : 0.7;
    object.add(mesh);
  };
  film(-0.94, 1.2, false);
  film(1.2, 70, true);
  return {
    object,
    place(l) {
      object.position.z = l.at(0, -l.clear.z).z - 0.35;
      // An upright window is narrow and would look past the tree.
      uAside.value = l.tall ? -32 : 0;
    },
    update(_dt, time) {
      uTime.value = time;
    },
  };
}
