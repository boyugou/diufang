import * as THREE from 'three';
import { shadeUniforms } from '../shade';

/** For materials of paper with a candle behind it. */
export const BEHIND = {
  vertexPars: 'attribute vec4 aWhat; varying vec4 vWhat; varying vec3 vAt, vTo;',
  vertex: 'vWhat = aWhat; vAt = (modelMatrix*vec4(position, 1.)).xyz; vTo = mat3(modelMatrix)*normal;',
  fragment: /* glsl */ `
    varying vec4 vWhat; varying vec3 vAt, vTo;
    uniform vec3 uFire; uniform float uBurn;
    // How much of its light comes through the paper: as much as falls on it from behind, and most where one looks at the flame itself.
    float behind(vec3 eye, float blur){
      vec3 l = vAt-uFire, past = l-eye*dot(l, eye); float d2 = dot(l, l)+.02;
      return uBurn*(max(dot(normalize(vTo), l), 0.)/(d2*sqrt(d2)) + .9*exp(-dot(past, past)*blur));
    }`,
};

/** The flame in a small lantern: it lights the paper from behind, and the ground and the things round about. */
export class Candle {
  readonly uniforms = { uFire: { value: new THREE.Vector3() }, uBurn: { value: 1 } };
  private light = new THREE.Color();
  private size = 1;

  constructor(
    /** which of the two small lanterns that `shade` knows */
    private i: 0 | 1,
    colour: string,
    power: number,
    /** how much of the light right below is caught by what the candle stands on */
    private foot: number,
  ) {
    this.light.set(colour).multiplyScalar(power);
  }

  /** Where it burns, in the world. A lantern that has made room for words has no `size`, and gives no light. */
  put(at: THREE.Vector3, size = this.size) {
    this.size = size;
    this.uniforms.uFire.value.copy(at);
    shadeUniforms.shLamp.value[this.i].set(at.x, at.y, at.z, this.foot);
    this.burn(null);
  }

  /** Behind paper there is hardly a draught, and a candle only breathes. */
  burn(time: number | null) {
    const t = (time ?? 0) + this.i * 7.7;
    const k = time === null ? 1 : 1 + 0.035 * Math.sin(t * 5.3) + 0.03 * Math.sin(t * 8.9 + 1) + 0.05 * Math.sin(t * 1.7 + 2);
    this.uniforms.uBurn.value = k;
    shadeUniforms.shLampLight.value[this.i].copy(this.light).multiplyScalar(k * this.size);
  }
}
