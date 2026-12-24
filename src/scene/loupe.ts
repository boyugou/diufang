import * as THREE from 'three';

/** A spot in the window, in CSS pixels. */
export interface Spot {
  x: number;
  y: number;
}
/** What the interface leaves free of the window. */
export interface Room {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Its radius, and how far its rim stays from the middle of the finger, in CSS pixels. */
export const [R, GAP] = [72, 34];
/** Room for its shadow. */
const ROOM = 18;
/** So far apart lines look in it. */
const WIDE = 50;
/** Where they are farther apart than this on the screen, a finger hits what it means without it. */
export const NEEDED = 38;
/** Whoever only taps never sees it: seconds until it comes, and it comes and goes in as many. */
const [WAIT, COME, LEAVE] = [0.09, 0.14, 0.1];
/** A finger that has moved so far is looking for its point, and need not wait. */
const SEEKS = 7;

const VERT = /* glsl */ `
uniform float uSize;
varying vec2 vP;
void main(){ vP = position.xy*uSize; gl_Position = vec4(position.xy, -1., 1.); }`;

const FRAG = /* glsl */ `
precision highp float;
uniform float uR, uShow;
varying vec2 vP;
float hash(vec2 p){ p = fract(p*vec2(123.34, 345.45)); p += dot(p, p+34.345); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
void main(){
  float r = length(vP);
  #ifdef HOLE
  if(r < uR) discard;
  gl_FragColor = vec4(0.);
  #else
  // A ring of torn paper, like the edge of everything else that lies over the ground.
  float torn = 1.1*(noise(vP*.32)-.5) + .7*(noise(vP*.9+7.)-.5), px = fwidth(r);
  float outer = r - uR - 2.6 - torn, inner = r - uR + 1.6 - .8*torn;
  float paper = (1.-smoothstep(-px, px, outer))*smoothstep(-px, px, inner);
  float shade = .46*exp(-max(0., length(vP+vec2(0., 3.))-uR-2.)/6.)*step(0., inner);
  float deep = .34*smoothstep(uR-9., uR, r)*(1.-smoothstep(-px, px, inner));    // the ground lies a little below it
  float a = max(paper, max(shade, deep));
  gl_FragColor = vec4(mix(vec3(.05,.04,.03), vec3(.925,.910,.870)*(.96+.05*noise(vP*1.7)), paper), a*uShow);
  #endif
}`;

const { clamp, lerp } = THREE.MathUtils;
const within = (v: number, from: number, to: number) => (from > to ? (from + to) / 2 : clamp(v, from, to));

/** Where its middle goes when a finger is at `x`, `y`: above it, or to one side (1 is the right one) as far as it cannot be above. */
export function beside({ x, y }: Spot, { x0, y0, x1, y1 }: Room, side: number) {
  const [all, away] = [R + 6, R + GAP];
  const top = within(y - away, y0 + all, y1 - all);
  const aside = Math.sqrt(Math.max(0, away * away - Math.max(0, y - top) ** 2));
  const fits = (s: number) => within(x + s * aside, x0 + all, x1 - all) === x + s * aside;
  if (!fits(side) && fits(-side)) side = -side;
  return { x: within(x + side * aside, x0 + all, x1 - all), y: top, side };
}

/**
 * A magnifying glass over the finger, which hides what it is about to touch. It hangs above it, and where there is no room
 * for that, it goes round to the side. What is seen through it is drawn once more, larger, into a round hole.
 */
export class Loupe {
  /** 0 is gone, 1 is there */
  private k = 0;
  private wait = 0;
  private finger: Spot | null = null;
  private at: Spot = { x: 0, y: 0 };
  /** the side it goes to when it cannot be above */
  private side = 1;
  private uniforms = { uSize: { value: R + ROOM }, uR: { value: R }, uShow: { value: 0 } };
  private eye = new THREE.Camera();
  private hole: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private rim: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;

  constructor() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], 3)).setIndex([0, 1, 2, 2, 1, 3]);
    const make = (o: THREE.ShaderMaterialParameters) => {
      const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: VERT, fragmentShader: FRAG, ...o }));
      m.frustumCulled = false;
      return m;
    };
    // Nearer than anything can be, and invisible: whatever is drawn after it shows only where it is not.
    this.hole = make({ defines: { HOLE: 1 }, colorWrite: false, depthFunc: THREE.AlwaysDepth });
    this.rim = make({ transparent: true, depthTest: false, depthWrite: false });
  }

  /** what has to be built before it is first seen */
  get parts() {
    return [this.hole, this.rim];
  }
  get shown() {
    return this.k > 0;
  }

  /** A finger is at this spot of a window as wide as `w`; or none is, or it needs no help. */
  follow(finger: Spot | null, w: number) {
    if (finger && !this.finger) {
      this.wait = WAIT;
      this.at = { ...finger };
      if (!this.shown) this.side = finger.x < w / 2 ? 1 : -1;
    }
    this.finger = finger && { ...finger };
    if (finger && Math.hypot(finger.x - this.at.x, finger.y - this.at.y) > SEEKS) this.wait = 0;
    if (finger && !this.wait) this.at = { ...finger };
  }

  /** True while it comes or goes. With `atOnce` it is simply there. */
  update(dt: number, atOnce = false): boolean {
    const was = this.k;
    if (this.finger && this.wait > 0) this.wait = Math.max(0, this.wait - dt);
    else {
      if (this.finger) this.at = { ...this.finger };
      this.k = clamp(was + (this.finger ? dt / COME : -dt / LEAVE) * (atOnce ? 99 : 1), 0, 1);
    }
    return this.k !== was;
  }

  /**
   * Gets ready to draw what is seen through it over the picture, in a window as high as `h` where lines are `gap` apart, and
   * tells which part of the window that is: a square that begins at x and y, and looks so many times larger in there.
   */
  open(renderer: THREE.WebGLRenderer, h: number, room: Room, gap: number) {
    const k = 1 - (1 - this.k) ** 3;
    const to = beside(this.at, room, this.side);
    this.side = to.side;
    const [x, y] = [lerp(this.at.x, to.x, k), lerp(this.at.y, to.y, k)];
    const half = R + ROOM;
    this.uniforms.uR.value = R * (0.35 + 0.65 * k);
    this.uniforms.uShow.value = Math.min(1, this.k * 2);
    const box = [x - half, h - y - half, half * 2, half * 2] as const;
    renderer.setViewport(...box);
    renderer.setScissor(...box);
    renderer.setScissorTest(true);
    renderer.autoClear = false;
    renderer.clearDepth();
    renderer.render(this.hole, this.eye);
    const times = Math.max(1.4, WIDE / gap);
    return { x: this.at.x - half / times, y: this.at.y - half / times, side: (half * 2) / times, times };
  }

  /** Puts its rim round it, and leaves the renderer as it was. */
  close(renderer: THREE.WebGLRenderer, w: number, h: number) {
    renderer.render(this.rim, this.eye);
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, w, h);
    renderer.autoClear = true;
  }

  dispose() {
    this.hole.geometry.dispose();
    for (const m of this.parts) m.material.dispose();
  }
}
