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
      const at = l.tall ? [[-2.6, 1.7], [5.6, 1.1]] : [[-8.3, 0.9], [15.5, 0.9]];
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

/** Something alone on open sand looks like a mistake when the far edge of the window cuts it in two: then it goes on over that edge. */
function whole(thing: THREE.Object3D) {
  let points: THREE.Vector3[] | undefined;
  return (l: Layout, turn: number) => (s: Spot) => {
    points ??= outline(thing);
    const at = new THREE.Matrix4().makeRotationY(turn).setPosition(s.x, 0, s.z);
    return !l.sight || l.tall || l.sight.share(points.map((p) => p.clone().applyMatrix4(at)), false) > 0.8 ? s : { x: s.x, z: s.z - 3 };
  };
}

export function shore(kit: Kit): Part[] {
  const pearl = musselMaterial(kit);
  const mussel = kit.mesh(openMussel(kit), pearl);
  const lost = kit.mesh(lostValve(kit), pearl);
  const wood = driftwoodMesh(kit);
  const seen = whole(mussel);
  const water = river(kit);
  return [
    water,
    {
      object: wood,
      place(l) {
        const [x, z, turn] = l.tall ? [2.5, -l.clear.z - 0.75, 0.12] : [l.clear.x + 3.2, -l.clear.z + 0.35, 0.34];
        const at = l.stand(wood, x, z, turn, 2.1);
        l.touch(at, 3.1, 0.62, turn, 0.62, 0.5);
      },
    },
    {
      object: mussel,
      place(l) {
        const [x, z] = l.tall ? [-1.7, -l.clear.z - 0.75] : [-3.5, -l.clear.z - 0.95];
        const at = l.stand(mussel, x, z, 0.5, 0.8, { snap: seen(l, 0.5) });
        l.touch(at, 1.0, 0.92, 0.5, 0.6, 0.4);
      },
    },
    {
      object: lost,
      place(l) {
        const [x, z] = l.tall ? [-l.clear.x + 0.6, l.clear.z + 0.8] : [l.clear.x + 1.0, 0.7];
        const at = l.stand(lost, x, z, -0.7, 0.7);
        l.touch(at, 1.0, 0.62, -0.7, 0.62, 0.5);
      },
    },
    reeds(kit, water.object),
    wagtail(kit),
  ];
}
