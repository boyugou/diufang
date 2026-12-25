// The environment on its own. Everything is set from the hash, for scripts/shot.mjs:
//
//   #scene=loess&cam=game|home|high|low&cols=7&rows=7&palace=1&words=1&set=stone&n=20&q=high
//                    game and home are the stage's own cameras, high and low plain ones;
//                    low also takes x, z, dist, az, el, fov
//   &words=1&wbox=0,-5.6,3.2,1.6&wturn=-32
//                    the title, its box and which way it faces in degrees; wdraw=3 writes it in
//   &piles=1         stones not yet placed
//   &draw=3&at=1.2   draw the board in over 3 s and freeze after 1.2 s
//   &t=4             start the clock at 4 s
//   &still=1         reduced motion
//   &free=1          orbit with the mouse
//   &show=crown      show one of the painted textures instead: crown, near, relief, far, contact
//
// `await cost()` in the console tells what a frame of this scene costs; see cost.ts.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import earth from '../src/assets/fonts/earth.woff2?url';
import { apply, fit, pose } from '../src/scene/camera';
import { Environment } from '../src/scene/env';
import { Layout } from '../src/scene/layout';
import { wordTexture } from '../src/scene/ground';
import { createPieces, sets } from '../src/scene/pieces';
import { places } from '../src/scene/places';
import { shadeUniforms } from '../src/scene/shade';
import type { PieceId, Quality, SceneId } from '../src/scene/types';
import { Meter, price } from './cost';

const hash = new URLSearchParams(location.hash.slice(1));
const str = (k: string, d: string) => hash.get(k) ?? d;
const num = (k: string, d: number) => Number(hash.get(k) ?? d);

document.fonts.add(await new FontFace('Earth', `url(${earth})`).load());

const canvas = document.createElement('canvas');
const meter = new Meter(canvas.getContext('webgl2', { antialias: true, powerPreference: 'high-performance' })!);
const renderer = new THREE.WebGLRenderer({ canvas, context: meter.gl });
renderer.setPixelRatio(num('dpr', Math.min(devicePixelRatio, 2)));
renderer.setSize(innerWidth, innerHeight);
document.body.append(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(30, innerWidth / innerHeight, 0.1, 200);
const env = new Environment(renderer, scene, camera, { quality: str('q', 'high') as Quality, still: hash.has('still') });

const cols = num('cols', 7);
const rows = num('rows', 7);
const portrait = innerWidth < innerHeight;
const layout = new Layout();
layout.portrait = portrait;
layout.board = { cols, rows };
const none = { top: 0, right: 0, bottom: 0, left: 0 };
const edge = portrait ? { top: 120, right: 10, bottom: 150, left: 10 } : { top: 40, right: 60, bottom: 40, left: 60 };
const views: Record<string, () => ReturnType<typeof pose>> = {
  game: () => fit(layout.extent(true), pose(0, 0, 16, 0, portrait ? 66 : 58, portrait ? 32 : 28), innerWidth, innerHeight, edge),
  home: () => (portrait ? pose(0.2, -1.2, 15.5, -24, 30, 34) : pose(-1.6, -0.6, 11.5, -32, 24, 32)),
  high: () => (portrait ? fit(layout.extent(false), pose(0, 0, 16, 0, 60, 30), innerWidth, innerHeight, none) : pose(0, 0, 16, 0, 60)),
  low: () => pose(num('x', 0), num('z', portrait ? -2 : -3.4), num('dist', portrait ? 13 : 9), num('az', 0), num('el', 20), num('fov', 30)),
};
apply(camera, views[str('cam', 'game')]());

env.setClear(layout.clear());
const place = str('scene', 'loess') as SceneId;
await places.bring(place);
env.setScene(place);
const draw = num('draw', 0);
const words = wordTexture('丢方', 'Earth');
const box = str('wbox', `0,-5.6,${1.6 * words.aspect},1.6`).split(',').map(Number) as [number, number, number, number];
if (hash.has('words')) void env.setWords({ tex: words.tex, box, turn: (num('wturn', 0) * Math.PI) / 180 }, { draw: num('wdraw', 0) });
if (!hash.has('empty')) void env.setBoard({ cols, rows, palace: hash.has('palace'), corners: !hash.has('nocorners') }, { draw });

const which = str('set', 'stone') as PieceId;
await sets.bring(which);
const set = createPieces(which, str('q', 'high') as Quality);
const rnd = (k: number) => Math.abs(Math.sin(k * 91.7 + 3.1) * 43758.5) % 1;
const n = num('n', 16);
for (let i = 0, k = 0; i < cols * rows && k < n; i++) {
  if (rnd(i) > n / (cols * rows - 4)) continue;
  const p = set.make((k % 2) as 0 | 1, k + 1);
  p.position.set((i % cols) - (cols - 1) / 2, 0, Math.floor(i / cols) - (rows - 1) / 2);
  scene.add(p);
  k++;
}

if (hash.has('piles'))
  for (const side of [0, 1] as const) {
    const heap = Array.from({ length: 20 }, (_, i) => set.make(side, i + 60));
    heap.forEach((p, i) => {
      const { pos, rot } = layout.spot(side, false, set.id, heap.slice(0, i + 1));
      p.position.copy(pos);
      p.quaternion.copy(rot);
      scene.add(p);
    });
  }

const controls = hash.has('free') ? new OrbitControls(camera, renderer.domElement) : null;
let time = num('t', 3);
const frame = (dt: number) => {
  time += dt;
  env.update(dt, time);
  controls?.update();
  renderer.render(scene, camera);
};
if (hash.has('show')) {
  const pick: Record<string, () => THREE.Texture> = {
    crown: () => shadeUniforms.shTex.value,
    near: () => env['view'].gNearA.value,
    relief: () => env['view'].gNearR.value,
    far: () => env['view'].gFarA.value,
    contact: () => env['view'].coMap.value!,
  };
  const m = new THREE.ShaderMaterial({
    uniforms: { t: { value: null }, z: { value: num('zoom', 1) }, c: { value: str('ch', '') === 'g' ? 1 : str('ch', '') === 'rgb' ? 3 : str('ch', '') === 'a' ? 2 : 0 } },
    vertexShader: 'varying vec2 u; void main() { u = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: `uniform sampler2D t; uniform float z; uniform int c; varying vec2 u;
      void main() { vec4 v = texture2D(t, (u - .5) * z + .5); gl_FragColor = c == 3 ? vec4(v.rgb, 1.) : vec4(vec3(c == 0 ? v.r : c == 1 ? v.g : v.a), 1.); }`,
    depthTest: false,
  });
  const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m);
  q.frustumCulled = false;
  const draw = renderer.render.bind(renderer);
  renderer.render = (s, c) => {
    if (s !== scene) return draw(s, c);
    m.uniforms.t.value = pick[str('show', 'crown')]();
    draw(q, camera);
  };
}
/** What the scene costs: at rest, as it lives, and while one stone is moved. */
async function cost() {
  renderer.setAnimationLoop(null);
  const stone = scene.children.find((c) => c.castShadow)!;
  const y = stone.position.y;
  const move = (i: number) => {
    stone.position.y = y + 0.3 + 0.2 * Math.sin(i);
    frame(1 / 60);
  };
  const draw = () => renderer.render(scene, camera);
  frame(0);
  const out: Record<string, unknown> = { memory: meter.memory };
  for (const [name, f] of [['rest', draw], ['live', () => frame(1 / 60)], ['move', move]] as const) {
    f(0);
    out[name] = { ...meter.count(() => f(1)), ...(await price(meter, renderer, f)) };
  }
  return JSON.stringify(out, (_, v) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : v));
}
Object.assign(window, { env, renderer, scene, camera, frame, cost, meter, THREE });
await env.ready();
if (hash.has('at')) {
  for (let t = 0; t < num('at', 0); t += 1 / 60) frame(1 / 60);
  frame(0);
} else {
  let last = performance.now();
  renderer.setAnimationLoop((now) => {
    frame(Math.min(0.05, (now - last) / 1000));
    last = now;
  });
}
addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
});
document.documentElement.dataset.ready = '1';
