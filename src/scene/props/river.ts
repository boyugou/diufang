import * as THREE from 'three';
import { MOODS } from '../env/moods';
import { ORDER, Rand, rgb, type Kit, type Part } from './kit';

/** How far the waterline is from the edge of the playing area when the water is at rest. */
export const MARGIN = 1.32;
/** Where the other bank is, how long a stretch of it repeats, and how high its trees may be. */
const BANK = { z: -52, long: 84, high: 14 };
/** Seconds from one wave to the next but one: two are always on their way. */
const PERIOD = 9.5;
/** How far below the line of rest the water draws back. */
const EBB = 0.3;

/** How the line of the shore runs: a shallow bay, nearest a little to the right. */
export function shoreline(x: number) {
  const u = x - 6.5;
  return 0.42 - 3.1 * Math.log(1 + u * u * (u < 0 ? 0.0036 : 0.0021)) + 0.11 * Math.sin(x * 0.61 + 0.6) + 0.05 * Math.sin(x * 1.43 + 2);
}
/** The same for a shader. */
export const SHORELINE = /* glsl */ `
float shoreline(float x) {
  float u = x - 6.5;
  return .42 - 3.1 * log(1. + u * u * (u < 0. ? .0036 : .0021)) + .11 * sin(x * .61 + .6) + .05 * sin(x * 1.43 + 2.);
}
`;

/** A tile of small waves, painted once: which way the water leans, and the lace of foam. */
function ripples(kit: Kit): THREE.DataTexture {
  const n = 256;
  const r = new Rand(77);
  const turn = Float32Array.from({ length: n }, (_, i) => Math.sin((i / n) * Math.PI * 2));
  const lean = [new Float32Array(n * n), new Float32Array(n * n)];
  const high = new Float32Array(n * n);
  for (let i = 0; i < 54; i++) {
    const long = 2.5 * 11 ** (i / 53); // waves to one side of the tile
    const a = r.near(0, 1.25);
    const [kx, kz] = [Math.round(Math.sin(a) * long), Math.round(Math.cos(a) * long)];
    const k = Math.hypot(kx, kz);
    if (!k) continue;
    const tall = k ** -1.55 * r.range(0.6, 1.3);
    const from = Math.floor(r.next() * n);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const at = (kx * x + kz * y + from) & (n - 1);
      const slope = turn[(at + n / 4) & (n - 1)] * tall;
      lean[0][y * n + x] += slope * kx;
      lean[1][y * n + x] += slope * kz;
      high[y * n + x] += turn[at] * tall;
    }
  }
  const size = (v: Float32Array) => Math.sqrt(v.reduce((s, x) => s + x * x, 0) / v.length);
  const [steep, tall] = [Math.hypot(size(lean[0]), size(lean[1])), size(high)];

  // Foam is what the walls between bubbles look like: thin, and thicker where three of them meet.
  const cells = 15;
  const seeds = Array.from({ length: cells * cells }, () => [r.next(), r.next()]);
  const lace = (x: number, y: number) => {
    const [u, v] = [(x / n) * cells, (y / n) * cells];
    const [i, j] = [Math.floor(u), Math.floor(v)];
    let [a, b] = [9, 9];
    for (let q = -1; q <= 1; q++) for (let p = -1; p <= 1; p++) {
      const s = seeds[((j + q + cells) % cells) * cells + ((i + p + cells) % cells)];
      const d = Math.hypot(i + p + s[0] - u, j + q + s[1] - v);
      if (d < a) [a, b] = [d, a];
      else if (d < b) b = d;
    }
    return 1 - Math.min(1, (b - a) * 2.2);
  };

  const data = new Uint8Array(n * n * 4);
  const byte = (v: number) => Math.max(0, Math.min(255, Math.round(v * 127.5 + 127.5)));
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x;
    // crests are sharper than troughs
    const peak = Math.exp((0.45 * high[i]) / tall);
    data.set([byte((lean[0][i] / steep) * peak * 0.3), byte((lean[1][i] / steep) * peak * 0.3), 0, Math.round(255 * lace(x, y))], i * 4);
  }
  const t = kit.keep(new THREE.DataTexture(data, n, n));
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = kit.light ? 2 : 8;
  t.needsUpdate = true;
  return t;
}

/** Willows in their first green, a field of last year's reed before them. The upper edge is empty. */
function willows(kit: Kit): THREE.CanvasTexture {
  const [w, h] = [1024, 256];
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [w, h];
  const x = canvas.getContext('2d')!;
  const r = new Rand(31);
  const unit = w / BANK.long;
  const ground = h - 3;
  /** strands hanging from a round crown; drawn twice where it reaches over the end of the tile */
  const tree = (at: number, high: number, wide: number, tones: string[], many: number) => {
    for (let i = 0; i < many; i++) {
      const a = r.range(-1, 1);
      const deep = i / many;
      const top = high * (0.62 + 0.38 * Math.sqrt(1 - a * a * 0.92)) * r.range(0.72, 1);
      const px = at + a * wide * r.range(0.55, 1);
      const fall = top * r.range(0.35, 0.95);
      const out = a * wide * 0.32 + r.near(0, 0.25);
      x.strokeStyle = tones[Math.min(tones.length - 1, Math.floor((deep * 0.75 + r.next() * 0.35) * tones.length))];
      x.lineWidth = unit * r.range(0.12, 0.5);
      for (const wrap of [-w, 0, w]) {
        x.beginPath();
        x.moveTo((at + a * wide * 0.3) * unit + wrap, ground - top * 0.9 * unit);
        x.quadraticCurveTo(px * unit + wrap, ground - top * 1.05 * unit, (px + out) * unit + wrap, ground - (top - fall) * unit);
        x.stroke();
      }
    }
  };
  x.lineCap = 'round';
  for (let at = 2; at < BANK.long; at += r.range(3.5, 8)) tree(at, r.range(3.5, 5.6), r.range(1.6, 3), ['#98a48f', '#a5af99', '#b0b9a1'], 46);
  x.lineCap = 'butt';
  for (const [at, high, wide] of [[7, 9.5, 5.2], [14.5, 7, 3.8], [27, 10.8, 6], [35, 7.4, 3.6], [52, 8.8, 4.8], [59.5, 11.2, 5.6], [76, 8, 4.4]])
    tree(at, high, wide, ['#4d5a38', '#5c6a3f', '#6d7b47', '#808d52', '#99a264'], 230);
  x.fillStyle = '#b9ae8c';
  for (let i = 0; i < 900; i++) x.fillRect(r.next() * w, ground - unit * r.range(0.3, 1.5), 1.2, unit * 1.6);
  const t = kit.keep(new THREE.CanvasTexture(canvas));
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

const VERTEX = /* glsl */ `
varying vec2 vAt; varying vec3 vWorld;
void main() {
  vAt = uv;
  vec4 w = modelMatrix * vec4(position, 1.), e = viewMatrix * w;
  vWorld = w.xyz;
  gl_Position = projectionMatrix * e;
  // it lies on the ground, whose bumps must not come through
  vec4 nearer = projectionMatrix * vec4(e.xyz - normalize(e.xyz) * .6, 1.);
  gl_Position.z = nearer.z / nearer.w * gl_Position.w;
}
`;

const FRAGMENT = /* glsl */ `
uniform sampler2D uWaves, uBank;
uniform float uTime;
uniform vec3 uSun, uLit, uHaze, uAir, uZenith, uHorizon;
varying vec2 vAt; varying vec3 vWorld;

float sq(float x) { return x * x; }
float h1(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
float n1(float x) { float i = floor(x), f = x - i; return mix(h1(i), h1(i + 1.), f * f * (3. - 2. * f)); }

// The edge of a wave that runs out on sand is a row of rounded lobes. How far up it gets at x, 0 to 1.
float lobes(float x, float n) {
  float best = 0., i = floor(x / 2.6);
  for (int k = -1; k <= 1; k++) {
    float c = i + float(k), o = x - (c + .15 + .7 * h1(c + n * 31.)) * 2.6;
    best = max(best, .30 + .70 * h1(c * 1.7 + n * 17. + 5.) - .17 * o * o);
  }
  return best;
}

struct Wash { float edge, shine, foam; };
// One wave: it runs up, turns, and draws back slowly. The sand it leaves shines for a while,
// and where it turned a line of foam stays behind and goes out bubble by bubble.
void wash(float x, float v, float turn, inout Wash o) {
  float n = floor(turn), k = turn - n, top = .10 + .46 * lobes(x, n), whole = top + ${EBB};
  float up = k < .28 ? 1. - sq(1. - k / .28) : 1. - pow((k - .28) / .72, 1.7);
  float edge = whole * up - ${EBB};
  o.edge = max(o.edge, edge);
  float age = max(k - .28, 0.) / .72;
  if (k > .28 && v < top && v > edge) {
    float since = max(age - pow(1. - clamp((v + ${EBB}) / whole, 0., 1.), .588), 0.);
    o.shine = max(o.shine, exp(-since * 3.4) * (1. - smoothstep(.75, 1., age)) * smoothstep(0., .03, top - v));
  }
  // Foam gathers in some places and not in others, and more gaps open as it goes out.
  float some = .62 * n1(x * .47 + n * 7.3) + .38 * n1(x * 1.7 + n * 3.1);
  float here = smoothstep(.22 + .30 * age, .66 + .16 * age, some);
  float line = k < .28 ? edge : mix(top, edge, .12), broad = mix(.15, .075, min(age * 3., 1.)) * (.45 + 1.2 * some);
  o.foam = max(o.foam, here * exp(-sq((v - line + .45 * broad) / (.55 * broad))) * smoothstep(0., .10, k) * (1. - smoothstep(.25, 1., age)));
  o.foam = max(o.foam, .55 * some * smoothstep(edge - .9, edge, v) * step(v, edge) * smoothstep(.05, .28, k) * (1. - smoothstep(.0, .55, age)));
}

vec3 mirrored(vec3 at, vec3 r) {
  vec3 c = mix(uHorizon, uZenith, pow(r.y, .5));
  float far = (${BANK.z.toFixed(1)} - at.z) / min(r.z, -.08);
  vec4 trees = texture2D(uBank, vec2((at.x + r.x * far) / ${BANK.long.toFixed(1)}, r.y * far / ${BANK.high.toFixed(1)}), 2.);
  return mix(c, mix(trees.rgb * uLit, uHaze, .30), .85 * trees.a * smoothstep(-8., -20., at.z));
}

void main() {
  float x = vAt.x, v = vAt.y + .05 * sin(x * 2.3 + 1.) + .03 * sin(x * 5.1);
  vec3 eye = normalize(cameraPosition - vWorld);
  float turn = uTime / ${PERIOD.toFixed(1)} - x * .010;
  Wash o = Wash(-${EBB}, 0., 0.);
  if (v > -2.2 && v < .7) { wash(x, v, turn, o); wash(x, v, turn + 3.5, o); }

  vec2 p = vWorld.xz;
  // Further out the river only lies there. Near its edge it sways a little, one layer of waves against the other.
  float sway = smoothstep(-4.2, -.9, v);
  vec2 to = sway * vec2(sin(uTime * .31), sin(uTime * .43 + 1.)), fro = sway * vec2(sin(uTime * .37 + 2.), sin(uTime * .53));
  vec4 a = texture2D(uWaves, vec2(p.x * .94 - p.y * .34, p.x * .34 + p.y * .94) / 7.7 + .05 * to);
  vec4 b = texture2D(uWaves, vec2(p.x * .87 + p.y * .50, p.y * .87 - p.x * .50) / 3.3 + .09 * fro);
  float deep = o.edge - v, calm = smoothstep(-.1, 2.8, deep);
  vec2 lean = ((a.xy - .5) * .52 + (b.xy - .5) * .28) * mix(.22, 1., calm);
  // low swells come in one after the other, and each of them ends in a wash
  float swell = 6.2831853 * (fract(turn * 2.) - (v + ${EBB}) / 1.7) + .9 * sin(x * .45 + 1.) + .5 * sin(x * 1.1);
  float rise = exp(3. * (cos(swell) - 1.));
  lean.y += .20 * sin(swell) * rise * smoothstep(-4.2, -.8, v) * smoothstep(-.25, .5, deep);

  float water = smoothstep(-.012, .012, deep);
  vec3 normal = normalize(vec3(-lean.x, 1., -lean.y) * vec3(mix(.35, 1., water), 1., mix(.35, 1., water)));
  vec3 r = reflect(-eye, normal); r.y = .5 * (r.y + sqrt(r.y * r.y + .012));   // never down into the water
  float facing = max(dot(normal, eye), .45 * eye.y);
  float fresnel = .035 + .965 * pow(1. - facing, 3.7);

  // Loess hangs in the water: the bed is soon lost in it.
  vec3 body = mix(${rgb('#8f8562')}, ${rgb('#6c7158')}, smoothstep(1., 11., deep)) * uLit;
  body *= 1. + 1.5 * dot(lean, -uSun.xz);
  float murk = water * (1. - exp(-max(deep, 0.) * .62));
  float net = min(texture2D(uWaves, p * .135 + .30 * lean + .06 * to).a, texture2D(uWaves, p.yx * .115 - .22 * lean + .05 * fro).a);
  float light = water * (1. - murk) * smoothstep(.0, .6, deep) * (1.5 * sq(smoothstep(.30, 1., net)) - .16);

  float damp = 1. - smoothstep(-.15, .80, v - .42 - .16 * sin(x * .9));
  float keep = mix(1., mix(.80, .66, max(o.shine, water)), damp);
  float gloss = max(water, .9 * o.shine + .12 * damp) * fresnel;

  vec3 sky = mirrored(vWorld, r);
  vec3 slant = normalize(vec3(-lean.x * 3.6, 1., -lean.y * 3.6));
  float glint = pow(max(dot(slant, normalize(uSun + eye)), 0.), 420.) * water * smoothstep(.2, 2.5, deep);

  float lace = texture2D(uWaves, p * .43 + .02 * a.xy).a * .6 + texture2D(uWaves, p * 1.07 + .37).a * .4;
  float foam = o.foam * smoothstep(.10, .95, lace + .50 * o.foam);
  foam = max(foam, .13 * water * smoothstep(.07, .0, deep));

  // what is added over the ground, and how much of the ground is left
  float left_ = keep * (1. - murk) * (1. - gloss);
  vec3 c = body * murk * (1. - gloss) + sky * gloss + vec3(1., .93, .80) * light * .16 + uLit * vec3(1., .95, .85) * glint * 3.;
  float rest = 1. - left_;
  c = mix(c, vec3(.86, .85, .80) * uLit, foam * .85); rest = mix(rest, 1., foam * .85);
  float air = smoothstep(uAir.x, uAir.y, length(p)) * uAir.z;
  c = mix(c, uHaze * rest, air);
  gl_FragColor = vec4(c / max(rest, 1e-3), 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * rest, rest);
}
`;

/** The edge of a river, on the far side of the board: shallow water that breathes up the sand and back. */
export function river(kit: Kit): Part {
  const mood = MOODS.shore;
  const color = (c: string, k = 1) => new THREE.Color(c).multiplyScalar(k);
  const sun = new THREE.Vector3(...mood.sun).normalize();
  const lit = color(mood.sunlight, mood.power * sun.y).add(color(mood.above, mood.ambient)).multiplyScalar(1 / Math.PI);
  const time = { value: 5 };
  const material = kit.keep(
    new THREE.ShaderMaterial({
      uniforms: {
        uWaves: { value: ripples(kit) },
        uBank: { value: willows(kit) },
        uTime: time,
        uSun: { value: sun },
        uLit: { value: lit },
        uHaze: { value: color(mood.haze) },
        uAir: { value: new THREE.Vector3(...mood.air) },
        uZenith: { value: color(mood.sky.zenith, mood.sky.level) },
        uHorizon: { value: color(mood.sky.horizon, mood.sky.level) },
      },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      // It is spread over the ground before anything is put there.
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      depthWrite: false,
    }),
  );

  const rows = [1.9, 0.6, 0, -1, -3, -8, -18, -32, -46];
  const columns = Array.from({ length: 57 }, (_, i) => {
    const t = i / 28 - 1;
    return 80 * (0.24 * t + 0.76 * t ** 3);
  });
  const g = kit.keep(new THREE.BufferGeometry());
  g.setAttribute('position', new THREE.Float32BufferAttribute(columns.flatMap((x) => rows.flatMap((v) => [x, 0, shoreline(x) * Math.max(0, 1 + v / 46) + v])), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(columns.flatMap((x) => rows.flatMap((v) => [x, v])), 2));
  const n = rows.length;
  g.setIndex(columns.slice(1).flatMap((_, i) => rows.slice(1).flatMap((_, j) => {
    const q = i * n + j;
    return [q, q + n, q + 1, q + 1, q + n, q + n + 1];
  })));
  const mesh = new THREE.Mesh(g, material);
  mesh.renderOrder = ORDER.contact - 0.5;
  mesh.frustumCulled = false;
  return {
    object: mesh,
    place(l) {
      mesh.position.z = l.at(0, -l.clear.z).z - MARGIN;
    },
    update(_, t) {
      time.value = t;
    },
  };
}
