import * as THREE from 'three';
import { snowfall } from './air';
import { FRUIT_H, FRUIT_R, foxtail, foxtailMaterial, persimmon, persimmonMaterial, snowBank, snowCap, snowMaterial, sparrowTrack } from './frost';
import { Rand, type Kit, type Part } from './kit';
import { Litter, pose } from './litter';

const UP = new THREE.Vector3(0, 1, 0);

/** Where each persimmon fell, which way its stalk points, how deep it sank, and how much snow has settled on it. */
const FRUIT = [
  { x: 0, z: 0, axis: [0.28, 0.9, 0.3], sink: 0.13, cap: 0.13, spin: 0.4 },
  { x: 1.22, z: 0.2, axis: [-0.55, 0.42, 0.72], sink: 0.1, cap: 0.1, spin: 1.3 },
  { x: -1.75, z: -0.55, axis: [0.35, 0.75, -0.35], sink: 0.2, cap: 0.17, spin: 2.2 },
];

function persimmons(kit: Kit): Part[] {
  const g = kit.keep(persimmon(kit, new Rand(41)));
  const [flesh, loose, packed] = [persimmonMaterial(kit), snowMaterial(kit, false), snowMaterial(kit, true)];
  return FRUIT.map((f, i) => {
    const axis = new THREE.Vector3(...f.axis).normalize();
    const half = Math.sqrt(FRUIT_R ** 2 * (1 - axis.y ** 2) + (FRUIT_H * axis.y) ** 2);
    const y = half - f.sink;
    const object = new THREE.Group();
    const fruit = kit.mesh(g, flesh);
    fruit.quaternion.setFromUnitVectors(UP, axis).multiply(new THREE.Quaternion().setFromAxisAngle(UP, f.spin));
    const cap = kit.mesh(kit.keep(snowCap(kit, axis, i * 3.7 + 1, f.cap)), loose);
    fruit.position.y = cap.position.y = y;
    const bank = kit.mesh(kit.keep(snowBank(kit, FRUIT_R * Math.sqrt(1 - (y / half) ** 2), 0.13, i * 2.3 + 4)), packed);
    bank.castShadow = false;
    bank.renderOrder = 3;
    object.add(fruit, cap, bank);
    return {
      object,
      place(l) {
        // whatever the board, they lie to one another as they fell
        l.stand(object, l.clear.x - (l.tall ? 1.9 : 1.7), -l.clear.z - (l.tall ? 0.8 : 1.05), 0, 0.8, { snap: (at) => ({ x: at.x + f.x, z: at.z + f.z }) });
      },
    };
  });
}

function stalks(kit: Kit): Part {
  const grown = kit.shapes([[2.5, 0.35], [1.9, 0.7], [3.1, 0.2]]);
  const grass = new Litter(kit, grown.map(([height, lean], i) => foxtail(kit, height, lean, new Rand(77 + i))), foxtailMaterial(kit), 10, { tall: true });
  return {
    object: grass.object,
    place(l) {
      const p = new Rand(8);
      grass.begin(l);
      const side = l.tall ? -l.clear.x + 0.4 : -l.clear.x + 2.2;
      l.take(side, -l.clear.z - 1.8, 0.8);
      const at: [number, number, number, number][] = [
        [side, -l.clear.z - 1.5, 0.4, 0], [side + 0.35, -l.clear.z - 1.75, 1.5, 1], [side - 0.4, -l.clear.z - 1.95, -0.5, 2], [side + 0.8, -l.clear.z - 2.3, 0.2, 0],
        [l.clear.x + 3.4, -l.clear.z - 3.6, 2.4, 2], [l.clear.x + 3.9, -l.clear.z - 3.2, 3.4, 0], [l.clear.x + 3.1, -l.clear.z - 4.3, 1.2, 1],
        [1.5, -l.clear.z - 7, 0.8, 2], [2.1, -l.clear.z - 7.6, -0.4, 0], [-4, -l.clear.z - 9, 0.2, 2],
      ];
      for (const [x, z, turn, shape] of at) grass.put(shape, l.at(x, z), { turn, size: p.range(0.85, 1.1) }, [p.next(), 0, 0, 0], [0.16, 0.16, 0.13]);
      grass.done();
    },
  };
}

function sparrow(kit: Kit): Part {
  const hops = 8;
  const mesh = sparrowTrack(kit, hops);
  const m = new THREE.Matrix4();
  return {
    object: mesh,
    place(l) {
      const p = new Rand(19);
      // it cut across the corner, stopped to look, and went on
      let x = -l.clear.x + (l.tall ? -0.6 : 0.9);
      let z = l.clear.z + (l.tall ? 1.15 : 2.5);
      let way = l.tall ? 0.3 : 0.75;
      const start = { x, z };
      let n = 0;
      for (let i = 0; i < hops; i++) {
        const hop = i === 4 ? 0.34 : p.range(0.62, 1.05);
        x += Math.cos(way) * hop;
        z -= Math.sin(way) * hop;
        way += i === 4 ? (l.tall ? -0.3 : -0.75) : p.near(-0.1, 0.22);
        z = Math.max(z, l.clear.z + 0.4);
        for (const foot of [-1, 1]) {
          const [side, ahead] = [0.12 * foot + p.near(0, 0.025), p.near(0, 0.05)];
          const at = l.at(x + Math.sin(way) * side + Math.cos(way) * ahead, z + Math.cos(way) * side - Math.sin(way) * ahead, start);
          pose(m, at.x, 0, at.z, { turn: way - foot * 0.16 + p.near(0, 0.14), size: l.blank(at.x, at.z, 0.2) ? 0.66 : 0 });
          mesh.setMatrixAt(n++, m);
        }
      }
      mesh.count = n;
    },
  };
}

export function snow(kit: Kit): Part[] {
  // Flakes that hang in the air for a whole game are only specks on the picture: with reduced motion it has stopped snowing.
  return [...persimmons(kit), stalks(kit), sparrow(kit), ...(kit.still ? [] : [snowfall(kit, kit.count(2200))])];
}
