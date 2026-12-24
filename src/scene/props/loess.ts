import * as THREE from 'three';
import { fallingLeaves, motes } from './air';
import { bowl, mug } from './crockery';
import { LOCUST, POPLAR, leafGeometry, leafMaterial, veinTexture, type Curl } from './leaf';
import { Rand, type Kit, type Part } from './kit';
import { field } from './layout';
import { Litter } from './litter';
import { grassMaterial, straw, strawMaterial, tuft, wheatEar, wheatMaterial } from './straw';

const LEAFLET_CURLS: Curl[] = [
  { fold: 0.1, roll: 0.1, bow: -0.22, twist: 0.05, wave: 0.004 },
  { fold: 0.28, roll: 0.5, bow: 0.25, twist: 0.35, wave: 0.01 },
  { fold: -0.18, roll: -0.4, bow: -0.6, twist: -0.25, wave: 0.008 },
  { fold: 0.5, roll: 1.7, bow: -0.5, twist: 0.7, wave: 0.014 },
  { fold: -0.15, roll: 0.5, bow: -0.35, twist: -0.6, wave: 0.012 },
];
const POPLAR_CURLS: Curl[] = [
  { fold: 0.1, roll: 0.55, bow: -0.35, twist: 0.3, wave: 0.03 },
  { fold: -0.12, roll: -0.75, bow: -0.7, twist: -0.3, wave: 0.035 },
];

const STALKS: { long: number; bend: number; snap?: [number, number]; joint: number }[] = [
  { long: 1.9, bend: 0.3, joint: 0.36 },
  { long: 2.7, bend: -0.35, snap: [0.58, 0.55], joint: 0.3 },
  { long: 1.2, bend: 0.16, joint: 0.3 },
  { long: 1.7, bend: 0.3, snap: [0.34, -0.95], joint: 0.7 },
];

export function loess(kit: Kit): Part[] {
  const dust = '#cfae7f';
  const locust = leafMaterial(kit, veinTexture(kit, LOCUST, { pairs: 8, angle: 0.95, palmate: false, size: 512 }), { dust, under: '#b9b48a', relief: 0.006 });
  const leaflets = new Litter(kit, kit.shapes(LEAFLET_CURLS).map((c, i) => leafGeometry(kit, LOCUST, c, new Rand(5 + i))), locust, 40, { strewn: true });
  const poplars = new Litter(
    kit,
    kit.shapes(POPLAR_CURLS).map((c, i) => leafGeometry(kit, POPLAR, c, new Rand(15 + i))),
    leafMaterial(kit, veinTexture(kit, POPLAR, { pairs: 8, angle: 0.92, palmate: true, size: 1024 }), { dust, under: '#c9bfa6', relief: 0.02 }),
    3,
  );
  const tea = bowl(kit, dust);
  const cup = mug(kit, dust);
  const ear = kit.mesh(wheatEar(kit, new Rand(25)), wheatMaterial(kit));
  const stalks = kit.shapes(STALKS);
  const straws = new Litter(kit, stalks.map((o, i) => straw(kit, o.long, o, new Rand(35 + i))), strawMaterial(kit, dust), 12, { strewn: true });
  const grass = new Litter(
    kit,
    kit.shapes([1.5, 1.05]).map((height, i) => tuft(kit, 46 * height, height, new Rand(45 + i))),
    grassMaterial(kit, 'dry', { dry: '#a98a52', pale: '#d8c48e', green: '#8a9048' }),
    20,
    { strewn: true },
  );
  return [
    {
      object: tea.object,
      place(l) {
        const at = l.stand(tea.object, l.clear.x - (l.tall ? 0.9 : 0.25), -l.clear.z - 1.52, 0.9, tea.radius * 0.9);
        l.touch(at, 1.35, 1.35, 0, 0.75, tea.foot / 1.35);
      },
    },
    {
      object: cup.object,
      place(l) {
        const at = l.tall ? l.stand(cup.object, -l.clear.x + 2.9, -l.clear.z - 1.15, -0.35, 1.05) : l.stand(cup.object, -2.2, -l.clear.z - 1.05, -0.6, 1.15);
        l.touch(at, 1.15, 1.15, 0, 0.75, cup.foot / 1.15);
      },
    },
    {
      object: poplars.object,
      place(l) {
        poplars.begin(l);
        const s = l.tall ? -1 : 1;
        const at = [
          { x: -(l.clear.x + 0.75) * s, z: -l.clear.z - 0.95, turn: 0.7, age: 0.62 },
          { x: (l.clear.x + 0.9) * s, z: l.clear.z * 0.62, turn: 2.6, age: 0.86 },
        ];
        at.forEach(({ x, z, turn, age }, i) => {
          l.take(x, z, 0.7);
          poplars.put(i, l.at(x, z), { turn }, [0.37 + i * 0.31, age, 0.5, 0.6], [0.85, 0.75, 0.34]);
        });
        poplars.done();
      },
    },
    {
      object: ear,
      place(l) {
        const turn = l.tall ? 0.16 : 0.22;
        const at = l.stand(ear, -l.clear.x + (l.tall ? 1.1 : 2.1), l.clear.z + (l.tall ? 0.46 : 0.62), turn, 0.8);
        l.touch(at, 1.1, 0.24, turn, 0.4);
      },
    },
    {
      object: straws.object,
      place(l) {
        const p = new Rand(23);
        straws.begin(l);
        for (const at of l.scatter(p, 17, { size: 0.4, swept: 0.55, reach: 6 })) {
          const shape = Math.floor(p.next() * STALKS.length) % stalks.length;
          const { long, joint } = stalks[shape];
          straws.put(shape, at, { turn: p.next() * 6.28 }, [p.next(), p.next(), joint, p.next()], [Math.min(1, 0.5 * long), 0.055, 0.3]);
        }
        straws.done();
      },
    },
    {
      object: grass.object,
      place(l) {
        const p = new Rand(3);
        grass.begin(l);
        for (let i = 0, tries = 0; i < 24 && tries < 600; tries++) {
          // a ragged fringe where nobody walks, thickest behind the board; grass seeds itself close by, so it stands in groups
          const a = p.range(0.1, 0.9) * Math.PI;
          const d = p.next();
          const x = -Math.cos(a) * (l.clear.x + 6 + d * 9);
          const z = -Math.sin(a) * (l.clear.z + 8.5 + d * 9);
          const crowd = field(x * 0.24 + 5, z * 0.24);
          if (crowd < 0.55 || !l.free(x, z, 0.3)) continue;
          const size = 0.35 + 1.1 * p.next() * THREE.MathUtils.smoothstep(crowd, 0.5, 0.9);
          l.take(x, z, 0.5 * size);
          // rooted: it stays where it is, whatever the board
          grass.put(p.next() < 0.5 ? 0 : 1, { x, z }, { turn: p.next() * 6.28, size }, [p.next(), p.next() * 0.7, 0, 0], [0.6, 0.6, 0.4]);
          i++;
        }
        grass.done();
      },
    },
    {
      object: leaflets.object,
      place(l) {
        const p = new Rand(11);
        leaflets.begin(l);
        for (const at of l.scatter(p, 64, { size: 0.24, swept: 0.42, reach: 9, keep: true })) {
          const turn = p.next() * 6.28;
          const age = 0.2 + 0.75 * Math.pow(p.next(), 0.8);
          const size = p.range(0.78, 1.2);
          // the driest have curled up the most
          const shape = age > 0.62 ? 1 + Math.floor(p.next() * 4) : Math.floor(p.next() * 3);
          leaflets.put(shape, at, { turn, size }, [p.next(), age, p.next(), p.next()], [0.36, 0.21, 0.3]);
        }
        leaflets.done();
      },
    },
    fallingLeaves(kit, leaflets.shapes, locust),
    ...(kit.light || kit.still ? [] : [motes(kit, kit.count(260), '#ffe9c4')]),
  ];
}
