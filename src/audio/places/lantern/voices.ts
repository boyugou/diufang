import { about, between, pick, rand, Take, wander } from '../../dsp';
import type { Material } from '../../materials';
import { Away } from '../away';

// The evening of the fifteenth, some lanes away. What is sharp in it has stayed behind the walls.

/** A string of firecrackers. Each is a slap on the air and a spit of burning powder, and the walls make one long patter of them. */
export function crackers(rate: number) {
  const long = rand(3.5, 9);
  const t = new Away(rate, long + 1.6);
  const pace = wander(Math.round(long * 5.5));
  // The first ones go off alone, before the fuse has caught.
  for (let at = 0.02; at < long; at -= Math.log(1 - Math.random()) / (52 * (0.6 + 0.6 * pace(at / long)) * Math.min(1, 0.08 + 0.7 * at))) {
    const g = 10 ** rand(-0.62, 0);
    t.knock(at, between(0.0009, 0.0015), g);
    t.hiss(at, 0.036, () => 2500, 0.6, (u) => 0.42 * g * (1 - u) ** 3);
  }
  return t.echo(0.93, 0.42).dull(2000).dull(5000).level(-20);
}

/** A big one by itself, or one of those that go off twice, on the ground and again in the air. */
export function bang(rate: number) {
  const again = rand(0.9, 1.3);
  const twice = Math.random() < 0.5;
  const t = new Away(rate, 3.2 + (twice ? again : 0));
  for (const [at, size, g] of twice ? [[0.02, 1, 1], [0.02 + again, 0.67, 0.74]] : [[0.02, 1.1, 1]]) {
    const contact = 0.001 * size * about(0.2);
    t.knock(at, contact, g);
    t.knock(at + contact, 4 * contact, -0.64 * g);
    t.hiss(at, 1.3, (u) => 1080 - 950 * Math.sqrt(u), 0.63, (u) => 0.145 * g * Math.min(1, u * 60) * (1 - u) ** 3.5);
  }
  return t.echo(1.14, 0.2).dull(950).dull(6000).level(-20);
}

const DRUM: Material = { swings: 15, longest: 0.29, modes: [[117, 1], [186, 0.9], [250, 0.7], [342, 0.33], [456, 0.24], [632, 0.15]] };
function drum(rate: number) {
  const t = new Take(rate, 0.4);
  t.ring(0, DRUM, 1, 0.0024, { pitch: about(0.05) });
  t.hiss(0, 0.05, () => 900, 0.7, (u) => 0.25 * (1 - u) ** 2);
  return t;
}
/** A gong bends when it is struck, and its note with it: the big one sinks by two or three semitones, the small one climbs by two. */
function gong(rate: number, hz: number, bend: number, t60: number) {
  const t = new Take(rate, t60 * 0.8);
  const rest = (u: number) => 2 ** ((bend / 12) * (1 - Math.exp(-u * 5)));
  for (const [ratio, g, share] of [[1, 1, 1], [1.58, 0.6, 0.7], [1.94, 0.55, 0.6], [2.79, 0.4, 0.4], [3.63, 0.25, 0.3], [4.4, 0.2, 0.25]])
    t.sing(0, t60 * 0.8, (u) => hz * ratio * (ratio === 1 ? rest(u) : 1 + (rest(u) - 1) * 0.4), (u) => g * Math.min(1, u * 60) * 10 ** ((-2.4 * u) / share));
  return t;
}
/** Two brass cymbals, clapped together and held tight again. */
function cymbal(rate: number, t60: number) {
  const t = new Take(rate, t60);
  for (let k = 0; k < 23; k++) t.tone(0, between(380, 3100), t60 * rand(0.4, 1), rand(-0.3, 0.3), 0.001);
  t.hiss(0, t60 * 0.7, () => 2560, 0.6, (u) => 1.1 * Math.min(1, u * 40) * (1 - u) ** 3);
  return t;
}
/** Half a beat each: d the drum, x cymbals with it, X the big gong too, o the small gong. The figures are ours, of the kind such troupes play. */
const FIGURES = ['d d X -', 'd X d X', 'X x d x', 'X - d d', 'X x X -', 'o d X d', 'd d d d', 'X d x X', '- x d X'];
/** Drum, gongs and cymbals, for as long as the wind stands right. */
export function troupe(rate: number) {
  const beat = 30 / rand(104, 132);
  const kit: Record<string, () => Take> = {
    d: () => drum(rate),
    x: () => cymbal(rate, 0.27),
    X: () => cymbal(rate, 0.44).add(gong(rate, 540, -2.6, 0.9), 0, 0.71),
    o: () => gong(rate, 392, 2, 0.8),
  };
  const hits = Object.fromEntries(Object.entries(kit).map(([k, make]) => [k, [make(), make()]]));
  const [call, answer] = [pick(FIGURES), pick(FIGURES)];
  const round = () => [call, answer, call, pick(FIGURES), call, answer, pick(FIGURES), 'd d X -'];
  const tune = [...round(), ...round()].flatMap((f) => f.split(' '));
  const long = tune.length * beat;
  const t = new Away(rate, long + 1.2);
  tune.forEach((c, k) => {
    if (c === '-') return;
    const at = 0.02 + k * beat + rand(0, 0.014);
    const g = (k % 4 ? 0.8 : 1) * rand(0.8, 1);
    t.add(pick(hits[c]), at, g * (c === 'd' ? 1 : 0.49));
    if (c === 'X' || c === 'x') t.add(pick(hits.d), at, 0.8 * g);
    // The drummer never leaves a gap alone.
    if (c === 'd' && Math.random() < 0.3) t.add(pick(hits.d), at + beat / 2, 0.55 * g);
  });
  t.echo(0.5, 0.25);
  const wind = wander(Math.round(long * 0.8));
  t.carry((u) => (0.25 + 0.75 * wind(u)) * Math.min(1, u * 4) ** 1.5 * Math.min(1, (1 - u) * 3.2) ** 1.5);
  return t.dull(1700).dull(4000).level(-20);
}
