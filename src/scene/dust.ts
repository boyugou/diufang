import * as THREE from 'three';
import type { Look } from './types';

const MAX = 420;

const VERT = /* glsl */ `
attribute vec3 aVel; attribute vec4 aLife; // birth, seconds, size, seed
uniform float uTime, uScale;
varying float vK; varying float vSeed; varying float vGrit;
void main(){
  float t = uTime - aLife.x; vK = t/aLife.y; vSeed = aLife.w; vGrit = step(aLife.z, .05);
  vec3 p = position;
  if(vGrit>.5){ p += aVel*t; p.y = max(.012, p.y - 5.2*t*t); }
  else { float drag = (1.-exp(-3.6*t))/3.6; p += aVel*drag; p.y += .05*t; }
  vec4 mv = modelViewMatrix*vec4(p,1.);
  gl_Position = projectionMatrix*mv;
  float size = vGrit>.5 ? aLife.z : aLife.z*(.35+1.25*(1.-exp(-3.*vK)));
  gl_PointSize = (vK<0.||vK>1.) ? 0. : size*uScale/-mv.z;
  // Every puff faces the viewer, and the ground would cut off its lower part in a straight line.
  // So for its depth it is as much nearer as that part needs to lie on the ground.
  vec3 up = (viewMatrix*vec4(0.,1.,0.,0.)).xyz;
  vec4 near = projectionMatrix*vec4(mv.xy, mv.z + max(0., .5*size*up.y + .02 - p.y)/max(.2, up.z), 1.);
  gl_Position.z = near.z/near.w*gl_Position.w;
}`;
const FRAG = /* glsl */ `
precision highp float;
uniform vec3 uColor; varying float vK; varying float vSeed; varying float vGrit;
float hash(vec2 p){ p = fract(p*vec2(123.34, 345.45)); p += dot(p, p+34.345); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
void main(){
  vec2 p = gl_PointCoord*2.-1.; float r = length(p);
  if(vGrit>.5){ if(r>.9+.3*noise(p*3.+vSeed*50.)-.15) discard; gl_FragColor = vec4(uColor*(.55-.35*p.y), smoothstep(1.,.7,vK)); }
  else {
    float n = noise(p*2.4+vSeed*40.)*.6 + noise(p*5.5+vSeed*90.)*.4;
    float a = smoothstep(1., .1, r + (n-.5)*.9);
    a *= smoothstep(0.,.08,vK) * pow(1.-vK, 1.6) * .34;
    gl_FragColor = vec4(uColor*(1.02+.16*(.5-n)-.12*p.y), a);
  }
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** Puffs of fine dust and a few flying crumbs. Simulated entirely in the vertex shader. */
export class Dust {
  readonly points: THREE.Points;
  private mat: THREE.ShaderMaterial;
  private next = 0;
  private time = 0;
  private until = 0;
  private amount = 1;
  /** how large the stones are that raise it, and the lines that are drawn */
  size = 1;

  constructor() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX * 3), 3));
    g.setAttribute('aVel', new THREE.BufferAttribute(new Float32Array(MAX * 3), 3));
    g.setAttribute('aLife', new THREE.BufferAttribute(new Float32Array(MAX * 4).fill(-1e3), 4));
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      uniforms: { uTime: { value: 0 }, uScale: { value: 1000 }, uColor: { value: new THREE.Color() } },
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
  }

  setLook(look: Look) {
    this.amount = look.dustAmount;
    this.mat.uniforms.uColor.value.copy(look.dust).multiplyScalar(look.dark ? 0.35 : 1);
  }
  /** Pixels that one world unit covers at distance 1. */
  setScale(s: number) {
    this.mat.uniforms.uScale.value = s;
  }

  private emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, seconds: number, size: number) {
    const g = this.points.geometry;
    const k = this.size;
    const i = this.next;
    this.next = (i + 1) % MAX;
    g.attributes.position.setXYZ(i, x, y * k, z);
    g.attributes.aVel.setXYZ(i, vx * k, vy * k, vz * k);
    g.attributes.aLife.setXYZW(i, this.time, seconds, size * k, Math.random());
    for (const a of ['position', 'aVel', 'aLife']) g.attributes[a].needsUpdate = true;
    this.until = Math.max(this.until, this.time + seconds);
  }

  /** Something landed: dust rolls outwards along the ground, a few crumbs jump. */
  puff(at: THREE.Vector3, strength = 1, radius = 0.26) {
    const n = Math.round(15 * strength * this.amount);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.7;
      const v = (0.55 + Math.random() * 0.75) * strength;
      this.emit(at.x + Math.cos(a) * radius, 0.03, at.z + Math.sin(a) * radius, Math.cos(a) * v, 0.1 + Math.random() * 0.22, Math.sin(a) * v, 0.6 + Math.random() * 0.55, 0.3 + Math.random() * 0.3);
    }
    for (let i = 0; i < Math.round(6 * strength * this.amount); i++) {
      const a = Math.random() * Math.PI * 2;
      const v = 0.5 + Math.random() * 0.9;
      this.emit(at.x + Math.cos(a) * radius, 0.02, at.z + Math.sin(a) * radius, Math.cos(a) * v, 0.8 + Math.random() * 1.1, Math.sin(a) * v, 0.5 + Math.random() * 0.3, 0.018 + Math.random() * 0.022);
    }
  }
  /** A light trail behind something pushed or scratched along the ground. */
  trail(at: THREE.Vector3, strength = 0.5) {
    if (Math.random() > strength * this.amount) return;
    const a = Math.random() * Math.PI * 2;
    this.emit(at.x, 0.02, at.z, Math.cos(a) * 0.2, 0.14, Math.sin(a) * 0.2, 0.5 + Math.random() * 0.4, 0.18 + Math.random() * 0.16);
  }

  update(dt: number) {
    this.time += dt;
    this.mat.uniforms.uTime.value = this.time;
    return this.time < this.until;
  }
  dispose() {
    this.points.geometry.dispose();
    this.mat.dispose();
  }
}
