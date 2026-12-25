import { about, rand, wander } from '../../dsp';
import { chirps } from '../../wild';
import { Away, drops } from '../away';

/** A kettle that never quite boils. Steam leaves the bottom in small bubbles, and the water closes over most of them with a blow before they are up. */
export function kettle(rate: number) {
  const t = new Away(rate, 13.7, true);
  const n = t.seconds;
  const heat = wander(Math.round(n * 0.7));
  const roll = wander(Math.round(n * 17));
  const force = (u: number) => (0.75 + 0.35 * heat(u)) * (0.62 + 0.42 * roll(u));
  for (const [hz, q, perSecond, g] of [[415, 1.4, 3700, 1], [1530, 2.5, 1500, 0.42], [3400, 1.4, 600, 0.09]])
    t.hiss(0, n, () => hz, q, (u) => g * force(u), (k) => drops(k, perSecond * n));
  t.hiss(0, n, () => 930, 0.6, (u) => 0.17 * force(u));
  for (let k = 0; k < 110 * n; k++) {
    const u = Math.random();
    if (Math.random() < force(u)) t.blip(u * n, 2.3 * about(0.5), 0.55 * Math.random() ** 1.5);
  }
  return t.dull(2700).level(-20);
}

/** Cobs burning under the kang. The bricks keep most of it in: what comes through is a draught and a dull crackling, where one crack may set off the next. */
export function fire(rate: number) {
  // Cracks can be told apart, so it takes longer until the same ones come round again.
  const t = new Away(rate, 19.7, true);
  const n = t.seconds;
  const draught = wander(Math.round(n * 1.2));
  const flicker = wander(Math.round(n * 7.7));
  t.hiss(0, n, (u) => 105 + 65 * draught(u), 0.9, (u) => 0.08 * (0.25 + 0.75 * flicker(u)) ** 2);
  t.hiss(0, n, () => 2500, 0.5, (u) => 0.034 * (0.4 + 0.6 * draught(u)));
  for (let k = 0; k < 17.6 * n; k++) {
    let g = Math.random() ** 2.4;
    for (let from = Math.random() * n; g > 0.003 && from < n - 0.01; from += 0.022 * about(0.8)) {
      t.knock(from, 0.00023 * about(0.5), 0.64 * g);
      t.tone(from, 1830 * about(0.36), 0.017 * about(0.5), 0.037 * g);
      if (Math.random() < 0.48) break;
      g *= rand(0.2, 1);
    }
  }
  return t.dull(1700).dull(4900).level(-20);
}

/** Sparrows in the yard, as much of them as paper windows let in. */
export function sparrows(rate: number, hz: number) {
  const outside = chirps(rate, hz);
  return new Away(rate, outside.seconds).add(outside, 0).dull(1300).level(-20);
}
