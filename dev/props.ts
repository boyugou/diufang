// The things around the board, seen through the real Environment and the cameras of the app.
//
//   /dev/props.html#scene=loess&cam=game&layout=wide
//
//   scene   loess | snow | lamp | slate | brick
//   cam     game | home, with the title carved in front of the board | x,y,z,tx,ty,tz[,fov] for a close look at one thing
//   layout  wide | tall; without it, whatever suits the window
//   q       high | mid | low
//   still   1 for reduced motion
//   t       seconds to run before the first picture, so that drifting things are spread out
//   freeze  1 stops the clock there
//   bare    1 hides board and pieces
import * as THREE from 'three';
import earth from '../src/assets/fonts/earth.woff2?url';
import type { Side } from '../src/engine/engine';
import { apply, fit, pose } from '../src/scene/camera';
import { Environment } from '../src/scene/env';
import { wordTexture } from '../src/scene/ground';
import { Layout } from '../src/scene/layout';
import { createPieces } from '../src/scene/pieces';
import { places } from '../src/scene/places';
import type { Quality, SceneId } from '../src/scene/types';

/** As in the stage: the camera of the home page, and the middle and half the width of the title. */
const HOME = {
  wide: { from: pose(-1.75, 2.2, 12.5, -24, 27, 34), x: -1.25, z: 5.95, w: 2.95 },
  tall: { from: pose(-0.1, 3.6, 19, -14, 36, 38), x: -0.5, z: 5.7, w: 3 },
};

const opt = new URLSearchParams(location.hash.slice(1));
const cam = opt.get('cam') ?? 'game';
const quality = (opt.get('q') ?? 'high') as Quality;

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, { low: 1, mid: 1.6, high: 2 }[quality]));
document.body.append(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 200);
const env = new Environment(renderer, scene, camera, { quality, still: opt.get('still') === '1' });

const layout = new Layout();
layout.portrait = opt.has('layout') ? opt.get('layout') === 'tall' : innerHeight > innerWidth * 1.05;
const home = layout.portrait ? HOME.tall : HOME.wide;

function frame() {
  camera.aspect = innerWidth / innerHeight;
  renderer.setSize(innerWidth, innerHeight);
  if (cam === 'home') apply(camera, home.from);
  else if (cam === 'game') {
    const from = pose(0, 0, 16, 0, layout.portrait ? 66 : 58, layout.portrait ? 32 : 28);
    const safe = layout.portrait ? { top: 96, bottom: 150, left: 8, right: 8 } : { top: 64, bottom: 104, left: 24, right: 24 };
    apply(camera, fit(layout.extent(), from, innerWidth, innerHeight, safe));
  } else {
    const [x, y, z, tx, ty, tz, fov = 30] = cam.split(',').map(Number);
    camera.position.set(x, y, z);
    camera.lookAt(tx, ty, tz);
    camera.fov = fov;
  }
  camera.updateProjectionMatrix();
}
addEventListener('resize', frame);
addEventListener('hashchange', () => location.reload());
frame();

env.setClear(layout.clear());
const place = (opt.get('scene') ?? 'loess') as SceneId;
await places.bring(place);
env.setScene(place);
if (cam === 'home') {
  document.fonts.add(await new FontFace('Earth', `url(${earth})`).load());
  void env.setWords({ tex: wordTexture('丢方', 'Earth').tex, box: [home.x, home.z, home.w, home.w * 0.64], turn: home.from.azimuth });
}
if (opt.get('bare') !== '1') {
  void env.setBoard({ cols: 7, rows: 7, palace: false, corners: true });
  const pieces = createPieces('stone', quality);
  for (const [side, at] of [[0, 24], [1, 25], [0, 31], [1, 30], [0, 19], [1, 40], [0, 8], [1, 21]] as [Side, number][]) {
    const p = pieces.make(side, at);
    p.position.copy(layout.point(at));
    p.rotation.y = at;
    scene.add(p);
  }
  for (const side of [0, 1] as Side[]) {
    const heap = Array.from({ length: 20 }, (_, i) => pieces.make(side, i + 50));
    heap.forEach((p, i) => {
      const { pos, rot } = layout.spot(side, false, pieces.id, heap.slice(0, i + 1));
      p.position.copy(pos);
      p.quaternion.copy(rot);
      scene.add(p);
    });
  }
}
await env.ready();

let time = 0;
const step = (dt: number) => env.update(dt, (time += dt));
for (let left = Number(opt.get('t') ?? 8); left > 0; left -= 1 / 30) step(1 / 30);

let last = performance.now();
renderer.setAnimationLoop(() => {
  const now = performance.now();
  if (opt.get('freeze') !== '1') step(Math.min(0.05, (now - last) / 1000));
  last = now;
  renderer.render(scene, camera);
});

/** What the props cost in one picture, without shadow passes and without culling. */
function stats() {
  let calls = 0;
  let triangles = 0;
  scene.getObjectByName('props')!.traverseVisible((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const g = o.geometry as THREE.InstancedBufferGeometry;
    const copies = o instanceof THREE.InstancedMesh ? o.count : g.isInstancedBufferGeometry ? g.instanceCount : 1;
    calls++;
    triangles += ((g.index ?? g.attributes.position).count / 3) * copies;
  });
  return { calls, triangles };
}
Object.assign(window, { THREE, scene, camera, renderer, env, stats });
