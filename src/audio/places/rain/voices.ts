import { about, between, rand, wander } from '../../dsp';
import type { Material } from '../../materials';
import { Away, drops } from '../away';

// Water itself makes no sound. What one hears are the blows of the drops, and the bubbles they shut in.

/**
 * Rain on the tiles overhead. Out of noise it would be a waterfall, and out of too many drops as well: one has to hear
 * a few of them, and the rest is their hum. The tiles are thick and lie in clay, so they answer low and briefly.
 */
export function roof(rate: number) {
  const t = new Away(rate, 11.3, true);
  const n = t.seconds;
  const heavy = wander(Math.round(n * 0.9));
  const gust = wander(Math.round(n * 2.3));
  const fall = (u: number) => 0.9 + 0.13 * heavy(u) + 0.07 * gust(u);
  for (const [hz, q, perSecond, g] of [[790, 1.6, 1000, 1], [980, 1.1, 1700, 0.5], [3500, 1.2, 1100, 0.3]]) t.hiss(0, n, () => hz, q, (u) => g * fall(u), (k) => drops(k, perSecond * n));
  for (const [hz, g] of [[1000, 0.16], [330, 0.34], [150, 0.2]]) t.hiss(0, n, () => hz, 0.5, (u) => g * fall(u));
  // the ones right above, each on a tile of its own
  for (let k = 0; k < 20 * n; k++) t.tone(Math.random() * n, between(700, 2600), 0.024, 0.45 * Math.random() ** 2);
  return t.dull(3400).level(-20);
}

const STONE: Material = { swings: 14, longest: 0.02, modes: [[720, 0.6], [1180, 1], [1900, 0.8], [2900, 0.4]] };
/**
 * One of the drops that fall from the edge of the eaves, always into the same hollow. `deep` is how much water stands
 * in it, from bare stone to a puddle, and `mm` the bubble it usually takes down with it.
 */
export function drop(rate: number, deep: number, mm: number) {
  const t = new Away(rate, 0.42);
  const force = rand(0.7, 1);
  if (deep < 1) t.ring(0.001, STONE, 0.5 * force * (1 - deep), 0.0009, { pitch: about(0.08) });
  // It bursts, and what it throws up comes down around it.
  t.hiss(0.001, 0.018, () => 1300 * about(0.2), 1.2, (u) => 0.28 * force * Math.min(1, u * 6) * (1 - u) ** 2);
  t.grit(0.004, 0.1, 26, 2400, 8000, 0.25 * force, (u) => (1 - u) ** 2);
  // The hole it has made in the water closes over a bubble, and the splashes shut in smaller ones.
  let at = 0.034 * about(0.35);
  let size = mm * about(0.2);
  let loud = force * deep * rand(0.25, 0.8);
  for (let k = Math.round(rand(0.4 * deep, 3.7 * deep)); k > 0; k--) {
    t.blip(at, size, loud);
    at += 0.038 * about(0.6);
    size = Math.max(0.5, size * 0.52 * about(0.3));
    loud *= rand(0.3, 0.9);
  }
  return t.dull(6500).level(-20 - 6 * Math.random() ** 2);
}
