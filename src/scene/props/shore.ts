import * as THREE from 'three';
import { driftwoodMesh } from './driftwood';
import { Rand, type Kit, type Part } from './kit';
import type { Layout, Spot } from './layout';
import { lostValve, musselMaterial, openMussel } from './mussel';
import { MARGIN, river, shoreline } from './river';
import { outline } from './sight';
import { MIRROR, mirrored, sproutMaterial, sprouts } from './sprouts';
import { wagtail } from './wagtail';

/** Reeds standing in the shallows, with their image in the water. */
function reeds(kit: Kit, water: THREE.Object3D): Part {
  const time = { value: 5 };
  const edge = { value: 0 };
  const [green, image] = [sproutMaterial(kit, time), mirrored(kit, time, edge)];
  const clumps = [kit.count(26), kit.count(15)].map((many, i) => {
    const g = sprouts(kit, many, i ? 0.5 : 0.85, i ? 0.6 : 1, new Rand(51 + i));
    const clump = new THREE.Group();
    const below = new THREE.Mesh(g, image);
    below.renderOrder = MIRROR;
    below.frustumCulled = false;
    below.onBeforeRender = () => void (edge.value = water.matrixWorld.elements[14]);
    const above = kit.mesh(g, green);
    // the shadow map is too coarse for blades that shade one another
    above.receiveShadow = false;
    clump.add(above, below);
    return clump;
  });
  const object = new THREE.Group();
  object.add(...clumps);
  return {
    object,
    place(l) {
      // how far out in the water they are
      const at = l.tall ? [[-2.6, 1.7], [5.6, 1.1]] : [[-8.3, 0.9], [13.4, 0.9]];
      clumps.forEach((c, i) => {
        const [x, out] = at[i];
        const z = -l.clear.z - MARGIN + shoreline(x) - out;
        const spot = l.stand(c, x, z, i * 2.1, i ? 0.9 : 1.3, { behind: true });
        l.touch(spot, 1.5, 0.8, 0, 0.3);
      });
    },
    update(_, t) {
      time.value = t;
    },
  };
}

/**
 * What lies by itself on open sand is in the picture with all of it or not at all: cut by the edge of the window, or half
 * under a plaque, it looks like a mistake. From where this puts it, the layout takes it out of sight.
 */
function whole(l: Layout, points: THREE.Vector3[], turn: number) {
  const at = new THREE.Matrix4();
  const shows = (s: Spot) => l.sight!.share(points.map((p) => p.clone().applyMatrix4(at.makeRotationY(turn).setPosition(s.x, 0, s.z))), false);
  return (s: Spot): Spot => {
    if (!l.sight || shows(s) > 0.96) return s;
    return [[0, -5], [-5, 0], [5, 0]].map(([x, z]) => ({ x: s.x + x, z: s.z + z })).find((o) => shows(o) < 0.4) ?? s;
  };
}

/** Where it lies in a wide window and in a tall one, how much ground it keeps, and the shade under it: half sizes, strength, core. */
interface Find {
  thing: THREE.Mesh;
  turn: [wide: number, tall: number];
  spot(l: Layout): [x: number, z: number];
  r: number;
  shade: [rx: number, rz: number, strength: number, core: number];
}

function found({ thing, turn, spot, r, shade: [rx, rz, strength, core] }: Find): Part {
  const points = outline(thing);
  return {
    object: thing,
    place(l) {
      const a = turn[+l.tall];
      l.touch(l.stand(thing, ...spot(l), a, r, { snap: whole(l, points, a) }), rx, rz, a, strength, core);
    },
  };
}

export function shore(kit: Kit): Part[] {
  const pearl = musselMaterial(kit);
  const water = river(kit);
  return [
    water,
    found({
      thing: driftwoodMesh(kit),
      turn: [0.34, 0.12],
      spot: (l) => (l.tall ? [3.6, -l.clear.z - 0.75] : [l.clear.x + 3.2, -l.clear.z + 0.35]),
      r: 2.1,
      shade: [3.1, 0.62, 0.62, 0.5],
    }),
    found({
      thing: kit.mesh(openMussel(kit), pearl),
      turn: [0.5, 0.5],
      spot: (l) => (l.tall ? [-0.85, -l.clear.z - 0.75] : [-3.5, -l.clear.z - 0.95]),
      r: 0.8,
      shade: [1.0, 0.92, 0.6, 0.4],
    }),
    found({
      thing: kit.mesh(lostValve(kit), pearl),
      turn: [-0.7, -0.7],
      spot: (l) => (l.tall ? [-l.clear.x + 0.6, l.clear.z + 0.8] : [l.clear.x + 1.0, 0.7]),
      r: 0.7,
      shade: [1.0, 0.62, 0.62, 0.5],
    }),
    reeds(kit, water.object),
    wagtail(kit),
  ];
}
