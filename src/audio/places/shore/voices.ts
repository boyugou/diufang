import { about, between, hill, pick, rand, wander, type Samples } from '../../dsp';
import { Away } from '../away';

/** The river farther out. Water that runs over stones is bubbles of all sizes, one after another. */
export function river(rate: number) {
  const t = new Away(rate, 10.1, true);
  const n = t.seconds;
  const flow = wander(Math.round(n * 4));
  const run = (u: number) => 0.8 + 0.3 * flow(u);
  for (let k = 0; k < 48 * n; k++) {
    const u = Math.random();
    const mm = between(1, 3.9);
    if (Math.random() < run(u)) t.blip(u * n, mm, 0.8 * (mm / 3) ** 0.85 * Math.random() ** 2.3, 1.4);
  }
  t.hiss(0, n, (u) => 900 * run(u), 0.55, (u) => 0.27 * run(u));
  t.grit(0, n, Math.round(320 * n), 1500, 5000, 0.45, run);
  return t.dull(1700).level(-20);
}

/**
 * One small wave on the sand, heard from the side: it gathers, trips over itself, runs up as a thin sheet and slides back,
 * and the foam goes on bursting. It reaches one ear a little before the other.
 */
export function wave(rate: number) {
  const size = rand(0.45, 1);
  const [trip, up, back] = [0.52 * about(0.2), 1.5 * about(0.15), 1.4 * about(0.2)];
  const lag = rand(0.1, 0.45);
  const first = Math.random() < 0.5 ? 0 : 1;
  const out: Samples[] = [];
  for (const side of [0, 1]) {
    const t = new Away(rate, lag + trip + up + back + 0.3);
    const at = side === first ? 0 : lag;
    const lap = wander(17);
    const uneven = (u: number) => 0.88 + 0.2 * lap(u);
    t.hiss(at, trip + 0.6, (u) => 325 * 1.9 ** u, 1.15, (u) => 0.85 * size * u * u * Math.min(1, (1 - u) * 3) * uneven(u));
    t.hiss(at + trip * 0.8, up + 0.4, (u) => 520 * 4.2 ** u, 0.6, (u) => 0.72 * size * Math.min(1, u * 3.8) * (1 - u) ** 1.5 * uneven(u));
    t.hiss(at + trip + up * 0.8, back, (u) => 680 * (1.2 - 0.5 * u), 0.6, (u) => 0.07 * hill(u ** 0.7) * uneven(u));
    for (let k = 0; k < 130 * size; k++) t.blip(at + trip + 0.7 * Math.random() ** 1.4, 1.7 * about(0.8), 0.17 * Math.random() ** 1.5);
    t.grit(at + trip, up + back, Math.round(2400 * (up + back)), 1900, 6000, 0.03, (u) => (1 - u) ** 1.4 * Math.min(1, u * 8));
    out.push(t.dull(4200).level(-20 - 9 * (1 - size)));
  }
  return out;
}

/** A white wagtail that flies off along the water, with a sharp double note at every bound. */
export function wagtail(rate: number) {
  const n = pick([1, 2, 2, 3]);
  const t = new Away(rate, n * 0.8 + 0.2);
  const voice = about(0.05);
  for (let k = 0, at = 0.005; k < n; k++) {
    const g = 1 - 0.22 * k;
    t.sing(at, 0.055, (u) => voice * (5600 - 2100 * u ** 0.7), (u) => 0.75 * g * hill(u ** 0.7), [0.08]);
    t.sing(at + 0.085, 0.075, (u) => voice * (3900 + 1900 * hill(u ** 1.2)), (u) => g * hill(u ** 0.8), [0.1]);
    at += rand(0.42, 0.8);
  }
  return t.dull(5000).level(-20);
}
