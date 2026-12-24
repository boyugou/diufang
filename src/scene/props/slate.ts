import { fallingLeaves, steam } from './air';
import { blossomMaterial, FLOWERS, flower, PETALS, petal } from './blossom';
import { teaBowl } from './celadon';
import { Rand, type Kit, type Part } from './kit';
import { LOCUST, leafGeometry, leafMaterial, veinTexture } from './leaf';
import { Litter } from './litter';

/** A stone table in May, under a locust tree that is shedding its flowers. */
export function slate(kit: Kit): Part[] {
  const tea = teaBowl(kit);
  const white = blossomMaterial(kit);
  const whole = new Litter(kit, kit.shapes(FLOWERS).map((f, i) => flower(kit, f, new Rand(29 + i))), white, 20, { strewn: true });
  const petals = new Litter(kit, kit.shapes(PETALS).map((f, i) => petal(kit, f, new Rand(39 + i))), white, 36, { strewn: true });
  const leaves = new Litter(
    kit,
    kit
      .shapes([
        { fold: 0.14, roll: 0.12, bow: -0.2, twist: 0.08, wave: 0.004 },
        { fold: 0.2, roll: 0.3, bow: 0.22, twist: -0.2, wave: 0.006 },
      ])
      .map((c, i) => leafGeometry(kit, LOCUST, c, new Rand(49 + i))),
    leafMaterial(kit, veinTexture(kit, LOCUST, { pairs: 8, angle: 0.95, palmate: false, size: 512 }), { dust: '#a7a79c', under: '#a3b089', relief: 0.005, fresh: '#4f7430' }),
    6,
  );
  return [
    {
      object: tea.object,
      place(l) {
        const at = l.stand(tea.object, l.tall ? l.clear.x - 1.15 : -2.5, -l.clear.z - 0.82, l.tall ? 0.1 : -0.35, tea.radius);
        l.touch(at, 0.86, 0.86, 0, 0.72, tea.foot / 0.86);
      },
    },
    ...(kit.light ? [] : [steam(kit, tea.object, tea.gap)]),
    {
      object: whole.object,
      place(l) {
        const p = new Rand(8);
        for (const litter of [whole, petals, leaves]) litter.begin(l);
        for (const at of l.scatter(p, 34, { size: 0.22, swept: 0.5, reach: 1.8, keep: true })) {
          const [turn, size] = [p.next() * 6.28, p.range(0.85, 1.15)];
          whole.put(Math.floor(p.next() * FLOWERS.length), at, { turn, size }, [p.next(), 0.62 * Math.pow(p.next(), 1.8), 0, 0], [0.26, 0.2, 0.32]);
        }
        for (const at of l.scatter(p, 52, { size: 0.12, swept: 0.5, reach: 1.8 })) {
          const turn = p.next() * 6.28;
          petals.put(Math.floor(p.next() * PETALS.length), at, { turn, size: p.range(0.8, 1.1) }, [p.next(), 0.75 * Math.pow(p.next(), 1.4), 0, 0], [0.17, 0.15, 0.22]);
        }
        for (const at of l.scatter(p, 5, { size: 0.3, swept: 0.6, reach: 1.8, keep: true })) {
          const turn = p.next() * 6.28;
          leaves.put(Math.floor(p.next() * 2), at, { turn, size: p.range(0.85, 1.1) }, [p.next(), 0.12 * p.next(), 0, 0], [0.34, 0.2, 0.3]);
        }
        for (const litter of [whole, petals, leaves]) litter.done();
      },
    },
    { object: petals.object },
    { object: leaves.object },
    fallingLeaves(kit, [...petals.shapes, ...whole.shapes], white),
  ];
}
