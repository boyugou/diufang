import * as THREE from 'three';
import { LAYER } from '../ground/plate';
import { shadeUniforms } from '../shade';
import type { Quality } from '../types';

/** One lantern that hangs above the picture. */
export interface Hanging {
  at: [number, number, number];
  /** the middle of the pool of light that it makes on the ground, and how far out that is still a third as bright */
  pool: [number, number, number];
  colour: string;
  power: number;
  /** the middle of the ground on which its shadows are drawn */
  aim: [number, number];
}

export interface LanternLight {
  /** how dark the shadows are, for some light comes back from all around */
  shadow: number;
  /** how large a lantern is, for so soft are its shadows */
  radius: number;
  hang: Hanging[];
}

/** Texels along one side: of the drawings of all that throws a shadow, and of the shadows on the ground. */
const SIZE: Record<Quality, { drawn: number[]; soft: number }> = {
  low: { drawn: [1024, 512], soft: 640 },
  mid: { drawn: [1536, 1024], soft: 1024 },
  high: { drawn: [2048, 1536], soft: 1280 },
};
const [NEAR, FAR] = [3, 40];
/** Half the angle under which a lantern sees the ground on which its shadows are drawn. */
const ANGLE = 0.69;
/** Half the side of the ground on which shadows show. */
const HALF = 10.5;
/** What throws a shadow on the board is about so high. */
const STONE = 0.3;

/**
 * How far a lantern has swung at a moment, x and z. The wind comes in long breaths, and between them it
 * only turns a little on its string.
 */
export function sway(i: number, time: number, out: THREE.Vector2): THREE.Vector2 {
  const t = time + i * 5.3;
  const breath = Math.max(0, 0.42 + 0.4 * Math.sin(t * 0.19) + 0.3 * Math.sin(t * 0.43 + 1.3));
  const a = 0.12 + 1.15 * breath * breath;
  const [w, turn] = [2.05 - 0.23 * i, 0.35 + 0.25 * Math.sin(t * 0.11)];
  const [along, across] = [a * (Math.sin(t * w) + 0.35 * breath), 0.3 * a * Math.sin(t * w * 0.87 + 1)];
  return out.set(along * Math.cos(turn) - across * Math.sin(turn), along * Math.sin(turn) + across * Math.cos(turn));
}

/**
 * The light of red lanterns that hang out of the picture. To three they are spotlights, so that all that throws a shadow
 * is drawn in one go; `shade` has them shed their light all around.
 */
export class Lanterns {
  readonly group = new THREE.Group();
  readonly lights: THREE.SpotLight[] = [0, 1].map(() => new THREE.SpotLight());
  /** the light that is left on the ground, one for each lantern */
  private soft: THREE.WebGLRenderTarget[] = [];
  private spec: LanternLight | null = null;
  /** Those whose shadows are no longer good. The one that has waited longest comes first. */
  private due: THREE.SpotLight[] = [];
  private drawn = new Map<THREE.SpotLight, THREE.Matrix4>();
  private by = new THREE.Vector2();
  private shift = new THREE.Matrix4();
  private eye = new THREE.Camera();
  private quad = new THREE.Mesh(
    new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)),
    new THREE.ShaderMaterial({
      uniforms: { uDepth: { value: null }, uView: { value: new THREE.Matrix4() }, uLamp: { value: new THREE.Vector4() } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: SOFT,
      depthTest: false,
      depthWrite: false,
    }),
  );

  constructor(private renderer: THREE.WebGLRenderer) {
    this.quad.frustumCulled = false;
    for (const l of this.lights) {
      l.castShadow = true;
      l.angle = ANGLE;
      Object.assign(l.shadow.camera, { near: NEAR, far: FAR });
      l.shadow.bias = -0.0006;
      l.shadow.normalBias = 0.01;
      l.layers.enable(LAYER);
      this.group.add(l, l.target);
    }
  }

  hang(spec: LanternLight) {
    this.spec = spec;
    this.lights.forEach((l, i) => {
      l.color.set(spec.hang[i].colour);
      l.intensity = spec.hang[i].power;
      l.shadow.intensity = spec.shadow;
    });
    shadeUniforms.shLantern.value.set(1 / (2 * HALF), spec.shadow, spec.radius);
    this.swing(null);
    this.forget();
    this.compile();
  }

  /** Makes room for the shadows. */
  size(q: Quality) {
    const { drawn, soft } = SIZE[q];
    this.lights.forEach((l, i) => {
      l.shadow.mapSize.setScalar(drawn[i]);
      l.shadow.dispose();
      l.shadow.map = null;
    });
    for (const t of this.soft) t.dispose();
    this.soft = this.lights.map(() => new THREE.WebGLRenderTarget(soft, soft, { depthBuffer: false, format: THREE.RedFormat }));
    shadeUniforms.shSoft.value = this.soft.map((t) => t.texture);
    this.forget();
    if (this.spec) this.compile();
  }

  private forget() {
    this.drawn.clear();
    this.due = [...this.lights];
  }

  /** Starts building the program without waiting for it. */
  private compile() {
    const old = this.renderer.getRenderTarget();
    this.renderer.setRenderTarget(this.soft[0]);
    this.renderer.compile(this.quad, this.eye);
    this.renderer.setRenderTarget(old);
  }

  /**
   * Whose shadows have to be drawn now. While something keeps moving they take turns, so that a picture costs no more
   * than one with a single sun, and nobody sees that one shadow is a sixtieth of a second behind the other.
   */
  turn(changed: boolean): THREE.SpotLight[] {
    if (changed) this.due.push(...this.lights.filter((l) => !this.due.includes(l)));
    return this.due.splice(0, this.drawn.size ? 1 : 2);
  }

  /** One of them has to be drawn with the next picture. */
  get waiting() {
    return this.due.length > 0;
  }

  /** Draws shadows as they fall when the air is still. `job` is to draw all that throws one. */
  draw(l: THREE.SpotLight, job: () => void) {
    const { renderer: r, quad } = this;
    const i = this.lights.indexOf(l);
    const { at } = this.spec!.hang[i];
    const [x, z] = [l.position.x - at[0], l.position.z - at[2]];
    this.put(i, 0, 0);
    l.updateMatrixWorld();
    l.target.updateMatrixWorld();
    job();
    this.drawn.set(l, l.shadow.matrix.clone());
    const u = quad.material.uniforms;
    u.uDepth.value = l.shadow.map!.texture;
    u.uView.value.copy(l.shadow.matrix);
    u.uLamp.value.set(...at, this.spec!.radius);
    const old = r.getRenderTarget();
    r.setRenderTarget(this.soft[i]);
    r.render(quad, this.eye);
    r.setRenderTarget(old);
    this.put(i, x, z);
  }

  /** Lets the wind move them, or hangs them still. */
  swing(time: number | null) {
    for (let i = 0; i < this.lights.length; i++) {
      if (time === null) this.by.set(0, 0);
      else sway(i, time, this.by);
      this.put(i, this.by.x, this.by.y);
    }
  }

  /**
   * Shadows go the other way than the light. All that throws one is low and nearly equally high, so the drawing of
   * them is only moved along and need not be made again for every picture.
   */
  private put(i: number, x: number, z: number) {
    const { at, aim, pool } = this.spec!.hang[i];
    const l = this.lights[i];
    l.position.set(at[0] + x, at[1], at[2] + z);
    l.target.position.set(aim[0] + x, 0, aim[1] + z);
    shadeUniforms.shHang.value[i].copy(l.position);
    shadeUniforms.shPool.value[i].set(pool[0] + x, pool[1] + z, pool[2]);
    const k = STONE / (at[1] - STONE);
    const drawn = this.drawn.get(l);
    if (drawn) l.shadow.matrix.copy(drawn).multiply(this.shift.makeTranslation(x * k, 0, z * k));
    shadeUniforms.shSwing.value[i].set(x * k, z * k);
  }

  dispose() {
    for (const x of [...this.lights, ...this.soft, this.quad.geometry, this.quad.material]) x.dispose();
  }
}

/**
 * How much of a lantern is seen from each spot on the ground. From the drawing made for its shadows we know how high
 * what hides it is. The higher that is, the wider around does it still hide a part: at the foot of a stone a shadow is
 * sharp, and at its end it is soft.
 */
const SOFT = /* glsl */ `
#include <packing>
uniform sampler2D uDepth;
uniform mat4 uView;
uniform vec4 uLamp;       // where it hangs, and how large it is
varying vec2 vUv;
const int TAPS = 44;
const float WIDE = .62;
void main() {
  vec2 p = (vUv * 2. - 1.) * ${HALF.toFixed(1)};
  vec4 mid = uView * vec4(p.x, 0., p.y, 1.);
  vec2 to = uLamp.xz - p, along = normalize(to), side = vec2(-along.y, along.x);
  along *= length(vec3(to, uLamp.y)) / uLamp.y;           // seen from the ground a round lantern is long in this direction
  float hidden = 0., turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) * 6.2831853;
  for (int i = 0; i < TAPS; i++) {
    float t = (float(i) + .5) / float(TAPS), a = float(i) * 2.3999632 + turn, r = WIDE * t * t;
    vec2 o = r * (cos(a) * side + sin(a) * along);
    vec4 c = mid + uView[0] * o.x + uView[2] * o.y;
    float d = unpackRGBAToDepth(texture2D(uDepth, c.xy / c.w));
    float high = uLamp.y * (1. - ${(NEAR * FAR).toFixed(1)} / ((${FAR.toFixed(1)} - d * ${(FAR - NEAR).toFixed(1)}) * c.w));
    if (d > .9999 || high < .012) continue;
    float reach = clamp(uLamp.w * high / (uLamp.y - high), .022, WIDE * .8);
    hidden += (1. - smoothstep(.75, 1.25, r / reach)) * 4. * WIDE * WIDE * t * t * t / (float(TAPS) * reach * reach);
  }
  vec2 e = abs(vUv * 2. - 1.);
  gl_FragColor = vec4(1. - min(hidden, 1.) * (1. - smoothstep(.94, .99, max(e.x, e.y))));
}
`;
