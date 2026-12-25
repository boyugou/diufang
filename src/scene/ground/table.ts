import * as THREE from 'three';
import type { Clear, Quality } from '../types';
import { COMMON } from './common';
import { groundMaterial, type View } from './view';

/** How far the slab reaches past the playing area; there is room for a cup or a teapot. */
const MARGIN = { x: 1.75, z: 1.6 };
/** Towards the viewer it goes on at least this far, for the title is written there: further off on upright screens. */
const FRONT = { wide: 8.8, tall: 10.2 };
/** It was not set down quite straight. */
const TURN = -0.035;
const THICK = 1.5;
/** From the table top to the ground. */
const HEIGHT = 11.5;
const YARD = 48;
const GRID = 512;
/** Samples taken on the screen to blur the yard. The fewer they are, the more of it has to be painted. */
const TAPS: Record<Quality, number> = { low: 6, mid: 14, high: 28 };
/** Radius of the painted blur. */
const BLUR: Record<Quality, number> = { low: 1.3, mid: 0.8, high: 0.8 };

/** Anything further than this from the middle of the board would hang in the air. */
export const tableHalf = (c: Clear) => ({ x: c.x + MARGIN.x, z: c.z + MARGIN.z });

const rand = (k: number) => {
  const h = Math.sin(k * 127.1 + 11.7) * 43758.5453;
  return h - Math.floor(h);
};
const wave = (s: number, f: number, seed: number) => {
  const x = s * f;
  const i = Math.floor(x);
  const t = THREE.MathUtils.smoothstep(x - i, 0, 1);
  return (1 - t) * rand(i + seed) + t * rand(i + 1 + seed) - 0.5;
};

/** Half the size of the slab, and how far its middle lies in front of the board's. */
export function extent(c: Clear) {
  const { x, z } = tableHalf(c);
  const front = Math.max(z, c.z > c.x ? FRONT.tall : FRONT.wide);
  return { x, z: (front + z) / 2, mid: (front - z) / 2 };
}

/**
 * A thick slab whose edge has been knocked about for a hundred years. Going round it, each
 * place has an inset and a drop: how far the edge has been eaten into the top and the side.
 * The edge and the top are separate groups, for they need not be drawn in the same way.
 */
function slab(half: { x: number; z: number; mid: number }): THREE.BufferGeometry {
  const R = 0.8;
  const [w, d] = [half.x - R, half.z - R];
  const round = 4 * (w + d) + 2 * Math.PI * R;
  const n = Math.round(round / 0.045);
  // where the outline is at distance s along it, and which way it faces
  const outline = (s: number): [number, number, number, number] => {
    const sides: [number, number, number, number, number][] = [
      [-w, half.z, 1, 0, 2 * w],
      [half.x, d, 0, -1, 2 * d],
      [w, -half.z, -1, 0, 2 * w],
      [-half.x, -d, 0, 1, 2 * d],
    ];
    for (const [x, z, dx, dz, len] of sides) {
      if (s < len) return [x + dx * s, z + dz * s, -dz, dx];
      s -= len;
      const arc = (Math.PI / 2) * R;
      if (s < arc) {
        const a = s / R;
        const [nx, nz] = [-dz * Math.cos(a) + dx * Math.sin(a), dx * Math.cos(a) + dz * Math.sin(a)];
        const [cx, cz] = [x + dx * len + dz * R, z + dz * len - dx * R];
        return [cx + nx * R, cz + nz * R, nx, nz];
      }
      s -= arc;
    }
    return outline(0);
  };
  const chips = Array.from({ length: 34 }, (_, i) => {
    const big = rand(i * 3.3) ** 3;
    return { at: rand(i * 7.7 + 1) * round, r: 0.07 + 0.55 * big, inset: (0.05 + 0.24 * big) * (0.7 + 0.6 * rand(i + 40)), drop: (0.08 + 0.42 * big) * (0.7 + 0.8 * rand(i + 60)) };
  });

  const rows = 16;
  const pos: number[] = [];
  const lay: number[] = [];
  const along: number[] = [];
  const idx: number[] = [];
  const [c, s] = [Math.cos(TURN), Math.sin(TURN)];
  const put = (x: number, y: number, z: number, u: number | null, v: number, tx: number, tz: number) => {
    const far = z + half.mid;
    const [px, pz] = [x * c + far * s, far * c - x * s];
    pos.push(px, y, pz);
    lay.push(u ?? px, u === null ? pz : v);
    along.push(tx * c + tz * s, 0, tz * c - tx * s);
  };
  const lip: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const at = ((i % n) / n) * round;
    const [x, z, nx, nz] = outline(at);
    let inset = 0.05 + 0.03 * wave(at, 3, 5);
    let drop = 0.06 + 0.04 * wave(at, 2.2, 9);
    let broken = 0;
    for (const k of chips) {
      const u = Math.abs(((at - k.at + round * 1.5) % round) - round / 2) / k.r;
      const jag = u + 0.35 * wave(at, 9, k.at);
      if (jag >= 1) continue;
      const deep = Math.sqrt(1 - jag * jag);
      inset = Math.max(inset, k.inset * deep);
      drop = Math.max(drop, k.drop * deep);
      broken = Math.max(broken, Math.min(1, deep * 1.6));
    }
    const bulge = 0.1 * wave(at, 0.35, 21) + 0.05 * wave(at, 1.3, 33);
    for (let j = 0; j < rows; j++) {
      const t = Math.min(1, j / 7);
      const a = (t * Math.PI) / 2;
      const [ox, oy] = [inset * (1 - Math.sin(a)), drop * (1 - Math.cos(a))]; // rubbed round
      const [bx, by] = [inset * Math.cos(a), drop * Math.sin(a)]; // broken off
      let back = ox + (bx - ox) * broken + 0.05 * broken * wave(at + j * 3.1, 7, j) * Math.sin(t * Math.PI);
      let y = -(oy + (by - oy) * broken);
      if (j > 7) {
        const k = (j - 7) / (rows - 8);
        y = -drop - (THICK - drop) * k;
        back = 0.07 * (wave(at + j * 1.7, 2.6, j * 3) + 0.6 * wave(at, 6, j * 5)) + 0.25 * k ** 6;
      }
      back -= bulge;
      const [px, pz] = [x - nx * back, z - nz * back];
      if (j === 0) lip.push([px, pz]);
      // the length says how fresh the break is
      const m = 1 + broken * (j < 8 ? 1 : 0);
      put(px, y, pz, 30 + at, 30 - y, nz * m, -nx * m);
      if (i < n && j < rows - 1) {
        const q = i * rows + j;
        idx.push(q, q + 1, q + rows, q + rows, q + 1, q + rows + 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const side = g.attributes.normal;
  for (let j = 0; j < rows; j++) {
    const v = new THREE.Vector3(side.getX(j) + side.getX(n * rows + j), side.getY(j) + side.getY(n * rows + j), side.getZ(j) + side.getZ(n * rows + j)).normalize();
    for (const q of [j, n * rows + j]) side.setXYZ(q, v.x, v.y, v.z);
  }
  const normal = [...(side.array as Float32Array)];
  for (let i = 0; i <= n; i++) normal.splice(i * rows * 3, 3, 0, 1, 0);

  // the top itself, a fan round the middle
  const hub = pos.length / 3;
  const edge = idx.length;
  put(0, 0, 0, null, 0, 0, 0);
  normal.push(0, 1, 0);
  for (let i = 0; i <= n; i++) {
    put(lip[i][0], 0, lip[i][1], null, 0, 0, 0);
    normal.push(0, 1, 0);
    if (i < n) idx.push(hub, hub + 1 + i, hub + 2 + i);
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute('lay', new THREE.Float32BufferAttribute(lay, 2));
  g.setAttribute('along', new THREE.Float32BufferAttribute(along, 3));
  g.setIndex(idx);
  g.addGroup(0, edge, 0);
  g.addGroup(edge, idx.length - edge, 1);
  return g;
}

/** What lies under and around the table. */
const PAINT = /* glsl */ `
layout(location = 0) out vec4 result;
uniform vec3 uTable;         // half its size, and where its middle is
vec3 yard(vec2 p) {
  float n = fbm(p, .045, 3, 1), m = fbm(p, .21, 3, 5);
  vec3 c = mix(vec3(.155, .122, .080), vec3(.265, .215, .145), smoothstep(-.4, .5, n + .6 * m));
  // worn paving on one side, grass creeping in from the others
  vec2 q = vec2(p.x + .35 * p.y, p.y - .35 * p.x) / vec2(5.2, 2.6); q.x += .5 * mod(floor(q.y), 2.);
  vec2 f = abs(fract(q) - .5);
  float joint = smoothstep(.40, .47, max(f.x, f.y * 1.05 - .02));
  float paved = smoothstep(.02, .14, n + .010 * (p.x - 6.));
  vec3 stone = vec3(.155, .163, .160) * (.7 + .7 * rnd(ivec2(floor(q)), 0, 9).x);
  c = mix(c, mix(stone, vec3(.10, .115, .055), joint), paved);
  float green = smoothstep(.10, .34, fbm(p, .06, 3, 12) + .009 * max(length(p) - 24., 0.));
  c = mix(c, mix(vec3(.030, .055, .018), vec3(.105, .150, .040), smoothstep(-.35, .35, fbm(p, .35, 3, 15))), green);
  // fallen leaves
  for (int s = 0; s < 3; s++) {
    vec2 g = p / 1.7; ivec2 i = ivec2(floor(g)); vec2 k = rnd(i, 0, 30 + s), o = fract(g) - .2 - .6 * rnd(i, 0, 40 + s);
    float a = k.y * 6.28; o = mat2(cos(a), sin(a), -sin(a), cos(a)) * o * vec2(1., 2.1);
    if (k.x < .26) c = mix(c, mix(vec3(.42, .33, .06), vec3(.24, .27, .05), fract(k.x * 40.)), 1. - smoothstep(.20, .26, length(o)));
  }
  // light through the leaves, and the shade of the table itself
  c *= .62 + 1.5 * smoothstep(.06, .30, fbm(p, .11, 3, 20)) * smoothstep(-.1, .2, noise(p, .33, 23));
  vec2 from = p - vec2(0., uTable.z), e = max(abs(from) - uTable.xy * .92, 0.);
  c *= mix(.30, 1., smoothstep(0., 7., length(e)));
  // stone stools drawn up to it
  for (int s = 0; s < 4; s++) {
    vec2 at = s < 2 ? vec2(float(s) * 2. - 1., .12) * vec2(uTable.x + 4.4, 1.) : vec2(float(s) * 9.4 - 22., (s == 2 ? -1. : 1.) * (uTable.y + 4.6));
    float r = length(from - at);
    c *= 1. - .55 * (1. - smoothstep(2.4, 5.4, length(from - at - vec2(.7, .9))));
    c = mix(c, vec3(.235, .250, .250) * (.86 + .3 * noise(p, .5, 25)), 1. - smoothstep(2.75, 2.95, r));
  }
  return c;
}
void main() {
  vec2 p = uRect.xy + gl_FragCoord.xy * uRect.z;
  result = vec4(.25 * (yard(p + .3 * uRect.z) + yard(p - .3 * uRect.z) + yard(p + vec2(.3, -.3) * uRect.z) + yard(p + vec2(-.3, .3) * uRect.z)), 1.);
}
`;
/** As a lens focused on the board would show it. */
const SOFTEN = /* glsl */ `
precision highp float;
uniform sampler2D tSharp;
uniform float uDisc;
out vec4 result;
void main() {
  vec3 sum = vec3(0.);
  for (int i = 0; i < 90; i++) {
    float t = (float(i) + .5) / 90., a = float(i) * 2.3999632;
    sum += textureLod(tSharp, (gl_FragCoord.xy + uDisc * sqrt(t) * vec2(cos(a), sin(a))) / ${GRID}., 0.).rgb;
  }
  result = vec4(sum / 90., 1.);
}
`;

/** A stone table in a courtyard. */
export class Table {
  readonly group = new THREE.Group();
  private stone: THREE.MeshStandardMaterial;
  private slab: THREE.Mesh;
  private yard: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private sharp: THREE.WebGLRenderTarget;
  private soft: THREE.WebGLRenderTarget;
  private steps: { to: THREE.WebGLRenderTarget; quad: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> }[];
  private half = { value: new THREE.Vector3() };
  private stale = true;

  /** `lit` is the light that falls on the ground far below. If there is a `top`, it shows the top of the slab. */
  constructor(
    private renderer: THREE.WebGLRenderer,
    view: View,
    quality: Quality,
    lit: THREE.Color,
    top?: THREE.Material,
  ) {
    this.stone = groundMaterial(view, { slab: true });
    this.slab = new THREE.Mesh(new THREE.BufferGeometry(), [this.stone, top ?? this.stone]);
    this.slab.receiveShadow = true;
    const image = { depthBuffer: false, type: THREE.HalfFloatType, wrapS: THREE.MirroredRepeatWrapping, wrapT: THREE.MirroredRepeatWrapping } as const;
    [this.sharp, this.soft] = [0, 1].map(() => new THREE.WebGLRenderTarget(GRID, GRID, image));
    this.yard = new THREE.Mesh(
      new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2),
      new THREE.ShaderMaterial({
        uniforms: { tYard: { value: this.soft.texture }, uLight: { value: lit }, gHaze: view.gHaze },
        vertexShader: 'varying vec2 vP; varying vec3 vEye; void main() { vP = position.xz; vec4 e = modelViewMatrix * vec4(position, 1.); vEye = e.xyz; gl_Position = projectionMatrix * e; }',
        fragmentShader: /* glsl */ `
          uniform sampler2D tYard; uniform vec3 uLight, gHaze; varying vec2 vP; varying vec3 vEye;
          void main() {
            // The painted blur is round on the ground; what a lens makes of a point is round in the picture.
            vec2 dx = dFdx(vP), dy = dFdy(vP);
            float disc = .019 / length(dFdx(normalize(vEye)));
            float turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) * 6.2831853;
            vec3 c = vec3(0.);
            for (int i = 0; i < ${TAPS[quality]}; i++) {
              float t = sqrt((float(i) + .5) / ${TAPS[quality]}.), a = float(i) * 2.3999632 + turn;
              c += textureLod(tYard, (vP + disc * t * (cos(a) * dx + sin(a) * dy)) / ${2 * YARD}. + .5, 0.).rgb;
            }
            c /= ${TAPS[quality]}.;
            gl_FragColor = vec4(mix(c * uLight, gHaze, smoothstep(30., 170., length(vP)) * .7), 1.);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
    );
    this.yard.position.y = -HEIGHT;
    this.group.add(this.slab, this.yard);

    const step = (to: THREE.WebGLRenderTarget, fragmentShader: string, uniforms: Record<string, THREE.IUniform>) => {
      const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms, vertexShader: 'void main() { gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader, depthTest: false });
      const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m);
      quad.frustumCulled = false;
      return { to, quad };
    };
    const texel = (2 * YARD) / GRID;
    this.steps = [
      step(this.sharp, COMMON + PAINT, { uRect: { value: new THREE.Vector4(-YARD, -YARD, texel, 0) }, uPeriod: { value: 0 }, uTable: this.half }),
      step(this.soft, SOFTEN, { tSharp: { value: this.sharp.texture }, uDisc: { value: BLUR[quality] / texel } }),
    ];
  }

  /** Cuts the slab to size. */
  fit(c: Clear) {
    const { x, z, mid } = extent(c);
    if (this.half.value.distanceTo(new THREE.Vector3(x, z, mid)) < 0.01) return;
    this.half.value.set(x, z, mid);
    this.slab.geometry.dispose();
    this.slab.geometry = slab({ x, z, mid });
    this.stale = true;
  }

  private each(f: (s: Table['steps'][number]) => void) {
    const r = this.renderer;
    const old = r.getRenderTarget();
    for (const s of this.steps) {
      r.setRenderTarget(s.to);
      f(s);
    }
    r.setRenderTarget(old);
  }

  /** Starts building the programs that paint the yard. */
  compile() {
    this.each((s) => this.renderer.compile(s.quad, new THREE.Camera()));
  }

  /** Paints the yard again if the table has changed. Says whether it had. */
  paint(): boolean {
    if (!this.stale) return false;
    this.stale = false;
    this.each((s) => this.renderer.render(s.quad, new THREE.Camera()));
    return true;
  }

  dispose() {
    for (const t of [this.sharp, this.soft]) t.dispose();
    for (const m of [this.yard, ...this.steps.map((s) => s.quad)]) {
      m.geometry.dispose();
      m.material.dispose();
    }
    this.slab.geometry.dispose();
    this.stone.dispose();
  }
}
