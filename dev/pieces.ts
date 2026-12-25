// The piece sets on the real ground, seen through the real Environment.
//
//   /dev/pieces.html#set=stone&scene=loess&view=game
//
//   set    any PieceId of src/scene/types.ts
//   scene  any SceneId of the same file
//   view   game   a game in progress, from where the player looks
//          near   a handful of pieces, low and close
//          one    a single piece: side=0|1, seed=n
//          sheet  every shape of both sides in rows
//          dust   dead ones, dust=0…1 deep in earth, among live ones
//          menu   the portraits of all sets, as the real stage makes them: px=160
//   up, away, turn   where the camera is, except in the game view
//   cell   CSS pixels per cell in the game view; 48 is a phone
//   leaf   0 to take the tree away and see pieces in plain sun
//   q      high | mid | low
//   around the same for everything but the pieces, if it is to differ
//   grey   1 to drop all colour
//   still  1 for reduced motion
import * as THREE from 'three';
import type { Side } from '../src/engine/engine';
import { Environment } from '../src/scene/env';
import { createPieces, sets } from '../src/scene/pieces';
import { places } from '../src/scene/places';
import { shadeUniforms } from '../src/scene/shade';
import { Stage } from '../src/scene/stage';
import type { Piece, PieceId, Quality, SceneId } from '../src/scene/types';

const opt = new URLSearchParams(location.hash.slice(1));
const view = opt.get('view') ?? 'game';
const quality = (opt.get('q') ?? 'high') as Quality;
const num = (k: string, fallback: number) => Number(opt.get(k) ?? fallback);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 3));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
if (opt.get('grey') === '1') renderer.domElement.style.filter = 'grayscale(1)';
document.body.append(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 200);
const env = new Environment(renderer, scene, camera, { quality: (opt.get('around') ?? quality) as Quality, still: opt.get('still') === '1' });
const place = (opt.get('scene') ?? 'loess') as SceneId;
await places.bring(place);
env.setScene(place);
await env.setBoard({ cols: 7, rows: 7, palace: false, corners: true });
env.setClear({ x: 5.4, z: 3.8 });
const clearSky = () => Object.assign(shadeUniforms.shForm.value, { z: 0, w: 0 });
if (opt.get('leaf') === '0') clearSky();

const which = (opt.get('set') ?? 'stone') as PieceId;
await sets.bring(which);
const started = performance.now();
const set = createPieces(which, quality);
const built = performance.now() - started;

const pieces: Piece[] = [];
function put(side: Side, seed: number, x: number, z: number, yaw = seed * 2.4) {
  const p = set.make(side, seed);
  p.position.set(x, 0, z);
  p.rotation.y = yaw;
  scene.add(p);
  pieces.push(p);
  return p;
}

/** As the stage lays a dead piece. */
function bury(p: Piece, k: number) {
  p.userData.dust(k * 0.8, env.look.dust);
  p.position.y = -p.userData.height * 0.42 * k;
  p.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0.4).normalize(), 0.22 * k));
}

let look = { x: 0, z: 0, up: 60, away: 16, turn: 0 };
if (view === 'game') {
  const board = ['..o.x..', '.xo.ox.', '..xoox.', 'xooX.x.', '.oxoxo.', '..Ox.o.', '.x..o..'];
  board.forEach((row, z) =>
    [...row].forEach((c, x) => {
      if (c === '.') return;
      const p = put(/x/i.test(c) ? 1 : 0, z * 7 + x, x - 3, z - 3);
      if (c < 'a') bury(p, 1);
    }),
  );
  for (const side of [0, 1] as const)
    for (let i = 0; i < 14; i++) {
      const s = side ? -1 : 1;
      const a = i * 2.4;
      const d = Math.sqrt((i % 9) + 0.4) * 0.4;
      const p = put(side, 100 + i, s * (5.25 + Math.cos(a) * d), s * (1.55 + Math.sin(a) * d));
      if (i >= 9) p.position.y = p.userData.height * 0.8;
    }
} else if (view === 'near') {
  look = { x: 0, z: 0.05, up: num('up', 34), away: num('away', 5.2), turn: num('turn', 0) };
  const at: [Side, number, number][] = [[0, -1, 0], [1, 0, 0], [0, 1, 0], [1, -1, 1], [0, 0, 1], [1, 1, 1], [1, -1, -1], [0, 0, -1], [1, 1, -1], [0, 2, 1], [1, -2, 0], [0, -2, 1], [1, 2, 0]];
  at.forEach(([side, x, z], i) => put(side, i + num('seed', 0), x, z));
} else if (view === 'one') {
  look = { x: 0, z: 0, up: num('up', 38), away: num('away', 2.1), turn: num('turn', 0) };
  bury(put(num('side', 0) as Side, num('seed', 0), 0, 0, num('yaw', 0.5)), num('dust', 0));
} else if (view === 'sheet') {
  look = { x: 0, z: 0, up: 62, away: 9.6, turn: 0 };
  for (let i = 0; i < 48; i++) put(i < 24 ? 0 : 1, i % 24, (i % 8) - 3.5, Math.floor(i / 8) - 2.5);
} else if (view === 'menu') {
  const host = document.createElement('div');
  host.style.cssText = 'position: fixed; inset: 0';
  document.body.append(host);
  const stage = new Stage(host, { quality, sharp: 'full', rate: 60, still: true, scene: place, pieces: 'stone' });
  clearSky();
  const menu = document.createElement('div');
  menu.style.cssText = 'position: fixed; inset: 0; display: grid; grid: repeat(2, auto) / auto-flow auto; place-content: center; gap: 24px; background: #f3e7d2';
  for (const id of ['stone', 'pit', 'reed', 'corn', 'date', 'cap', 'coin', 'yunzi', 'jade'] as const)
    for (const side of [0, 1] as const) {
      const img = new Image(num('px', 160), num('px', 160));
      img.src = await stage.portrait(id, side, num('px', 160) * devicePixelRatio);
      menu.append(img);
    }
  document.body.append(menu);
} else {
  look = { x: 0, z: 0, up: num('up', 50), away: num('away', 6), turn: num('turn', 0) };
  for (let i = 0; i < 20; i++) {
    const p = put((i % 2) as Side, num('seed', 0) + i, (i % 5) - 2, Math.floor(i / 5) - 1.5);
    if (i % 4 < 2) bury(p, num('dust', 1));
  }
}

function frame() {
  camera.aspect = innerWidth / innerHeight;
  const cell = num('cell', 0);
  const away = cell ? innerHeight / (cell * 2 * Math.tan(Math.PI / 12)) : look.away;
  const [up, turn] = [look.up, look.turn].map(THREE.MathUtils.degToRad);
  camera.position.set(look.x + Math.sin(turn) * Math.cos(up) * away, Math.sin(up) * away, look.z + Math.cos(turn) * Math.cos(up) * away);
  camera.lookAt(look.x, view === 'one' || view === 'near' ? 0.1 : 0, look.z);
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
}
addEventListener('resize', frame);
addEventListener('hashchange', () => location.reload());
frame();

const triangles = [0, 1].map((s) => Math.max(...pieces.filter((p) => p.userData.side === s).map((p) => p.geometry.index!.count / 3)));
let last = performance.now();
const t0 = last;
let frames = 0;
renderer.setAnimationLoop(() => {
  const now = performance.now();
  env.update(Math.min(0.05, (now - last) / 1000), (now - t0) / 1000);
  last = now;
  renderer.render(scene, camera);
  if (++frames === 30 && pieces.length) console.log(`built in ${built.toFixed(1)} ms, up to ${triangles.join(' / ')} triangles, ${renderer.info.programs?.length} programs, ${renderer.info.render.calls} calls`);
});
Object.assign(window, { THREE, scene, camera, renderer, env, pieces });
