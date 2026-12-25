import * as THREE from 'three';
import { MOODS } from '../env/moods';
import { paperCut, type Motif } from '../papercuts';
import { shadeUniforms } from '../shade';
import type { Quality } from '../types';
import { BAR, COLUMNS, CUTS, FRAME, LIGHTS, MAT, PANE, pane, ROWS, SILL, TURN, WALL } from '../window';
import { EDGE, type Cut } from './lacquer';
import { TILE } from './painter';
import type { View } from './view';

// Everything round the table on the kang: the mat, the wall with the window in it, and what lies there. All of it
// is far from the board and lit by the window alone, so it works out its light by itself, which is cheap enough for
// the slowest machine. Places are given in the room, whose x runs along the wall; see `window.ts`.

/** The inner face of the wall. The window sits deeper, behind a sill. */
export const FACE = WALL + 1.5;
/** The wall at the end of the kang. */
export const END = 21;
const TOP = SILL + ROWS * PANE + FRAME;

const v3 = (v: THREE.Vector3) => `vec3(${v.toArray().map((k) => k.toFixed(5)).join(', ')})`;
const sun = new THREE.Vector3(...MOODS.kang.sun).normalize();
const light = new THREE.Color(MOODS.kang.sunlight).multiplyScalar(MOODS.kang.power / Math.PI);
const [crown, branch] = [MOODS.kang.crown[1], MOODS.kang.branch[1]].map((k) => k.toFixed(3));

/** Light as it is anywhere in the room: the sun through the panes, the glow of the paper, and what comes back from the walls. */
export const DAYLIGHT = /* glsl */ `
uniform sampler2D shTex;
uniform vec3 shU, shV;
uniform vec4 shForm;
const vec3 SUN = ${v3(sun)};
vec3 sunAt(vec3 w) {
  vec2 t = texture2D(shTex, vec2(dot(w, shU), dot(w, shV)) * shForm.x).rg;
  float pasted = 1. - t.g;
  return ${v3(new THREE.Vector3(light.r, light.g, light.b))} * mix(1., t.r, ${crown}) * (1. - ${branch} * pasted) * mix(vec3(1.), vec3(1.55, .72, .58), pasted);
}
// The two windows as lamps, seen from \`p\` in the room, for a surface that faces \`n\`.
float glowAt(vec3 p, vec3 n) {
  float sum = 0.;
  for (int i = 0; i < 2; i++) {
    vec3 l = (i == 0 ? vec3(-10.3, 6., ${WALL.toFixed(1)}) : vec3(1.5, 6., ${WALL.toFixed(1)})) - p;
    float d2 = dot(l, l);
    l /= sqrt(d2);
    sum += (i == 0 ? 210. : 105.) * max(dot(n, l) * .85 + .15, 0.) * max(-l.z, 0.) / (d2 * 3.14 + 60.);
  }
  return sum;
}
const vec3 PAPER = vec3(1., .90, .74);
const vec3 BOUNCE = vec3(.230, .155, .078);      // what the mat in the sun throws back
vec3 ambient(vec3 p, vec3 n) {
  return vec3(.200, .165, .128) * (1. + .35 * n.y) + PAPER * .62 * glowAt(p, n);
}
float hash2(vec2 p) { vec3 q = fract(p.xyx * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise2(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash2(i), hash2(i + vec2(1, 0)), f.x), mix(hash2(i + vec2(0, 1)), hash2(i + 1.), f.x), f.y);
}
`;

const VERTEX = /* glsl */ `
varying vec3 vP, vN, vW;      // in the room, and in the world
void main() {
  vP = position; vN = normal;
  vec4 w = modelMatrix * vec4(position, 1.);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;
const END_OF = /* glsl */ `
  gl_FragColor = vec4(c, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`;

export function lit(fragment: string, uniforms: Record<string, THREE.IUniform> = {}, vertexShader = VERTEX): THREE.ShaderMaterial {
  const { shTex, shU, shV, shForm } = shadeUniforms;
  return new THREE.ShaderMaterial({
    uniforms: { shTex, shU, shV, shForm, ...uniforms },
    vertexShader,
    fragmentShader: `varying vec3 vP, vN, vW;\n${DAYLIGHT}\n${fragment.replace('END;', END_OF)}`,
  });
}

/** Boxes and rectangles that are drawn together. */
class Slabs {
  private pos: number[] = [];
  private normal: number[] = [];
  private uv: number[] = [];
  private idx: number[] = [];
  /** Four corners, against the clock as seen from the front, and a number for the shader. */
  quad(a: number[], b: number[], c: number[], d: number[], n: number[], uv?: number[]) {
    const at = this.pos.length / 3;
    this.pos.push(...a, ...b, ...c, ...d);
    for (let i = 0; i < 4; i++) this.normal.push(...n);
    this.uv.push(...(uv ?? [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]));
    this.idx.push(at, at + 1, at + 2, at, at + 2, at + 3);
  }
  /** A piece of wood with a number of its own. */
  bar(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, piece: number) {
    const uv = Array.from({ length: 4 }, () => [+(y1 - y0 > x1 - x0), piece, 0]).flat();
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], uv);
    this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], uv);
    this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], uv);
    this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], uv);
    this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], uv);
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3));
    g.setAttribute('pasted', new THREE.Float32BufferAttribute(this.uv, 3));
    g.setIndex(this.idx);
    return g;
  }
}

const spans = LIGHTS.map(({ x, panes }) => [x - FRAME, x + panes * PANE + FRAME] as const);

function walls() {
  const s = new Slabs();
  const [y0, y1] = [SILL - FRAME, TOP];
  const face = (x0: number, x1: number, a: number, b: number) => s.quad([x0, a, FACE], [x1, a, FACE], [x1, b, FACE], [x0, b, FACE], [0, 0, 1]);
  face(-60, END, MAT, y0);
  face(-60, spans[0][0], y0, y1);
  face(spans[0][1], spans[1][0], y0, y1);
  face(spans[1][1], END, y0, y1);
  for (const [a, b] of spans) {
    s.quad([a, y0, FACE], [b, y0, FACE], [b, y0, WALL], [a, y0, WALL], [0, 1, 0]);
    s.quad([a, y0, FACE], [a, y0, WALL], [a, y1, WALL], [a, y1, FACE], [1, 0, 0]);
    s.quad([b, y0, WALL], [b, y0, FACE], [b, y1, FACE], [b, y1, WALL], [-1, 0, 0]);
  }
  s.quad([END, MAT, FACE], [END, MAT, 60], [END, y1, 60], [END, y1, FACE], [-1, 0, 0]);
  return s.geometry();
}

function lattice() {
  const s = new Slabs();
  const [y0, y1] = [SILL - FRAME, TOP];
  const [z, deep] = [WALL + 0.02, WALL + 0.34];
  let piece = 0;
  LIGHTS.forEach(({ x, panes }, i) => {
    const [a, b] = spans[i];
    const end = x + panes * PANE;
    for (let k = 1; k < ROWS; k++) s.bar(x, end, SILL + k * PANE - BAR / 2, SILL + k * PANE + BAR / 2, z, deep - 0.05, piece++);
    for (let k = 1; k < panes; k++) s.bar(x + k * PANE - BAR / 2, x + k * PANE + BAR / 2, SILL, y1 - FRAME, z, deep, piece++);
    for (const [u, v] of [[y0, SILL + BAR / 2], [y1 - FRAME - BAR / 2, y1]]) s.bar(x, end, u, v, z, deep + 0.22, piece++);
    for (const [u, v] of [[a, x + BAR / 2], [end - BAR / 2, b]]) s.bar(u, v, y0, y1, z, deep + 0.24, piece++);
  });
  return s.geometry();
}

const MOTIFS: Motif[] = ['fish', 'rooster', 'peony', 'round'];

/** Each pane is a square of its own that knows what is pasted on it. */
function papers() {
  const s = new Slabs();
  for (let i = 0; i < COLUMNS; i++) for (let k = 0; k < ROWS; k++) {
    const [x, y] = pane(i, k);
    const what = MOTIFS.indexOf(CUTS.find(([, a, b]) => a === i && b === k)?.[0] as Motif);
    s.quad([x, y, WALL], [x + PANE, y, WALL], [x + PANE, y + PANE, WALL], [x, y + PANE, WALL], [0, 0, 1], [0, 0, what, 1, 0, what, 1, 1, what, 0, 1, what]);
  }
  return s.geometry();
}

/** All paper cuts side by side. */
function sheet(): THREE.CanvasTexture {
  const n = 256;
  const c = document.createElement('canvas');
  c.width = n * MOTIFS.length;
  c.height = n;
  const x = c.getContext('2d')!;
  MOTIFS.forEach((m, i) => x.drawImage(paperCut(m, n, '#fff'), i * n + 6, 6, n - 12, n - 12));
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 4;
  return t;
}

const MATTING = /* glsl */ `
uniform sampler2D gFarA, gFarR, gGrain;
${EDGE}
void main() {
  vec4 a = texture2D(gFarA, vP.xz / ${TILE}.), r = texture2D(gFarR, vP.xz / ${TILE}.);
  float broad = texture2D(gGrain, vP.xz * .0113).b, worn = texture2D(gGrain, vP.xz * .0041 + .2).b;
  vec3 c = a.rgb * (.74 + .52 * broad);
  c = mix(c, c * vec3(1.16, 1.08, .94), smoothstep(.35, .7, worn));
  vec2 lean = r.xy * 2. - 1.;
  vec3 n = normalize(vec3(lean.x, 1., lean.y)), eye = normalize(cameraPosition - vW);
  // the shadow of the table, and the gloom under it
  float e = max(kaEdge(vW.xz + SUN.xz / SUN.y * ${(-MAT - 0.9).toFixed(2)}), kaEdge(vW.xz + SUN.xz / SUN.y * ${(-MAT - 0.2).toFixed(2)}));
  float free_ = 1. - smoothstep(-.22, .30, e);
  float open_ = mix(.10, 1., smoothstep(1.2, -3.8, kaEdge(vW.xz)));
  float foot = mix(.45, 1., smoothstep(0., 3.2, vP.z - ${FACE.toFixed(2)})) * mix(.5, 1., smoothstep(0., 3.2, ${END.toFixed(1)} - vP.x));
  vec3 sunny = sunAt(vW) * max(dot(n, SUN), 0.) * r.a * free_;
  vec3 around = ambient(vP, n) * r.b * open_ * foot;
  vec3 out_ = c * (sunny + around);
  // sat on for so many years that the window is mirrored in it
  vec3 mirror = reflect(-eye, normalize(vec3(lean.x * .35, 1., lean.y * .35)));
  float hit = (${WALL.toFixed(1)} - vP.z) / min(mirror.z, -.02);
  vec2 at = vP.xy + mirror.xy * hit;
  float inside = smoothstep(-20., -14., at.x) * smoothstep(8., 2., at.x) * smoothstep(-5., 1., at.y) * smoothstep(24., 12., at.y) * step(mirror.z, 0.);
  out_ += PAPER * inside * (.05 + .55 * pow(1. - max(dot(eye, vec3(0., 1., 0.)), 0.), 4.)) * (1. - a.a) * r.b * open_;
  c = out_;
  END;
}
`;

const PLASTER = /* glsl */ `
void main() {
  vec2 q = abs(vN.x) > .5 ? vP.zy : abs(vN.y) > .5 ? vP.xz : vP.xy;
  float n = noise2(q * .30) * .5 + noise2(q * 1.1 + 7.) * .3 + noise2(q * 4.3) * .2, fine = noise2(q * 17.) * .6 + noise2(q * 43.) * .4;
  // mud and chaff under many coats of lime, which has yellowed and come off here and there
  vec3 c = mix(vec3(.500, .420, .305), vec3(.640, .565, .445), smoothstep(.25, .75, n)) * (.90 + .20 * fine);
  float off = smoothstep(.60, .74, noise2(q * vec2(.62, .8) + 31.) * .72 + noise2(q * 3.1) * .22 + .10 * fine);
  c = mix(c, vec3(.345, .240, .140) * (.75 + .5 * fine), .75 * off);
  // chaff: short straws that show in the mud, lying every way
  for (int i = 0; i < 2; i++) {
    float a = i == 0 ? .5 : -.9;
    vec2 w = mat2(cos(a), sin(a), -sin(a), cos(a)) * q * vec2(2.1, 15.) + float(i) * 5.;
    vec2 k = floor(w), f = fract(w) - .5;
    c *= 1. + .16 * step(.80, hash2(k)) * smoothstep(.5, .3, abs(f.x)) * smoothstep(.5, .1, abs(f.y)) * (hash2(k + 3.) < .5 ? 1. : -1.);
  }
  // soot of many winters high up, and the grease of those who lean against it lower down
  float low = vP.y - (${MAT.toFixed(1)});
  c *= mix(vec3(.80, .72, .62), vec3(1.), smoothstep(.2, 4.6, low + 1.8 * (n - .5)));
  if (vN.y > .5) c = mix(vec3(.34, .235, .140), vec3(.46, .340, .210), n) * (.85 + .3 * fine);
  float nook = ${END.toFixed(1)} - vP.x;
  if (vP.x > ${(END - 0.5).toFixed(1)} && abs(vN.x) > .5) nook = vP.z - ${FACE.toFixed(2)};
  vec3 e = ambient(vP, vN) + BOUNCE * smoothstep(9., 0., low);
  e *= mix(.50, 1., smoothstep(-.4, 4.4, nook)) * mix(.52, 1., smoothstep(0., 1.5, low));
  // the niche of the window is as bright as the paper in it
  float deep = smoothstep(${FACE.toFixed(2)}, ${WALL.toFixed(2)}, vP.z);
  if (abs(vN.x) > .5 && vP.x < ${(END - 0.5).toFixed(1)} || vN.y > .5) e += PAPER * (.24 + .42 * deep);
  c *= e;
  END;
}
`;

const WOOD = /* glsl */ `
varying vec3 vPasted;
void main() {
  // the grain runs along each bar, and no two are from the same board
  vec3 flat_ = 1. - abs(vN);
  vec2 g = vPasted.x > .5 ? vec2(vP.y, vP.x * flat_.x + vP.z * flat_.z) : vec2(vP.x, vP.y * flat_.y + vP.z * flat_.z);
  g += vPasted.y * vec2(7.3, 1.7);
  float streak = noise2(vec2(g.x * .6, g.y * 13.)) * .55 + noise2(vec2(g.x * 1.7, g.y * 47.)) * .45, own = hash2(vec2(vPasted.y, 3.));
  vec3 c = mix(vec3(.070, .040, .023), vec3(.205, .132, .078), streak * (.75 + .5 * own));
  c = mix(c, vec3(.230, .185, .140), .30 * smoothstep(.55, .8, noise2(g * vec2(.5, 3.) + 9.)));
  // the front has only the room to light it, the sides have the paper right beside them
  c *= ambient(vP, vN) * 1.25 + BOUNCE * .4 + PAPER * (1. - abs(vN.z)) * (.42 + .30 * vN.y * vN.y);
  END;
}
`;

const PAPERS = /* glsl */ `
uniform sampler2D uCuts;
varying vec3 vPasted;
void main() {
  // hand made paper: clouds and long fibres, a seam where one sheet laps over the next, stains low down
  float cloud = noise2(vP.xy * .8) * .55 + noise2(vP.xy * 2.9) * .3 + noise2(vP.xy * 11.) * .15;
  float fibre = noise2(vec2(vP.x * 4. + 4. * noise2(vP.xy * 1.7), vP.y * 24.)) - noise2(vec2(vP.x * 27., vP.y * 5. + 4. * noise2(vP.xy * 1.3 + 5.)));
  vec3 c = vec3(.980, .860, .640) * (.78 + .40 * cloud) * (1. + .09 * fibre);
  vec2 b = abs(vPasted.xy - .5);
  c *= 1. - .34 * smoothstep(.27, .50, max(b.x, b.y));                                   // less light close to the wood
  c = mix(c, c * vec3(1., .80, .52), .60 * smoothstep(2.6, 0., vP.y - (${SILL.toFixed(2)}) + 2.4 * (cloud - .5)));
  float lap = vP.y - 1.7 - .06 * noise2(vec2(vP.x * 2., 1.));
  c *= 1. - .10 * smoothstep(.16, .15, abs(lap)) - .10 * smoothstep(.02, .0, abs(lap - .15));
  if (vPasted.z > -.5) {
    vec2 q = (vPasted.xy - .5) / .84 + .5;
    vec2 in_ = step(vec2(0.), q) * step(q, vec2(1.));
    float k = texture2D(uCuts, vec2((clamp(q.x, .01, .99) + vPasted.z) / 4., q.y)).a * in_.x * in_.y;
    c = mix(c, vec3(.560, .030, .022) * (.55 + .55 * cloud), k);
  }
  END;
}
`;

/** The mat, the walls and the window. */
export class Room {
  readonly group = new THREE.Group();
  private owned: { dispose(): void }[] = [];

  constructor(view: View, cut: Cut, readonly quality: Quality) {
    this.group.rotation.y = TURN;
    this.group.updateMatrix();
    const cuts = this.keep(sheet());
    const pasted = VERTEX.replace('varying vec3 vP', 'attribute vec3 pasted; varying vec3 vPasted; varying vec3 vP').replace('vP = position;', 'vP = position; vPasted = pasted;');
    const floor = new THREE.PlaneGeometry(160, 160).rotateX(-Math.PI / 2).translate(0, MAT, 0);
    this.add(floor, lit(MATTING, { gFarA: view.gFarA, gFarR: view.gFarR, gGrain: view.gGrain, ...cut }));
    this.add(walls(), lit(PLASTER));
    this.add(lattice(), lit(WOOD, {}, pasted));
    this.add(papers(), lit(PAPERS, { uCuts: { value: cuts } }, pasted));
  }

  private keep<T extends { dispose(): void }>(x: T): T {
    this.owned.push(x);
    return x;
  }

  add(g: THREE.BufferGeometry, m: THREE.Material) {
    const mesh = new THREE.Mesh(this.keep(g), this.keep(m));
    // Behind the table, which hides most of it.
    mesh.renderOrder = 0.6;
    this.group.add(mesh);
    return mesh;
  }

  dispose() {
    for (const x of this.owned) x.dispose();
  }
}
