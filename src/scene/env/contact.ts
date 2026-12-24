import * as THREE from 'three';
import type { Quality } from '../types';

const SIZE: Record<Quality, number> = { low: 256, mid: 512, high: 512 };
const TAPS: Record<Quality, number> = { low: 36, mid: 40, high: 56 };

/**
 * The darkness under and around whatever stands on the ground. It is there without any
 * sun, and without it things in the shade seem to float.
 *
 * three draws a depth map from straight above, as it would for a shadow; from the height
 * of what hangs over each spot we work out how much of the sky it hides.
 */
export class Contact {
  readonly map: THREE.WebGLRenderTarget;
  private span = { value: 8 };
  private light = new THREE.DirectionalLight();
  private quad: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private eye = new THREE.Camera();
  private static TOP = 3;

  constructor(
    private renderer: THREE.WebGLRenderer,
    quality: Quality,
  ) {
    const size = SIZE[quality];
    this.map = new THREE.WebGLRenderTarget(size, size, { depthBuffer: false, format: THREE.RedFormat });
    this.map.scissor.set(0, 0, 1, 1);
    const l = this.light;
    l.position.set(0, Contact.TOP, 0);
    l.shadow.mapSize.setScalar(size);
    l.shadow.bias = 0;
    const cam = l.shadow.camera;
    cam.near = 0.01;
    cam.far = Contact.TOP + 0.2;
    l.updateMatrixWorld();
    l.target.updateMatrixWorld();
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.quad = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        uniforms: { uDepth: { value: null }, uHalf: this.span, uView: { value: l.shadow.matrix } },
        defines: { TAPS: TAPS[quality] },
        vertexShader: 'varying vec2 vUv; void main() { vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }',
        fragmentShader: FRAG,
        depthTest: false,
        depthWrite: false,
      }),
    );
    this.quad.frustumCulled = false;
  }

  /** Half-side of the square that is covered. */
  get half() {
    return this.span.value;
  }
  set half(h: number) {
    this.span.value = h;
    Object.assign(this.light.shadow.camera, { left: -h, right: h, top: h, bottom: -h });
    this.light.shadow.camera.updateProjectionMatrix();
  }

  /** Starts building the program without waiting for it. */
  compile() {
    const old = this.renderer.getRenderTarget();
    this.renderer.setRenderTarget(this.map);
    this.renderer.compile(this.quad, this.eye);
    this.renderer.setRenderTarget(old);
  }

  /**
   * Draws the shadows that `lamp` throws, and with `under` also those under things. Both are done
   * in one go, for three can only draw a shadow map in the middle of drawing something else.
   */
  update(scene: THREE.Scene, camera: THREE.Camera, props: THREE.Object3D, lamp: THREE.Light, under: boolean) {
    const r = this.renderer;
    this.quad.onBeforeRender = () => {
      const draw = (l: THREE.Light) => {
        r.shadowMap.needsUpdate = true;
        r.shadowMap.render([l], scene, camera);
      };
      draw(lamp);
      if (!under) return;
      // Props bring their own.
      props.visible = false;
      draw(this.light);
      props.visible = true;
      this.quad.material.uniforms.uDepth.value = this.light.shadow.map!.texture;
    };
    this.map.scissorTest = !under;
    const old = r.getRenderTarget();
    r.setRenderTarget(this.map);
    r.render(this.quad, this.eye);
    r.setRenderTarget(old);
  }

  dispose() {
    this.map.dispose();
    this.light.shadow.dispose();
    this.quad.geometry.dispose();
    this.quad.material.dispose();
  }
}

const FRAG = /* glsl */ `
#include <packing>
uniform sampler2D uDepth;
uniform float uHalf;
uniform mat4 uView;
varying vec2 vUv;
void main() {
  vec2 p = (vUv * 2. - 1.) * uHalf;
  vec2 uv = (uView * vec4(p.x, 0., p.y, 1.)).xy;
  float hidden = 0.;
  const float R = .95;
  float turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) * 6.2831853;
  for (int i = 0; i < TAPS; i++) {
    float t = (float(i) + .5) / float(TAPS), a = float(i) * 2.3999632 + turn;
    float r = R * t * t;     // most of them near by, or a thread would be missed as often as found
    vec2 d = r * vec2(cos(a), sin(a));
    float z = unpackRGBAToDepth(texture2D(uDepth, uv + vec2(d.x, d.y) / (2. * uHalf)));
    if (z >= .9999) continue;
    float h = max(${(3).toFixed(1)} - .01 - z * 3.19, .035);
    // share of the sky covered by a small patch at height h, distance r, weighted by its slant
    float h2 = h * h, q = h2 + r * r;
    hidden += h2 / (3.1415927 * q * q) * (6.2831853 * r * 2. * R * t / float(TAPS));
  }
  gl_FragColor = vec4(1. - min(hidden, 1.));
}
`;
