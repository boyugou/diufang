import * as THREE from 'three';
import { shadeUniforms } from '../shade';
import { chaff } from './chaff';
import { earMaterial, ears } from './ears';
import { fork, grain, grainMaterial } from './fork';
import { Rand, type Kit, type Part } from './kit';
import { field as waver, type Spot } from './layout';
import { Litter } from './litter';
import { roller } from './roller';
import { straw, strawMaterial } from './straw';
import { heap, stubble, threshed } from './thresh';

const DUST = '#d9bd86';

const STALKS: { long: number; bend: number; snap?: [number, number]; joint: number }[] = [
  { long: 2.1, bend: 0.4, joint: 0.36 },
  { long: 1.3, bend: -0.2, snap: [0.58, 0.8], joint: 0.3 },
  { long: 0.8, bend: 0.16, joint: 0.7 },
  { long: 1.7, bend: -0.5, snap: [0.34, -0.5], joint: 0.7 },
];

/** How far a spot lies outside the swept ground. The same as in the ground itself, but for its waver. */
function afield(x: number, z: number) {
  const box = (dx: number, dz: number) => Math.hypot(Math.max(dx, 0), Math.max(dz, 0)) + Math.min(Math.max(dx, dz), 0);
  return Math.min(box(Math.abs(x) - 4.7, Math.abs(z) - 2.7), box(Math.abs(x) - 2.8, Math.abs(z) - 4.6), box(Math.abs(x + 1) - 2.5, Math.abs(z - 6.2) - 1.8)) - 1.35;
}

/** Where the threshing floor ends and the field begins that the wheat came from. */
const edge = (x: number) => -15.2 + 0.3 * x + 0.5 * Math.sin(x * 0.7);

interface Pile extends Spot {
  shape: number;
  turn: number;
  size: number;
  kind: [number, number, number, number];
}

/** The straw that has been forked aside: thin along the swept ground, then in heaps. It lies where it lies, whatever the board. */
function piles(light: boolean): Pile[] {
  const p = new Rand(61);
  const all: (Pile & { r: number })[] = [];
  const drop = (x: number, z: number, shape: number, size: number, r: number) => {
    if (all.some((o) => Math.hypot(o.x - x, o.z - z) < (o.r + r) * 0.62)) return;
    all.push({ x, z, r, shape, size, turn: p.next() * 6.283, kind: [p.next(), p.next() * 0.5, 0, 0] });
  };
  // a long heap behind the swept ground, then a thin layer everywhere, which nobody sees far away
  for (let i = 0; i < 90; i++) {
    const x = p.range(-17, 21);
    drop(x, -9.8 + 0.16 * x + p.near(0, 1.7), p.next() < 0.45 ? 0 : 1, p.range(0.8, 1.15), 1.6);
  }
  for (let i = 0; i < 900; i++) {
    const [x, z] = [p.range(-13, 20), p.range(-19, 9.5)];
    const out = afield(x, z);
    if (out < 0.5 || z < edge(x) + 2.6 || p.next() > Math.exp(-Math.max(0, out - 3) / 5)) continue;
    drop(x, z, out < 1.6 ? 3 : 2 + (p.next() < 0.5 ? 1 : 0), p.range(0.7, 1.1), out < 1.6 ? 1.05 : 1.35);
  }
  // On a weak machine the ground this near to the eye is only painted roughly, so more of it is covered. The title ends before that.
  if (light) for (let i = 0; i < 150; i++) {
    const x = p.range(-7, 8);
    drop(x, 11.4 + 0.25 * x + p.range(0, 2.4), 2, p.range(0.8, 1.2), 0.6);
  }
  return all;
}

export function wheat(kit: Kit): Part[] {
  const time = { value: 0 };
  const layer = piles(kit.light);
  const heaps = new Litter(
    kit,
    [
      heap(kit, { many: 84, radius: 2.7, height: 1.2 }, new Rand(71)),
      heap(kit, { many: 66, radius: 2.3, height: 0.75 }, new Rand(72)),
      heap(kit, { many: 34, radius: 1.7, height: 0.3 }, new Rand(73)),
      heap(kit, { many: 26, radius: 1.35, height: 0.1 }, new Rand(74)),
    ],
    threshed(kit, 'heap'),
    layer.length,
    { strewn: true, tall: true },
  );
  const field = new Litter(kit, kit.shapes([81, 82, 83]).map((seed) => stubble(kit, 5, new Rand(seed))), threshed(kit, 'field', time), 400, { strewn: true });
  // the shadows of things are only worked out near the board
  for (const m of field.meshes) m.castShadow = false;
  // turned so that its ends lie along x, as the dark patch beneath it does
  const stalks = kit.shapes(STALKS).map((o, i) => straw(kit, o.long, o, new Rand(35 + i)).rotateY(o.bend / 2));
  const straws = new Litter(kit, stalks, strawMaterial(kit, DUST), 30, { strewn: true });
  const grains = new Litter(kit, [grain(kit)], grainMaterial(kit), 40, { strewn: true });
  const bunch = kit.mesh(ears(kit, new Rand(25)), earMaterial(kit));
  const tines = fork(kit, 1.15);
  const stone = roller(kit, new Rand(5));
  // with reduced motion nothing may hang in the air, and on a weak machine the ground would have to be taken again for it
  const air = kit.still || kit.light ? [] : [chaff(kit, kit.count(120))];
  return [
    ...air,
    {
      object: stone.object,
      place(l) {
        const turn = l.tall ? 0.3 : 0.6;
        const at = l.tall ? l.stand(stone.object, 3.1, -l.clear.z - 2.3, turn, 2.7) : l.stand(stone.object, -l.clear.x + 2.85, -l.clear.z - 3.8, turn, 2.7);
        l.touch(at, stone.half + 0.5, 1.5, turn, 0.85, 0.35);
      },
    },
    {
      object: tines,
      place(l) {
        // an upright window has no room for it beside the roller
        tines.visible = !l.tall;
        if (l.tall) return;
        const turn = -1.12;
        const at = l.stand(tines, 5.3, -l.clear.z - 1.95, turn, 1.2);
        for (const [x, z, rx, rz] of [[0, 0.1, 0.34, 0.75], [-0.72, 1.2, 0.2, 1], [0, 1.4, 0.2, 1.2], [0.8, 1.4, 0.2, 1.1]]) {
          l.touch({ x: at.x + x * Math.cos(turn) + z * Math.sin(turn), z: at.z - x * Math.sin(turn) + z * Math.cos(turn), size: at.size }, rx, rz, turn, 0.5);
        }
      },
    },
    {
      object: bunch,
      place(l) {
        // Only in windows of these shapes is there room for them beside the bars of the interface.
        const aspect = l.sight?.eye.aspect ?? 1.6;
        bunch.visible = l.tall ? aspect < 0.62 : aspect > 1.4 && aspect < 1.85;
        if (!bunch.visible) return;
        const turn = l.tall ? 0.1 : 0.12;
        const at = l.stand(bunch, -l.clear.x + (l.tall ? 1.4 : 2.2 - 2.6 * Math.max(0, 1.6 - aspect)), l.clear.z + (l.tall ? 0.85 : 0.72), turn, 1.3);
        bunch.visible = at.size > 0;
        l.touch(at, 1.3, 0.55, turn, 0.4);
      },
    },
    {
      object: grains.object,
      place(l) {
        const p = new Rand(29);
        grains.begin(l);
        const at = l.at(-l.clear.x + (l.tall ? 2.3 : 2.9), l.clear.z + (l.tall ? 0.95 : 0.95));
        for (let i = 0; i < 34; i++) {
          const [a, r] = [p.next() * 6.283, 1.25 * Math.pow(p.next(), 0.8)];
          const spot = { x: at.x + Math.cos(a) * r * 1.3, z: at.z + Math.sin(a) * r * 0.6 };
          if (l.outside(spot.x, spot.z, l.clear) > 0.1) grains.put(0, spot, { turn: p.next() * 6.283, bank: p.near(0, 0.2) }, [p.next(), 0, 0, 0], [0.09, 0.05, 0.4]);
        }
        grains.done();
      },
    },
    {
      object: heaps.object,
      place(l) {
        heaps.begin(l);
        for (const { x, z, shape, turn, size, kind } of layer) if (l.open(x, z, 0.4)) heaps.put(shape, { x, z }, { turn, size }, kind, shape < 2 ? [2.1, 2.1, 0.5] : [1.3, 1.3, 0.2]);
        heaps.done();
      },
    },
    {
      object: straws.object,
      place(l) {
        const p = new Rand(23);
        straws.begin(l);
        for (const at of l.scatter(p, 20, { size: 0.4, swept: 0.75, reach: 3 })) {
          const shape = Math.floor(p.next() * STALKS.length) % straws.meshes.length;
          const { long, joint, snap } = STALKS[shape];
          // Without a shadow a stalk needs that patch, but the patch is straight, and beside a broken one it would show.
          const patch = kit.light && !snap;
          straws.put(shape, at, { turn: p.next() * 6.28 }, [p.next(), p.next() * 0.6, joint, p.next()], patch ? [Math.min(1, 0.5 * long), 0.055, 0.3] : undefined);
        }
        straws.done();
      },
    },
    {
      object: field.object,
      place(l) {
        const p = new Rand(91);
        field.begin(l);
        // the picture ends the sooner the further to the right one looks
        for (let row = 0; row < 7; row++) for (let x = -15; x < 30 - 3 * row; x += 1.9) {
          const spot = { x: x + p.near(0, 0.9), z: edge(x) - 0.7 - row * 2.2 + p.near(0, 0.45) };
          const turn = -Math.atan2(edge(x + 1) - edge(x - 1), 2) + p.near(0, 0.2) + (p.next() < 0.5 ? Math.PI : 0);
          const [shape, high, kind] = [Math.floor(p.next() * 3), p.range(0.9, 1.1), p.next()];
          // it did not come up equally well everywhere, and here and there not at all
          const grown = waver(spot.x * 0.42 + 40, spot.z * 0.5);
          if (grown > 0.2) field.put(shape, spot, { turn, size: high * (0.66 + 0.56 * grown) }, [kind, 0.2 + 0.5 * p.next(), 0, 0]);
        }
        field.done();
      },
      update(_dt, now) {
        time.value = now;
      },
    },
    {
      object: new THREE.Group(),
      update() {
        // The shade here is that of a stack, which does not sway in the wind as a tree does.
        shadeUniforms.shWind.value.set(0, 0, 0, 0);
      },
    },
  ];
}
