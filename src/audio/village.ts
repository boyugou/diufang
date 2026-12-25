import { about, between, drops, pick, rand, Take, wander, type Gradual, type Samples } from './dsp';
import type { Material } from './materials';

// What people have around them: a stone roller, a kettle, a clock, and the noise of the New Year some lanes away.

const hill = (u: number) => Math.sin(Math.PI * u);

/** The frame of a stone roller, old elm on iron pins. */
const FRAME: Material = { swings: 11, longest: 0.02, modes: [[540, 0.7], [890, 1], [1330, 0.8], [1880, 0.5], [2600, 0.25]] };
/** One turn of the roller: the pins stick and slip in their sockets, hundreds of times a second, and the whole frame sings with it. */
function creak(rate: number) {
  const t = new Take(rate, 1.5);
  const pitch = about(0.05);
  for (const [at, long, from, to, g] of [[0.02, rand(0.32, 0.5), 175, 262, 1], [0.6 * about(0.12), rand(0.2, 0.34), 232, 168, 0.55]]) {
    const grip = wander(9);
    for (let s = 0; s < long; ) {
      const u = s / long;
      const force = g * hill(u ** 0.7) ** 0.7 * (0.55 + 0.45 * grip(u));
      t.ring(at + s, FRAME, force * rand(0.7, 1), 0.0002, { pitch });
      s += about(0.035) / (pitch * (from + (to - from) * u + 26 * (grip(u) - 0.5)));
    }
  }
  t.hiss(0, 1.4, () => 170, 0.7, (u) => 0.05 * hill(u));
  return t.dull(2300).level(-20);
}

/** A kettle that never quite boils. Steam leaves the bottom in small bubbles, and the water closes over most of them with a blow before they are up. */
function* kettle(rate: number): Gradual {
  const t = new Take(rate, 9.1, true);
  const n = t.seconds;
  const heat = wander(Math.round(n * 0.7));
  const roll = wander(Math.round(n * 17));
  const force = (u: number) => (0.75 + 0.35 * heat(u)) * (0.62 + 0.42 * roll(u));
  for (const [hz, q, perSecond, g] of [[415, 1.4, 3700, 1], [1530, 2.5, 1500, 0.42], [3400, 1.4, 600, 0.09]]) {
    t.hiss(0, n, () => hz, q, (u) => g * force(u), (k) => drops(k, perSecond * n));
    yield;
  }
  t.hiss(0, n, () => 930, 0.6, (u) => 0.17 * force(u));
  for (let k = 0; k < 110 * n; k++) {
    const u = Math.random();
    if (Math.random() < force(u)) t.blip(u * n, 2.3 * about(0.5), 0.55 * Math.random() ** 1.5);
    if (k % 200 === 199) yield;
  }
  return t.dull(2700).level(-20);
}

const EMBER: Material = { swings: 34, longest: 0.03, modes: [[1700, 0.6], [2650, 1], [3900, 0.7], [5400, 0.4]] };
const STOVE: Material = { swings: 60, longest: 0.16, modes: [[290, 0.5], [470, 1], [760, 0.7], [1190, 0.5], [1840, 0.3]] };
/** The coals in the stove burn hollow and sink a little. */
function coal(rate: number) {
  const t = new Take(rate, 1.3);
  let at = 0.01;
  for (let k = 0, n = pick([1, 2, 2, 3]); k < n; k++) {
    const force = k ? rand(0.3, 0.7) : 1;
    t.ring(at, STOVE, 0.4 * force, 0.0016, { pitch: about(0.04) });
    t.grit(at, rand(0.08, 0.2), 60, 700, 3800, 0.35 * force, (u) => (1 - u) ** 1.5);
    for (let i = 0; i < 5; i++) t.ring(at + 0.22 * Math.random() ** 1.5, EMBER, force * Math.random() ** 2, 0.0002, { pitch: about(0.3) });
    at += rand(0.12, 0.42);
  }
  return t.dull(4200).level(-20);
}

/** The wooden case of an old clock on the wall. */
const CASE: Material = { swings: 28, longest: 0.08, modes: [[511, 0.4], [1040, 1], [2050, 0.5], [3200, 0.5]] };
/** One swing of the pendulum, there and back. A tooth lets go, the next one is caught, and the case answers. Tick and tock are not alike. */
function clock(rate: number) {
  const t = new Take(rate, 1.75);
  for (const [from, pitch] of [[0.005, 1], [0.85, 0.83]])
    for (const [after, g] of [[0, 0.64], [0.0052, 1], [0.0081, 0.45]]) t.ring(from + after * about(0.05), CASE, g * about(0.12), 0.0001, { pitch: pitch * about(0.01) });
  return t.dull(3200).level(-20);
}

/** A string of firecrackers behind many walls: no more of it left than a dry patter. */
function* crackers(rate: number): Gradual {
  const long = rand(3.5, 9);
  const t = new Take(rate, long + 1.4);
  const many = rand(16, 34);
  const pace = wander(Math.round(long * 1.6));
  // the first ones go off alone
  for (let at = 0.05; at < long; at += -Math.log(1 - Math.random()) / (many * (0.35 + 0.9 * pace(at / long)) * Math.min(1, 0.25 + at))) t.knock(at, 0.0009 * about(0.4), 10 ** rand(-0.75, 0));
  yield;
  return t.echo(0.7, 0.4).dull(1500).dull(2600).level(-20);
}

/** One big one, or one of those that go off twice, on the ground and again in the air. */
function* bang(rate: number): Gradual {
  const twice = Math.random() < 0.5;
  const t = new Take(rate, twice ? 4.2 : 2.8);
  const again = 0.05 + rand(1.1, 1.7);
  for (const [at, contact, g] of twice ? [[0.05, 0.005, 1], [again, 0.0028, 0.75]] : [[0.05, 0.004, 1]]) {
    t.knock(at, contact * about(0.2), g);
    t.hiss(at, 1.6, (u) => 520 - 330 * Math.sqrt(u), 0.6, (u) => 0.05 * g * Math.min(1, u * 40) * (1 - u) ** 4);
  }
  yield;
  return t.echo(1.1, 0.32).dull(900).level(-20);
}

const DRUM: Material = { swings: 15, longest: 0.3, modes: [[104, 1], [166, 0.9], [221, 0.7], [303, 0.55], [408, 0.4], [560, 0.25]] };
/** A gong bends when it is struck, and its note with it: the big one sinks by three semitones, the small one climbs by two. */
function gong(rate: number, hz: number, bend: number, t60: number) {
  const t = new Take(rate, t60 * 0.8);
  const rest = (u: number) => 2 ** ((bend / 12) * (1 - Math.exp(-u * 5)));
  for (const [ratio, g, share] of [[1, 1, 1], [1.58, 0.6, 0.7], [1.94, 0.55, 0.6], [2.79, 0.4, 0.4], [3.63, 0.25, 0.3]])
    t.sing(0, t60 * 0.8, (u) => hz * ratio * (ratio === 1 ? rest(u) : 1 + (rest(u) - 1) * 0.4), (u) => g * Math.min(1, u * 60) * 10 ** ((-2.4 * u) / share));
  return t;
}
/** Two brass cymbals, clapped together and held tight again. */
function cymbal(rate: number, t60: number) {
  const t = new Take(rate, t60);
  for (let k = 0; k < 46; k++) t.tone(0, between(420, 5200), t60 * rand(0.4, 1), rand(-1, 1) * 0.3, 0.001);
  t.hiss(0, t60 * 0.6, () => 2300, 0.5, (u) => 0.5 * Math.min(1, u * 30) * (1 - u) ** 3);
  return t;
}
/**
 * Figures that every village troupe has, as they are spoken: d drum, x cymbals and drum, X all of it with the big gong,
 * o the small gong, each half a beat long; a figure in brackets is played twice as fast.
 */
const FIGURES = ['d d X -', 'd X d X', 'd d X -', 'X x d x', 'X - d d', 'X x X -', 'o d X d', 'd d d d', 'X d x X', '- x d X'];
/** A troupe with drum, gongs and cymbals some lanes off, for as long as the wind stands right. */
function* troupe(rate: number): Gradual {
  const beat = 60 / rand(112, 132) / 2;
  const kit = {
    d: () => { const t = new Take(rate, 0.4); t.ring(0, DRUM, 1, 0.0018, { pitch: about(0.05) }); return t; },
    x: () => cymbal(rate, 0.35),
    X: () => cymbal(rate, 0.62).add(gong(rate, 655, -3, 1.3), 0, 0.55),
    o: () => gong(rate, 392, 2, 0.8),
  };
  const hits = Object.fromEntries(Object.entries(kit).map(([k, make]) => [k, [make(), make()]]));
  yield;
  const call = Array.from({ length: 2 }, () => pick(FIGURES));
  const tune = [...call, call[0], pick(FIGURES), ...call, pick(FIGURES), 'd d X -'].flatMap((f) => f.split(' '));
  const long = tune.length * beat;
  const t = new Take(rate, long + 1.6);
  tune.forEach((c, k) => {
    const at = 0.02 + k * beat + rand(0, 0.014);
    const g = (k % 4 ? 0.8 : 1) * rand(0.8, 1);
    if (c === '-') return;
    t.add(pick(hits[c]), at, g * (c === 'd' ? 1 : 0.62));
    if (c === 'X' || c === 'x') t.add(pick(hits.d), at, 0.8 * g);
    // The drummer never leaves a gap alone.
    if (c === 'd' && Math.random() < 0.3) t.add(pick(hits.d), at + beat / 2, 0.55 * g);
  });
  yield;
  t.echo(0.8, 0.3);
  const wind = wander(Math.round(long * 0.8));
  const { data } = t;
  for (let i = 0; i < data.length; i++) {
    const u = i / data.length;
    data[i] *= (0.25 + 0.75 * wind(u)) * Math.min(1, u * 4) ** 1.5 * Math.min(1, (1 - u) * 3.2) ** 1.5;
  }
  return t.dull(1300).dull(2600).level(-20);
}

export const village = { creak, kettle, coal, clock, crackers, bang, troupe } satisfies Record<string, (rate: number, ...o: number[]) => Samples | Gradual>;
