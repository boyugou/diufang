import { about, between, hill, pick, rand, wander } from '../../dsp';
import { Away } from '../away';

/**
 * Dry straw in a hot wind: no leaf is left to brush against another, only stalks that hiss and tick.
 * `wind` is how much of the wind itself is in it, where it does not blow on its own.
 */
export function straw(rate: number, wind: number) {
  const t = new Away(rate, 8.7, true);
  const points = (perSecond: number) => Math.round(perSecond * t.seconds);
  const sway = wander(points(3));
  const shiver = wander(points(19));
  for (const [hz, q, g] of [[1500, 0.8, 0.8], [2700, 0.9, 1], [4600, 1, 0.6]]) {
    const own = wander(points(27));
    t.hiss(0, t.seconds, () => hz, q, (u) => g * (0.08 + (0.25 + 0.75 * sway(u)) * (0.6 * shiver(u) + 0.4 * own(u)) ** 2.6));
  }
  t.grit(0, t.seconds, points(140), 1900, 6200, 0.5, (u) => sway(u) * (0.4 + 0.6 * shiver(u)));
  if (wind) t.hiss(0, t.seconds, (u) => 600 + 250 * sway(u), 2.4, (u) => wind * (0.2 + 0.8 * sway(u)) * (0.5 + 0.5 * shiver(u)));
  return t.dull(4200).level(-20);
}

/**
 * A lark, too high up to be seen. It repeats a figure a few times and goes on to the next, without a pause for breath,
 * so the next stretch begins right where this one ends. The wind takes some of it away.
 */
export function lark(rate: number) {
  const t = new Away(rate, rand(4, 6.5));
  const wind = wander(Math.round(t.seconds * 1.4));
  for (let at = 0; at < t.seconds - 0.2; at += rand(0, 0.05)) {
    const [low, high, long, rest] = [between(2100, 3300), between(3100, 5400), rand(0.035, 0.12), rand(0.02, 0.06)];
    const bend = pick([(u: number) => u, (u: number) => 1 - u, hill, (u: number) => 1 - hill(u)]);
    const trill = Math.random() < 0.3 ? rand(28, 55) : 0;
    const loud = rand(0.45, 1);
    for (let k = Math.floor(rand(1, 8)); k > 0 && at < t.seconds - 0.2; k--) {
      const g = loud * (0.45 + 0.55 * wind(at / t.seconds));
      t.sing(at, long, (u) => (low + (high - low) * bend(u)) * (1 + (trill && 0.05 * Math.sin(2 * Math.PI * trill * long * u))), (u) => g * hill(u) ** 0.7);
      at += (long + rest) * about(0.04);
    }
  }
  return t.dull(3000).level(-20);
}

/** 四声杜鹃, whose four notes every farmer here hears as 算黄算割: the wheat is yellow, cut the wheat. Here it calls from beyond the fields. */
export function suanhuang(rate: number) {
  const hz = 1370 * about(0.02);
  const t = new Away(rate, 1.05);
  [1, 0.96, 1.08, 0.84].forEach((p, k) => {
    const [at, long, g] = [0.005 + k * 0.26, [0.13, 0.13, 0.155, 0.21][k], k === 2 ? 1 : 0.85];
    // Each note comes up from below and arches, and some breath goes with it.
    t.sing(at, long, (u) => hz * p * (1 + 0.1 * hill(u) - 0.09 * Math.exp(-12 * u)), (u) => g * hill(u ** 0.9) ** 1.2, [0.17, 0.05]);
    t.hiss(at, long, () => hz * p * 1.2, 1.4, (u) => 0.09 * g * hill(u));
  });
  return t.dull(4000).level(-20);
}
