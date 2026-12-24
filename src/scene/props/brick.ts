import * as THREE from 'three';
import { fallingLeaves } from './air';
import { chalkDust, chalkMaterial, chalkStub } from './chalk';
import { palmFan } from './fan';
import { Rand, type Kit, type Part } from './kit';
import type { Spot } from './layout';
import { LOCUST, POPLAR, leafGeometry, leafMaterial, veinTexture } from './leaf';
import { Litter, pose, type Kind, type Lie } from './litter';
import { grassMaterial, tuft } from './straw';
import { dandelion, weedMaterial } from './weed';

/** The nearest point of a joint in the herringbone that `ground/brick.ts` paves the yard with. */
function toJoint({ x, z }: Spot): Spot {
  const W = 3 / Math.SQRT2;
  const [u, v] = [(x + z + 0.5) / 3, (z - x - 0.5) / 3];
  const [i, j] = [Math.floor(u), Math.floor(v)];
  const [f, g] = [u - i, v - j];
  const k = (i - j) & 3;
  // along and across the brick this point is on, in widths; a brick is 2 long and 1 wide
  const lies = k < 2;
  const a = k === 0 ? f : k === 1 ? f + 1 : k === 3 ? g : g + 1;
  const b = lies ? g : f;
  const [end, side] = [1 - Math.abs(a - 1), 0.5 - Math.abs(b - 0.5)];
  const [da, db] = side < end ? [0, Math.sign(b - 0.5) * side] : [Math.sign(a - 1) * end, 0];
  const [du, dv] = lies ? [da, db] : [db, da];
  return { x: x + ((du - dv) * W) / Math.SQRT2, z: z + ((du + dv) * W) / Math.SQRT2 };
}

/** The bricks are worn, and here and there stand this much higher than the rest. */
const FLOOR = 0.016;

/** Leaves the wind has pushed together. It knows how high they reach, and the next one comes to rest on that. */
class Heap {
  private top = new Map<number, number>();
  private v = new THREE.Vector3();
  private m = new THREE.Matrix4();

  private each(g: THREE.BufferGeometry, x: number, y: number, z: number, lie: Lie, f: (cell: number, y: number) => void) {
    pose(this.m, x, y, z, lie);
    const at = g.attributes.position;
    for (let i = 0; i < at.count; i++) {
      this.v.fromBufferAttribute(at, i).applyMatrix4(this.m);
      f(Math.round(this.v.x * 18) * 4096 + Math.round(this.v.z * 18), this.v.y);
    }
  }

  /** Tips a leaf this way and that for as long as it sinks lower. */
  lay(g: THREE.BufferGeometry, x: number, z: number, o: { turn: number; size: number }) {
    const rise = (lie: Lie) => {
      let y = 0;
      this.each(g, x, 0, z, lie, (cell, low) => (y = Math.max(y, (this.top.get(cell) ?? FLOOR) - low)));
      return y;
    };
    let lie = { ...o, pitch: 0, bank: 0 };
    let y = rise(lie);
    for (let d = 0.3; d > 0.03; d *= 0.6)
      for (const [a, b] of [[d, 0], [-d, 0], [0, d], [0, -d]]) {
        const next = { ...lie, pitch: lie.pitch + a, bank: lie.bank + b };
        const h = rise(next);
        if (h < y) [lie, y] = [next, h];
      }
    this.each(g, x, y, z, lie, (cell, high) => this.top.set(cell, Math.max(this.top.get(cell) ?? FLOOR, high + 0.008)));
    return { y, lie };
  }
}

/** The back yard of an old house, late in the afternoon. */
export function brick(kit: Kit): Part[] {
  const dust = '#b3a48c';
  const r = new Rand(83);
  const white = chalkMaterial(kit);
  const chalks = [0.52, 0.34].map((long) => kit.mesh(kit.keep(chalkStub(kit, long, r)), white));
  const powder = chalkDust(kit);
  const stubs = new THREE.Group();
  stubs.add(...chalks, powder);
  const lies = [{ x: 0, z: 0, turn: 0.5, reach: 0.34 }, { x: 0.62, z: -0.3, turn: 2.3, reach: 0.24 }];
  lies.forEach(({ x, z, turn }, i) => {
    chalks[i].position.set(x, 0.004, z);
    chalks[i].rotation.y = turn;
  });
  powder.position.set(0.2, 0, -0.02);
  powder.scale.setScalar(0.72);

  const fan = palmFan(kit);
  const weed = kit.mesh(kit.keep(dandelion(kit, r)), weedMaterial(kit));
  weed.position.y = -0.02;
  const grass = new Litter(
    kit,
    kit.shapes([0.62, 0.42, 0.85]).map((height, i) => tuft(kit, 40 * height, height, new Rand(93 + i))),
    grassMaterial(kit, 'green', { dry: '#8c9447', pale: '#b7b96c', green: '#4d6d22' }),
    14,
  );

  const small = kit
    .shapes([
      { fold: 0.1, roll: 0.14, bow: -0.3, twist: 0.12, wave: 0.008 },
      { fold: 0.32, roll: 0.9, bow: 0.3, twist: -0.4, wave: 0.012 },
      { fold: -0.18, roll: -0.5, bow: -0.6, twist: 0.3, wave: 0.01 },
    ])
    .map((c, i) => leafGeometry(kit, LOCUST, c, new Rand(103 + i)));
  const locust = leafMaterial(kit, veinTexture(kit, LOCUST, { pairs: 8, angle: 0.95, palmate: false, size: 512 }), { dust, under: '#b9b48a', relief: 0.006 });
  const leaflets = new Litter(kit, small, locust, 30);
  const big = kit
    .shapes([
      { fold: 0.12, roll: 0.55, bow: -0.3, twist: 0.35, wave: 0.03 },
      { fold: -0.06, roll: -0.45, bow: -0.45, twist: -0.3, wave: 0.035 },
    ])
    .map((c, i) => leafGeometry(kit, POPLAR, c, new Rand(113 + i)));
  const broad = new Litter(
    kit,
    big,
    leafMaterial(kit, veinTexture(kit, POPLAR, { pairs: 8, angle: 0.92, palmate: true, size: 1024 }), { dust, under: '#c9bfa6', relief: 0.02 }),
    2,
  );

  /** Middle of the fan's blade in the plan: what the wind blew against it moves along with it. */
  const blade: Spot = { x: 0, z: 0 };

  return [
    {
      object: stubs,
      place(l) {
        const at = l.stand(stubs, l.tall ? l.clear.x - 0.8 : -2.55, -l.clear.z - (l.tall ? 0.62 : 0.72), 0, 0.72);
        for (const { x, z, turn, reach } of lies) l.touch({ ...at, x: at.x + x, z: at.z + z }, reach, 0.15, turn, 0.6, 0.25);
      },
    },
    {
      object: fan.object,
      place(l) {
        // put down with its handle towards whoever was using it
        const [x, z, turn] = l.tall ? [0.9, -l.clear.z - 2.35, 1.02] : [l.clear.x - 1.75, -l.clear.z - 2.0, 0.86];
        const [dx, dz] = [Math.cos(turn), -Math.sin(turn)];
        Object.assign(blade, { x: x + dx * fan.middle, z: z + dz * fan.middle });
        l.take(blade.x, blade.z, fan.radius * 0.97);
        for (const t of [0.35, 0.85]) l.take(x - dx * fan.handle * t, z - dz * fan.handle * t, 0.3);
        const at = l.stand(fan.object, x, z, turn, 0.3);
        l.touch({ ...at, x: at.x + dx * fan.middle, z: at.z + dz * fan.middle }, fan.radius * 1.05, fan.radius * 1.05, 0, 0.62, 0.9);
        l.touch({ ...at, x: at.x - dx * fan.handle * 0.5, z: at.z - dz * fan.handle * 0.5 }, fan.handle * 0.56, 0.17, turn, 0.5);
      },
    },
    {
      object: weed,
      place(l) {
        const [x, z] = l.tall ? [l.clear.x - 0.6, l.clear.z + 1.2] : [-l.clear.x + 2.5, -l.clear.z - 1.3];
        l.touch(l.stand(weed, x, z, 0.6, 0.9, { snap: toJoint }), 0.95, 0.95, 0, 0.5);
      },
    },
    {
      object: grass.object,
      place(l) {
        const p = new Rand(47);
        const roots: Spot[] = [];
        grass.begin(l);
        for (let tries = 0; roots.length < 13 && tries < 400; tries++) {
          const at = toJoint({ x: p.range(-1, 1) * (l.clear.x + 2.5), z: p.range(-l.clear.z - 5, l.clear.z + 1.6) });
          if (l.outside(at.x, at.z) < -0.7 || roots.some((r) => Math.hypot(r.x - at.x, r.z - at.z) < 1.4)) continue;
          roots.push(at);
          l.take(at.x, at.z, 0.6);
          // rooted: it cannot make room, so it only shows where there is some
          const size = p.range(0.8, 1.15) * (l.open(at.x, at.z, 0.4) ? 1 : 0);
          grass.put(Math.floor(p.next() * 3), at, { turn: p.next() * 6.28, size }, [p.next(), 0.55 + 0.45 * p.next(), 0, 0], [0.3, 0.3, 0.45], -0.03);
        }
        grass.done();
      },
    },
    {
      object: leaflets.object,
      place(l) {
        const p = new Rand(31);
        const heap = new Heap();
        leaflets.begin(l);
        broad.begin(l);
        let dropped = 0;
        const drop = (x: number, z: number, shown = 1) => {
          const shape = Math.floor(p.next() * 3) % small.length;
          const o = { turn: p.next() * 6.28, size: p.range(0.8, 1.15) };
          const kind: Kind = [p.next(), 0.2 + 0.7 * p.next(), 0.6 * p.next(), p.next()];
          // a leaf that is left out must not hold up the others either
          if (!kit.keeps(dropped++, l.near(x, z))) return;
          const { y, lie } = heap.lay(small[shape], x, z, o);
          leaflets.put(shape, { x, z }, { ...lie, size: o.size * shown }, kind, [0.36, 0.22, y < 0.03 ? 0.32 : 0], y);
        };
        interface Drift extends Spot { turn: number; long: number; wide: number }
        const drift = (o: Drift, n: number, at: Spot, shown = 1) => {
          for (let i = 0, tries = 0; i < n && tries < n * 20; tries++) {
            const [along, across] = [p.near(0, 1.5) * o.long, p.near(0, 1.5) * o.wide];
            const dx = Math.cos(o.turn) * along + Math.sin(o.turn) * across;
            const dz = Math.cos(o.turn) * across - Math.sin(o.turn) * along;
            if (l.outside(o.x + dx, o.z + dz) < 0.34) continue;
            drop(at.x + dx, at.z + dz, shown);
            i++;
          }
        };
        const corner = l.tall ? { x: -l.clear.x + 0.7, z: l.clear.z + 0.9 } : { x: l.clear.x - 1.2, z: l.clear.z + 1.0 };
        const here = l.at(corner.x, corner.z);
        // one leaf lies on the other, so they go together or not at all
        const shown = l.blank(here.x, here.z, 1.3) ? 1 : 0;
        drift({ ...corner, turn: 0.35, long: 1.35, wide: 0.4 }, 11, here, shown);
        // two broad leaves came later, and a few small ones on top of them
        [[-0.55, 0.12, 2.9], [0.75, 0.3, 0.8]].forEach(([dx, dz, turn], i) => {
          const at = { x: here.x + dx, z: here.z + dz };
          const shape = i % big.length;
          const { y, lie } = heap.lay(big[shape], at.x, at.z, { turn, size: 0.72 });
          broad.put(shape, at, { ...lie, size: 0.72 * shown }, [p.next(), 0.5 + 0.35 * p.next(), 0.5, 0.6], [0.86, 0.72, 0.34], y);
        });
        drift({ ...corner, turn: 0.35, long: 1.2, wide: 0.35 }, 8, here, shown);
        // some have fetched up against the fan
        const lee = l.tall ? { x: -1.4, z: -l.clear.z - 1.65, turn: 1.3, long: 0.6, wide: 0.3 } : { x: 2.7, z: -l.clear.z - 1.35, turn: 1.1, long: 0.7, wide: 0.3 };
        drift(lee, 6, l.at(lee.x, lee.z, blade));
        for (const { x, z } of l.scatter(p, 11, { size: 0.24, swept: 0.6, reach: 5, keep: true })) drop(x, z);
        leaflets.done();
        broad.done();
      },
    },
    { object: broad.object },
    fallingLeaves(kit, small, locust),
  ];
}
