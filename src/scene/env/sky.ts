import * as THREE from 'three';

/** What is overhead and all round, as polished things mirror it. */
export interface Sky {
  zenith: string;
  horizon: string;
  ground: string;
  /** colour of the air round the sun */
  glow: string;
  /** how much of the upper sky is hidden by a tree, and its colour */
  tree: number;
  leaf: string;
  level: number;
}

/** Side of a face of the sharpest copy. */
const SIDE = 128;

/**
 * three has a generator for this, which needs three programs and thirty passes, and has to
 * wait for each. All of the sky is known beforehand, so one pass can do it: each texel
 * finds out which way it looks and averages over as much of the sky as a surface of its
 * roughness mirrors. The layout is the one that `textureCubeUV` reads.
 */
const FRAG = /* glsl */ `
uniform vec3 uZenith, uHorizon, uGround, uGlow, uLeaf, uSun;
uniform float uTree, uLevel;
float h(vec3 p) { p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float vn(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  #define C(a, b, c) h(i + vec3(a, b, c))
  return mix(mix(mix(C(0,0,0), C(1,0,0), f.x), mix(C(0,1,0), C(1,1,0), f.x), f.y), mix(mix(C(0,0,1), C(1,0,1), f.x), mix(C(0,1,1), C(1,1,1), f.x), f.y), f.z);
}
vec3 sky(vec3 d) {
  float up = d.y;
  vec3 c = mix(uHorizon, uZenith, pow(max(up, 0.), .55));
  float s = max(dot(d, uSun), 0.);
  c += uGlow * (.35 * pow(s, 6.) + 2.5 * pow(s, 90.));
  if (uTree > 0.) {
    float n = .6 * vn(d * 5.) + .3 * vn(d * 13.) + .1 * vn(d * 31.);
    float crown = smoothstep(.05, .5, up + .5 * (n - .5)) * smoothstep(.30, .44, n + .16 * uTree);
    vec3 leaf = uLeaf * (.45 + 1.1 * vn(d * 9. + 4.) + 1.6 * pow(s, 4.));
    c = mix(c, leaf, crown * uTree);
  }
  return mix(c, uGround, smoothstep(.015, -.05, up)) * uLevel;
}

const float ROUGH[6] = float[6](.125, .215, .35, .446, .526, .582);

void main() {
  // The copies stand on top of each other, each with half the side of the one before and a little
  // softer. The smallest is followed by six that are as small as itself.
  vec2 at = gl_FragCoord.xy;
  float side = ${SIDE}., soft = 0.;
  while (side > 16. && at.y > 2. * side) { at.y -= 2. * side; side *= .5; soft = 1. / side; }
  if (side == 16. && at.x > 48.) { soft = ROUGH[int(min(at.x / 48., 6.)) - 1]; at.x = mod(at.x, 48.); }
  vec2 cell = min(floor(at / side), vec2(2., 1.));
  vec2 uv = 2. * (at - cell * side - 1.) / (side - 2.) - 1.;
  float face = cell.x + 3. * cell.y;
  vec3 d = normalize(
    face == 0. ? vec3(1., uv.y, uv.x) : face == 1. ? vec3(-uv.x, 1., -uv.y) : face == 2. ? vec3(-uv.x, uv.y, 1.) :
    face == 3. ? vec3(-1., uv.y, -uv.x) : face == 4. ? vec3(-uv.x, -1., uv.y) : vec3(uv, -1.));
  vec3 a = normalize(cross(d, abs(d.y) < .9 ? vec3(0., 1., 0.) : vec3(1., 0., 0.))), b = cross(d, a);
  int n = soft == 0. ? 1 : soft < .1 ? 24 : 240;
  vec3 sum = vec3(0.);
  for (int i = 0; i < n; i++) {
    float away = soft * sqrt(-2. * log(1. - (float(i) + .5) / float(n))), turn = float(i) * 2.3999632;
    sum += sky(d * cos(away) + (a * cos(turn) + b * sin(turn)) * sin(away));
  }
  gl_FragColor = vec4(sum / float(n), 1.);
}
`;

/** Reflections for one scene. There are none until they have been painted. */
export class SkyMap {
  private target: THREE.WebGLRenderTarget;
  private quad: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private eye = new THREE.Camera();
  private blank = true;

  constructor(
    private renderer: THREE.WebGLRenderer,
    sky: Sky,
    sun: THREE.Vector3,
  ) {
    this.target = new THREE.WebGLRenderTarget(3 * SIDE, 4 * SIDE, { type: THREE.HalfFloatType, depthBuffer: false });
    this.target.texture.mapping = THREE.CubeUVReflectionMapping;
    const v = (c: string) => ({ value: new THREE.Color(c) });
    this.quad = new THREE.Mesh(
      new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)),
      new THREE.ShaderMaterial({
        depthTest: false,
        depthWrite: false,
        uniforms: { uZenith: v(sky.zenith), uHorizon: v(sky.horizon), uGround: v(sky.ground), uGlow: v(sky.glow), uLeaf: v(sky.leaf), uSun: { value: sun }, uTree: { value: sky.tree }, uLevel: { value: sky.level } },
        vertexShader: 'void main() { gl_Position = vec4(position.xy, 0., 1.); }',
        fragmentShader: FRAG,
      }),
    );
    this.quad.frustumCulled = false;
    this.into(() => renderer.compile(this.quad, this.eye));
  }

  get texture() {
    return this.target.texture;
  }

  /** Paints it, unless that has been done. */
  paint() {
    if (!this.blank) return;
    this.blank = false;
    this.into(() => this.renderer.render(this.quad, this.eye));
  }

  private into(job: () => void) {
    const old = this.renderer.getRenderTarget();
    this.renderer.setRenderTarget(this.target);
    job();
    this.renderer.setRenderTarget(old);
  }

  dispose() {
    this.target.dispose();
    this.quad.geometry.dispose();
    this.quad.material.dispose();
  }
}
