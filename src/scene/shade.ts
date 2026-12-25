import * as THREE from 'three';
import { clear, stack } from './props/stack';
import type { Quality, SceneId } from './types';
import { cuts, panes } from './window';

type Shader = Parameters<THREE.Material['onBeforeCompile']>[0];

const blank = new THREE.DataTexture(new Uint8Array([255, 255, 128, 128]), 1, 1);
blank.needsUpdate = true;

/** Shared by every lit material, so leaf shadows fall across ground and pieces alike. */
export const shadeUniforms: Record<string, THREE.IUniform> = {
  shTex: { value: blank }, // light let through by the high crown and by near branches, and two slow fields
  shU: { value: new THREE.Vector3(1, 0, 0) }, // the plane that faces the sun
  shV: { value: new THREE.Vector3(0, 0, 1) },
  shForm: { value: new THREE.Vector4(1, 1, 0, 0) }, // tile frequencies, strength of crown and of branch
  shWind: { value: new THREE.Vector4() }, // lean, phase, sway
  shDrift: { value: new THREE.Vector4() }, // where the gusts have got to; how much light the crown lets through
  shEdge: { value: new THREE.Vector2(1e3, 1e4) }, // where the shade of the tree ends
  shEave: { value: new THREE.Vector4() }, // the shadow of a roof: direction, distance, softness of its edge
  shNight: { value: 0 },
  // Two lanterns out of the picture: where they hang, where the light of each falls and how far it reaches, the light that
  // is left on the ground, how far their shadows have swung, the scale and strength of these, and how large a lantern is.
  shHang: { value: [new THREE.Vector3(), new THREE.Vector3()] },
  shPool: { value: [new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, 1)] },
  shSoft: { value: [blank, blank] },
  shSwing: { value: [new THREE.Vector2(), new THREE.Vector2()] },
  shLantern: { value: new THREE.Vector3(0.05, 0, 1) },
  shBall: { value: new THREE.Vector4() }, // something round that sways in their light, and its radius
  // Two small ones among the things that lie about: where, and how much of the light right below them their foot takes.
  shLamp: { value: [new THREE.Vector4(0, -1), new THREE.Vector4(0, -1)] },
  shLampLight: { value: [new THREE.Color(0, 0, 0), new THREE.Color(0, 0, 0)] },
};

const PARS = /* glsl */ `
uniform sampler2D shTex;
uniform vec3 shU, shV;
uniform vec4 shForm, shWind, shDrift;
uniform vec4 shEave;
uniform vec2 shEdge;
uniform float shNight;
#if NUM_SPOT_LIGHTS > 0
uniform vec3 shPool[2];
// A lantern sheds its light all around, so that it has no edge but runs out slowly.
void lanternInfo(const in SpotLight l, vec3 pool, vec3 at, vec3 seen_, out IncidentLight light) {
  light.direction = normalize(l.position - seen_);
  light.color = l.color * exp(-pow(length(at.xz - pool.xy) / pool.z, 1.6));
  light.visible = true;
}
uniform vec4 shLamp[2];
uniform vec3 shLampLight[2];
vec3 lampsNear(vec3 at, vec3 n) {
  vec3 sum = vec3(0.);
  for (int i = 0; i < 2; i++) {
    vec3 l = shLamp[i].xyz - at;
    float d2 = dot(l, l), d = sqrt(d2);
    sum += shLampLight[i] * max(dot(n, l) / d, 0.) * (1. - shLamp[i].w * smoothstep(.72, .97, l.y / d)) / (d2 + .3);
  }
  return sum;
}
#endif
#if defined(SHADE_GROUND) && NUM_SPOT_LIGHTS > 0
uniform sampler2D shSoft[2];
uniform vec2 shSwing[2];
uniform vec3 shLantern, shHang[2];
uniform vec4 shBall;
float lanternLight(sampler2D soft, vec2 p) {
  vec2 uv = p * shLantern.x + .5, d = vec2(.8, .3) / vec2(textureSize(soft, 0));
  float seen_ = texture2D(soft, uv + d).r + texture2D(soft, uv - d).r + texture2D(soft, uv + vec2(-d.y, d.x)).r + texture2D(soft, uv + vec2(d.y, -d.x)).r;
  return mix(1., .25 * seen_, shLantern.y);
}
// How much of a lantern is seen past the ball.
float pastBall(vec3 lamp, vec3 at) {
  if (shBall.w <= 0.) return 1.;
  vec3 to = shBall.xyz - at, way = lamp - at;
  float far_ = length(way), along = max(dot(to, way) / far_, 0.);
  float soft = shLantern.z * along / (far_ - along) + .02;
  return 1. - shLantern.y * min(shBall.w * shBall.w / (soft * soft), 1.) * (1. - smoothstep(-soft, soft, length(to - way * along / far_) - shBall.w));
}
#endif
float shadeLeaves(vec3 w) {
  if (shForm.z + shForm.w <= 0.) return 1.;
  vec2 q = vec2(dot(w, shU), dot(w, shV));
  #ifdef SHADE_PLAIN
  vec2 sway = shWind.xy * 1.1 + shWind.w * vec2(sin(shWind.z + q.y * .5), cos(shWind.z * .81 + q.x * .5));
  float crown = min(texture2D(shTex, (q + sway) * shForm.x).r * shDrift.z, 1.);
  #else
  vec2 f = texture2D(shTex, q * .017 + .31).ba;           // which bough this is: each moves in its own time
  vec2 sway = shWind.xy * (.6 + f.y) + shWind.w * vec2(sin(shWind.z + f.x * 15.), cos(shWind.z * .81 + f.y * 15.));
  float gust = texture2D(shTex, q * .041 + shDrift.xy).b;  // gaps open and close as a gust goes through
  float crown = clamp(texture2D(shTex, (q + sway) * shForm.x).r * (shDrift.z + shDrift.w * (gust - .5)), 0., 1.);
  #endif
  float near_ = texture2D(shTex, (q + sway * 1.9) * shForm.y).g;
  float t = mix(1., crown, shForm.z) * mix(1., near_, shForm.w);
  t = mix(t, 1., smoothstep(shEdge.x, shEdge.y, length(w.xz)));
  if (shEave.w > 0.) {
    float tiles = abs(sin(dot(q, vec2(-shEave.y, shEave.x)) * .95));      // the round ends of the roof tiles
    t *= smoothstep(-shEave.w, shEave.w, dot(q, shEave.xy) - shEave.z + .45 * tiles);
  }
  return t;
}
`;

const LIGHTS = THREE.ShaderChunk.lights_fragment_begin
  .replace(
    'getDirectionalLightInfo( directionalLight, directLight );',
    `getDirectionalLightInfo( directionalLight, directLight );
		#if UNROLLED_LOOP_INDEX == 0
		directLight.color *= shLeaves * mix( vec3( SHADE_SELF ), vec3( 1. ), shNight );
		#endif`,
  )
  .replace(
    'getPointLightInfo( pointLight, geometryPosition, directLight );',
    `getPointLightInfo( pointLight, geometryPosition, directLight );
		directLight.color *= SHADE_SELF;`,
  )
  .replace(
    'getSpotLightInfo( spotLight, geometryPosition, directLight );',
    // The shadows that the ground throws on itself have been painted for the first of the lanterns.
    `lanternInfo( spotLight, shPool[ i ], shAt, geometryPosition, directLight );
		directLight.color *= UNROLLED_LOOP_INDEX == 0 ? vec3( SHADE_SELF ) : .5 + .5 * vec3( SHADE_SELF );`,
  )
  .replace(
    /(directLight\.color \*= [^;]*spotShadowMap[^;]*;)/,
    `#ifdef SHADE_GROUND
			directLight.color *= lanternLight( shSoft[ i ], shAt.xz + shSwing[ i ] ) * pastBall( shHang[ i ], shAt ) * ( .3 + .7 * gStand );
		#else
			$1
		#endif`,
  )
  .concat(`
#if NUM_SPOT_LIGHTS > 0
reflectedLight.directDiffuse += lampsNear( shAt, inverseTransformDirection( geometryNormal, viewMatrix ) ) * material.diffuseColor;
#endif
`);

/**
 * Most of the picture is wholly in or wholly out of a shadow, and five samples are enough
 * to tell. Only along the edges are the other sixteen worth their price, and on a slow
 * machine not even there, except where the light is worked out once and kept (SHADE_FINE).
 */
const SHADOWS = THREE.ShaderChunk.shadowmap_pars_fragment.replace(
  /(#elif defined\( SHADOWMAP_TYPE_PCF_SOFT \))([\s\S]*?)(#elif defined\( SHADOWMAP_TYPE_VSM \))/,
  (_, head: string, body: string, tail: string) => `${head}
		vec2 probe = 1.5 / shadowMapSize;
		shadow = .2 * ( texture2DCompare( shadowMap, shadowCoord.xy, shadowCoord.z ) +
			texture2DCompare( shadowMap, shadowCoord.xy + probe, shadowCoord.z ) +
			texture2DCompare( shadowMap, shadowCoord.xy - probe, shadowCoord.z ) +
			texture2DCompare( shadowMap, shadowCoord.xy + vec2( probe.x, - probe.y ), shadowCoord.z ) +
			texture2DCompare( shadowMap, shadowCoord.xy + vec2( - probe.x, probe.y ), shadowCoord.z ) );
		#if ! defined( SHADE_PLAIN ) || defined( SHADE_FINE )
		if ( shadow > .1 && shadow < .9 ) {
			${body}
		}
		#endif
		${tail}`,
);

let plain = false;
/** Add to `customProgramCacheKey` of a material that uses `shade`. It changes with the quality. */
export let SHADE_KEY = 'shade';
/** Chooses how much shade may cost in all programs that are built from now on. */
export function shadeFor(quality: Quality) {
  plain = quality === 'low';
  SHADE_KEY = plain ? 'plain shade' : 'shade';
}

/**
 * Call inside `onBeforeCompile` of any MeshStandardMaterial or MeshPhysicalMaterial.
 * A material that already knows how much light its own relief lets through can define
 * SHADE_SELF.
 */
export function shade(s: Shader) {
  Object.assign(s.uniforms, shadeUniforms);
  // The ground is the one thing that knows what stands on it.
  const ground = 'coMap' in s.uniforms;
  s.fragmentShader = (plain ? '#define SHADE_PLAIN\n' : '') + (ground ? '#define SHADE_GROUND\n' : '') + s.fragmentShader
    .replace('#include <lights_pars_begin>', `#include <lights_pars_begin>\n${PARS}`)
    .replace('#include <shadowmap_pars_fragment>', SHADOWS)
    .replace(
      '#include <lights_fragment_begin>',
      `#ifndef SHADE_SELF
         #define SHADE_SELF 1.
       #endif
       vec3 shAt = cameraPosition - vViewPosition * mat3( viewMatrix );
       float shLeaves = shadeLeaves( shAt );
       ${LIGHTS}`,
    )
    // The hemisphere light is the diffuse sky; the map is there to be mirrored.
    .replace('#include <lights_fragment_maps>', THREE.ShaderChunk.lights_fragment_maps.replace('iblIrradiance += getIBLIrradiance( geometryNormal );', ''));
}

// ---------------------------------------------------------------- what the light falls through

const SIDE = 16; // units across one repeat

function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}
const wrap = (v: number) => ((v % SIDE) + SIDE) % SIDE;

/** A canvas in world units that repeats: everything is drawn once for each side it sticks out of. */
class Tile {
  readonly canvas = document.createElement('canvas');
  readonly x: CanvasRenderingContext2D;
  constructor(
    private n: number,
    fill: string,
  ) {
    this.canvas.width = this.canvas.height = n;
    this.x = this.canvas.getContext('2d')!;
    this.x.fillStyle = fill;
    this.x.fillRect(0, 0, n, n);
  }
  at(px: number, pz: number, reach: number, draw: (x: CanvasRenderingContext2D) => void) {
    const u = this.n / SIDE;
    for (const ox of [-SIDE, 0, SIDE]) for (const oz of [-SIDE, 0, SIDE]) {
      const [cx, cz] = [wrap(px) + ox, wrap(pz) + oz];
      if (cx < -reach || cx > SIDE + reach || cz < -reach || cz > SIDE + reach) continue;
      this.x.setTransform(u, 0, 0, u, cx * u, cz * u);
      draw(this.x);
    }
  }
}

/** Every gap in the crown throws a round image of the sun; where many overlap there is a patch of light. */
function flecks(n: number, r: () => number, clusters: number): HTMLCanvasElement {
  const t = new Tile(n, '#000');
  const gauss = () => (r() + r() + r() - 1.5) / 0.75;
  t.x.globalCompositeOperation = 'lighter';
  const disc = (px: number, pz: number, rad: number, light: number) =>
    t.at(px, pz, rad, (x) => {
      const g = x.createRadialGradient(0, 0, 0, 0, 0, rad);
      const v = Math.round(255 * light);
      for (const [at, k] of [[0, 1], [0.52, 0.97], [0.66, 0.8], [0.78, 0.5], [0.89, 0.18], [1, 0]]) g.addColorStop(at, `rgba(${v},${v},${v},${k})`);
      x.fillStyle = g;
      x.fillRect(-rad, -rad, 2 * rad, 2 * rad);
    });
  for (let i = 0; i < clusters; i++) {
    const [cx, cz] = [r() * SIDE, r() * SIDE];
    const size = 0.5 + 1.5 * r() * r();
    const turn = r() * 3.14;
    const many = Math.round(5 + 13 * size);
    for (let k = 0; k < many; k++) {
      const [u, v] = [gauss() * size * 1.5, gauss() * size * 0.8];
      const away = Math.hypot(u / 1.5, v / 0.8) / size;
      disc(cx + u * Math.cos(turn) - v * Math.sin(turn), cz + u * Math.sin(turn) + v * Math.cos(turn), 0.42 + 0.34 * r(), (0.25 + 0.6 * r()) * (1 - 0.45 * Math.min(1, away)));
    }
  }
  for (let i = 0; i < 150; i++) disc(r() * SIDE, r() * SIDE, 0.32 + 0.36 * r(), 0.1 + 0.32 * r() * r());
  return t.canvas;
}

/** Sprays of locust leaves hanging low enough to keep their shape. */
function sprays(n: number, r: () => number, many: number): HTMLCanvasElement {
  const t = new Tile(n, '#fff');
  for (let s = 0; s < many; s++) {
    let [px, pz, dir] = [r() * SIDE, r() * SIDE, r() * 6.3];
    for (let i = 0; i < 7; i++) {
      dir += (r() - 0.5) * 0.35;
      const [qx, qz] = [px, pz];
      px += Math.cos(dir) * 0.75;
      pz += Math.sin(dir) * 0.75;
      t.at(qx, qz, 2, (x) => {
        x.strokeStyle = '#000';
        x.lineWidth = 0.075 - i * 0.007;
        x.beginPath();
        x.moveTo(0, 0);
        x.lineTo(px - qx, pz - qz);
        x.stroke();
      });
      const pairs = 4 + Math.floor(r() * 3);
      const bend = (r() - 0.5) * 0.35;
      const k = 0.8 + 0.4 * r();
      const tilt = 0.45 + 0.5 * r(); // a leaf seen edge on is narrow
      const jitter = Array.from({ length: pairs * 2 + 1 }, () => [r() - 0.5, r(), r()]);
      t.at(px, pz, 4, (x) => {
        x.rotate(dir + (i % 2 ? 1 : -1) * (0.7 + 0.3 * tilt));
        x.fillStyle = '#000';
        for (let p = 0; p <= pairs; p++) {
          x.translate(0.36 * k, 0);
          x.rotate(bend);
          for (const side of p === pairs ? [0] : [-1, 1]) {
            const [a, b, c] = jitter[side === 0 ? pairs * 2 : p * 2 + (side + 1) / 2];
            const len = (0.23 + 0.06 * b) * k * (1 - 0.05 * p);
            x.save();
            x.rotate(side * (1.12 - 0.07 * p) + a * 0.5);
            x.beginPath();
            x.ellipse(len * 1.12, 0, len, len * (0.22 + 0.3 * c * tilt + 0.1), 0, 0, 7);
            x.fill();
            x.restore();
          }
        }
      });
    }
  }
  return t.canvas;
}

/** A bare tree, for winter. */
function boughs(n: number, r: () => number, limbs: [number, number, number][]): HTMLCanvasElement {
  const t = new Tile(n, '#fff');
  const limb = (px: number, pz: number, a: number, w: number, len: number, depth: number) => {
    const steps = 6;
    const pts = [[0, 0]];
    let dir = a;
    for (let i = 0; i < steps; i++) {
      dir += (r() - 0.5) * 0.5;
      pts.push([pts[i][0] + (Math.cos(dir) * len) / steps, pts[i][1] + (Math.sin(dir) * len) / steps]);
    }
    t.at(px, pz, len + 1, (x) => {
      x.lineCap = 'round';
      x.strokeStyle = '#000';
      for (let i = 0; i < steps; i++) {
        x.lineWidth = w * (1 - (0.5 * i) / steps);
        x.beginPath();
        x.moveTo(pts[i][0], pts[i][1]);
        x.lineTo(pts[i + 1][0], pts[i + 1][1]);
        x.stroke();
      }
    });
    if (depth === 0) return;
    for (let i = 0; i < 4; i++) {
      const j = 1 + Math.floor(r() * steps);
      limb(px + pts[j][0], pz + pts[j][1], dir + (i % 2 ? -1 : 1) * (0.4 + 0.6 * r()), w * (0.72 - 0.06 * j), len * (0.45 + 0.25 * r()), depth - 1);
    }
  };
  for (const [w, len, depth] of limbs) limb(r() * SIDE, r() * SIDE, r() * 6.3, w, len, depth);
  return t.canvas;
}

/** Averages over the image of the sun: the higher the branch, the softer its edge. */
const SPREAD = /* glsl */ `
precision highp float;
uniform sampler2D uCrown, uBranch;
uniform vec2 uDisc;       // radius of the sun's image for the two, in tiles
in vec2 vUv; out vec4 result;
float h(vec2 p) { vec3 q = fract(p.xyx * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float field(vec2 p, float n) {
  vec2 i = floor(p * n), f = fract(p * n); f = f * f * (3. - 2. * f);
  return mix(mix(h(mod(i, n)), h(mod(i + vec2(1, 0), n)), f.x), mix(h(mod(i + vec2(0, 1), n)), h(mod(i + 1., n)), f.x), f.y);
}
void main() {
  vec2 s = vec2(0.);
  for (int i = 0; i < 96; i++) {
    float t = (float(i) + .5) / 96., a = float(i) * 2.3999632;
    vec2 d = sqrt(t) * vec2(cos(a), sin(a));
    s += vec2(textureLod(uCrown, vUv + d * uDisc.x, 0.).r, textureLod(uBranch, vUv + d * uDisc.y, 0.).r);
  }
  result = vec4(s / 96., field(vUv, 5.) * .7 + field(vUv + .5, 11.) * .3, field(vUv + .37, 5.) * .7 + field(vUv + .11, 11.) * .3);
}
`;

/** What the light comes through in each scene, and the size of the sun's image for crown and branch. */
const TREES: Record<SceneId, { disc: [number, number]; crown(n: number, r: () => number): HTMLCanvasElement; branch(n: number, r: () => number): HTMLCanvasElement }> = {
  loess: { disc: [0.02, 0.1], crown: (n, r) => flecks(n, r, 34), branch: (n, r) => sprays(n, r, 3) },
  lamp: { disc: [0.02, 0.1], crown: (n, r) => flecks(n, r, 1), branch: (n, r) => sprays(n, r, 1) },
  slate: { disc: [0.5, 0.35], crown: (n, r) => flecks(n, r, 40), branch: (n, r) => sprays(n, r, 3) },
  brick: { disc: [0.02, 0.16], crown: (n, r) => flecks(n, r, 60), branch: (n, r) => sprays(n, r, 2) },

  wheat: { disc: [0.02, 0.08], crown: clear, branch: stack },

  kang: { disc: [0.065, 0.032], crown: panes, branch: cuts },

  shore: { disc: [0.02, 0.1], crown: (n, r) => flecks(n, r, 1), branch: (n, r) => sprays(n, r, 1) },

  rain: { disc: [0.02, 0.1], crown: (n, r) => flecks(n, r, 1), branch: (n, r) => sprays(n, r, 1) },

  lantern: { disc: [0.02, 0.1], crown: (n, r) => flecks(n, r, 1), branch: (n, r) => sprays(n, r, 1) },

  snow: {
    disc: [0.17, 0.07],
    crown: (n, r) => boughs(n, r, [[0.3, 7, 3], [0.26, 6, 3], [0.22, 6, 3]]),
    branch: (n, r) => boughs(n, r, [[0.26, 11, 3]]),
  },
};

const SIZE = 1024;

/** The pattern of light under the tree of one scene. There is none until it has been painted. */
export class Canopy {
  private target = new THREE.WebGLRenderTarget(SIZE, SIZE, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 4 });
  private quad: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private leaves: THREE.CanvasTexture[] = [];

  constructor(
    private renderer: THREE.WebGLRenderer,
    kind: SceneId,
  ) {
    const { crown, branch, disc } = TREES[kind];
    const uniforms = { uCrown: { value: blank as THREE.Texture }, uBranch: { value: blank as THREE.Texture }, uDisc: { value: new THREE.Vector2(...disc).divideScalar(SIDE) } };
    this.quad = new THREE.Mesh(
      new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)),
      new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        uniforms,
        vertexShader: 'out vec2 vUv; void main() { vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }',
        fragmentShader: SPREAD,
        depthTest: false,
      }),
    );
    this.quad.frustumCulled = false;
    this.into((eye) => renderer.compile(this.quad, eye));
    // While the program is being built the leaves are drawn.
    const r = seeded(kind === 'snow' ? 21 : 9);
    this.leaves = [crown, branch].map((draw) => {
      const t = new THREE.CanvasTexture(draw(SIZE, r));
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      return t;
    });
    [uniforms.uCrown.value, uniforms.uBranch.value] = this.leaves;
  }

  get texture() {
    return this.target.texture;
  }

  /** Paints it, unless that has been done. */
  paint() {
    if (!this.leaves.length) return;
    this.into((eye) => this.renderer.render(this.quad, eye));
    for (const t of this.leaves.splice(0)) t.dispose();
  }

  private into(job: (eye: THREE.Camera) => void) {
    const old = this.renderer.getRenderTarget();
    this.renderer.setRenderTarget(this.target);
    job(new THREE.Camera());
    this.renderer.setRenderTarget(old);
  }

  dispose() {
    for (const x of [this.target, this.quad.geometry, this.quad.material, ...this.leaves]) x.dispose();
  }
}
