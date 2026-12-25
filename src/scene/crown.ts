// What the light falls through on its way to the board: the crown of a tree, and the branches near the ground.
import * as THREE from 'three';
import { blank } from './shade';

type Draw = (n: number, r: () => number) => HTMLCanvasElement;
export interface Tree {
  /** the size of the sun's image for crown and branch */
  disc: [number, number];
  /** Black where no light comes through, and white where all of it does. */
  crown: Draw;
  branch: Draw;
  seed?: number;
}

/** units across one repeat */
export const SIDE = 16;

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
export class Tile {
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

/** No leaf and no bough. */
export const empty = () => new Tile(4, '#fff').canvas;

/** Every gap in the crown throws a round image of the sun; where many overlap there is a patch of light. */
export function flecks(n: number, r: () => number, clusters: number): HTMLCanvasElement {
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
export function sprays(n: number, r: () => number, many: number): HTMLCanvasElement {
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

const SIZE = 1024;

/** The pattern of light under the tree of one place. There is none until it has been painted. */
export class Canopy {
  private target = new THREE.WebGLRenderTarget(SIZE, SIZE, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 4 });
  private quad: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private leaves: THREE.CanvasTexture[] = [];

  constructor(
    private renderer: THREE.WebGLRenderer,
    { disc, crown, branch, seed = 9 }: Tree,
  ) {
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
    const r = seeded(seed);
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
