import { about, between, drops, pick, rand, Take, wander, type Gradual, type Samples } from './dsp';
import type { Material } from './materials';

// Rain, a river and thunder. Water itself makes no sound: what one hears are the blows of the drops,
// the bubbles they shut in, and foam.

const hill = (u: number) => Math.sin(Math.PI * u);

/**
 * Rain on the tiles overhead. Out of noise it would be a waterfall: rain is thousands of blows in a second, of which
 * one hears a few and the rest is their hum. The tiles are thick and lie in clay, so they answer low and briefly.
 */
function* roof(rate: number): Gradual {
  const t = new Take(rate, 11.3, true);
  const n = t.seconds;
  const heavy = wander(Math.round(n * 0.9));
  const gust = wander(Math.round(n * 2.3));
  const fall = (u: number) => 0.9 + 0.13 * heavy(u) + 0.07 * gust(u);
  for (const [hz, q, perSecond, g] of [[790, 1.6, 3500, 1], [980, 1.1, 6000, 0.5], [3500, 1.2, 4000, 0.3]]) {
    t.hiss(0, n, () => hz, q, (u) => g * fall(u), (k) => drops(k, perSecond * n));
    yield;
  }
  // all the rain farther off, of which only a hum is left
  for (const [hz, g] of [[1000, 0.16], [330, 0.34], [150, 0.2]]) t.hiss(0, n, () => hz, 0.5, (u) => g * fall(u));
  yield;
  // the ones right above, each on a tile of its own
  for (let k = 0; k < 7 * n; k++) t.tone(Math.random() * n, between(700, 2600), 0.024, 0.45 * Math.random() ** 2);
  return t.dull(2900).level(-20);
}

/** The same rain on leaves across the yard. They give way, so it is softer, and the wind shakes more out of them. */
function* wet(rate: number): Gradual {
  const t = new Take(rate, 9.7, true);
  const n = t.seconds;
  const branch = wander(Math.round(n * 1.5));
  const twig = wander(Math.round(n * 10));
  const fall = (u: number) => 0.62 + 0.45 * branch(u) + 0.3 * twig(u);
  for (const [hz, q, perSecond, g] of [[640, 0.8, 1500, 1], [1150, 1.1, 2000, 0.5], [3100, 0.8, 400, 0.24]]) {
    t.hiss(0, n, () => hz, q, (u) => g * fall(u), (k) => drops(k, perSecond * n));
    yield;
  }
  t.hiss(0, n, () => 1200, 0.5, (u) => 0.45 * fall(u));
  return t.dull(3400).level(-20);
}

/** The gutter in the yard. Water that runs is bubbles of all sizes, one after another. */
function* gutter(rate: number): Gradual {
  const t = new Take(rate, 10.1, true);
  const n = t.seconds;
  const flow = wander(Math.round(n * 4));
  const run = (u: number) => 0.8 + 0.3 * flow(u);
  for (let k = 0; k < 48 * n; k++) {
    const u = Math.random();
    const mm = between(1, 3.9);
    if (Math.random() < run(u)) t.blip(u * n, mm, 0.8 * (mm / 3) ** 0.85 * Math.random() ** 2.3, 1.4);
    if (k % 100 === 99) yield;
  }
  t.hiss(0, n, (u) => 900 * run(u), 0.55, (u) => 0.27 * run(u));
  t.grit(0, n, Math.round(320 * n), 1500, 5000, 0.45, run);
  return t.dull(2700).level(-20);
}

const STONE: Material = { swings: 14, longest: 0.02, modes: [[720, 0.6], [1180, 1], [1900, 0.8], [2900, 0.4]] };
/**
 * One of the drops that fall from the edge of the eaves, always into the same hollow. `deep` is how much water stands
 * in it, from bare stone to a puddle, and `mm` the bubble it usually takes down with it.
 */
function drop(rate: number, deep: number, mm: number) {
  const t = new Take(rate, 0.42);
  const force = rand(0.7, 1);
  if (deep < 1) t.ring(0.001, STONE, 0.5 * force * (1 - deep), 0.0005, { pitch: about(0.08) });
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
  return t.dull(6500).level(-20);
}

/**
 * Thunder behind the hills. The flash was miles long, so it arrives for many seconds: every stretch of it that lay across
 * the line of sight is a clap of its own, each made of hundreds of single shocks, and only their lows get this far.
 */
function* thunder(rate: number): Gradual {
  const t = new Take(rate, rand(13, 19));
  const n = t.seconds;
  let next = 0.5;
  const claps = Array.from({ length: pick([3, 4, 5]) }, (_, k) => {
    next += rand(0.7, 2);
    return { at: next, loud: k ? rand(0.25, 0.85) : 0.9, rise: rand(0.15, 0.5), fall: rand(0.9, 1.9) };
  });
  const roll = wander(Math.round(6 * n));
  const force = (u: number) => {
    let sum = 0;
    for (const { at, loud, rise, fall } of claps) sum += loud * (u * n < at ? Math.exp(-(((at - u * n) / rise) ** 2)) : Math.exp((at - u * n) / fall));
    return sum * (0.65 + 0.35 * roll(u)) * Math.min(1, (1 - u) * 6);
  };
  for (let k = 0; k < 300 * n; k++) {
    const u = Math.random();
    t.knock(u * n, between(0.005, 0.016), (Math.random() < 0.5 ? -1 : 1) * force(u) * Math.random() ** 3.5);
    if (k % 1000 === 999) yield;
  }
  t.hiss(0, n, () => 130, 0.6, (u) => 0.36 * force(u));
  yield;
  return t.echo(2.4, 0.45).dull(480).dull(560).level(-20);
}

/**
 * One small wave on the sand, heard from the side: it gathers, trips over itself, runs up as a thin sheet and slides back,
 * and the foam goes on bursting. It reaches one ear a little before the other.
 */
function* wave(rate: number): Gradual<Samples[]> {
  const size = rand(0.45, 1);
  const [trip, up, back] = [0.52 * about(0.2), 1.5 * about(0.15), 1.4 * about(0.2)];
  const lag = rand(0.1, 0.45);
  const first = Math.random() < 0.5 ? 0 : 1;
  const out: Samples[] = [];
  for (const side of [0, 1]) {
    const t = new Take(rate, lag + trip + up + back + 0.3);
    const at = side === first ? 0 : lag;
    const lap = wander(17);
    const uneven = (u: number) => 0.88 + 0.2 * lap(u);
    t.hiss(at, trip + 0.6, (u) => 325 * 1.9 ** u, 1.15, (u) => 0.85 * size * u * u * Math.min(1, (1 - u) * 3) * uneven(u));
    t.hiss(at + trip * 0.8, up + 0.4, (u) => 520 * 4.2 ** u, 0.6, (u) => 0.72 * size * Math.min(1, u * 3.8) * (1 - u) ** 1.5 * uneven(u));
    t.hiss(at + trip + up * 0.8, back, (u) => 680 * (1.2 - 0.5 * u), 0.6, (u) => 0.07 * hill(u ** 0.7) * uneven(u));
    yield;
    for (let k = 0; k < 130 * size; k++) t.blip(at + trip + 0.7 * Math.random() ** 1.4, 1.7 * about(0.8), 0.17 * Math.random() ** 1.5);
    t.grit(at + trip, up + back, Math.round(2400 * (up + back)), 1900, 6000, 0.03, (u) => (1 - u) ** 1.4 * Math.min(1, u * 8));
    yield;
    out.push(t.dull(4200).level(-20));
  }
  return out;
}

export const water = { roof, wet, gutter, drop, thunder, wave };
