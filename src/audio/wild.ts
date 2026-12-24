import { about, between, hush, pick, rand, Take, wander, type Samples } from './dsp';
import type { Material } from './materials';

// What lives and moves around the board. All of it is heard from some way off, so the
// highs are already worn down, and none of it is ever the same twice.

/** What wind is made of. */
function noise(rate: number) {
  return hush(Math.round(rate * 5.3));
}
/** A slow unrest around 0, from about -0.5 to 0.5: slow, slower, slowest. */
function flutter(rate: number) {
  const [a, b, c] = [wander(12), wander(31), wander(64)];
  const n = 13 * rate;
  return Float32Array.from({ length: n }, (_, i) => 0.45 * a(i / n) + 0.35 * b(i / n) + 0.2 * c(i / n) - 0.5);
}

const hill = (u: number) => Math.sin(Math.PI * u);

/** A long sound, made a stretch at a time so that something more urgent never waits for all of it. */
type Gradual = Generator<undefined, Samples>;

/**
 * Leaves in the wind. A single touch is too small to hear; what one hears is brush after
 * soft brush, a twig at a time, and the same twig sounds at all pitches at once.
 * `wind` is how much of the wind itself is in it, where it does not blow on its own.
 */
function* leaves(rate: number, hz: number, wind = 0): Gradual {
  const t = new Take(rate, 7.1, true);
  const points = (perSecond: number) => Math.round(perSecond * t.seconds);
  const branch = wander(points(4));
  const twig = wander(points(15));
  for (const [k, g] of [[0.75, 0.7], [1.3, 1], [2.3, 0.85], [4, 0.45]]) {
    const own = wander(points(21));
    t.hiss(0, t.seconds, () => hz * k, 1.1, (u) => g * (0.1 + (0.3 + 0.7 * branch(u)) * (0.65 * twig(u) + 0.35 * own(u)) ** 2.4));
    yield;
  }
  if (wind) t.hiss(0, t.seconds, (u) => hz * (0.34 + 0.16 * branch(u)), 2.8, (u) => wind * (0.2 + 0.8 * branch(u)) * (0.5 + 0.5 * twig(u)));
  return t.level(-20);
}

/** Two cicadas far off. The drums in their sides beat hundreds of times a second, and swell about once a second. */
function* cicadas(rate: number, hz: number): Gradual {
  const t = new Take(rate, 6.1, true);
  for (let voice = 0; voice < 2; voice++) {
    const own = hz * about(0.05);
    const n = Math.round(t.seconds * rand(240, 300));
    const shiver = wander(Math.round(t.seconds * 11));
    const swell = wander(Math.round(t.seconds * 1.1));
    for (let k = 0; k < n; k++) {
      const u = (k + rand(0, 0.4)) / n;
      const g = (voice ? 0.65 : 1) * (0.55 + 0.45 * shiver(u)) * (0.16 + 0.84 * swell(u)) * rand(0.76, 1);
      const f = own * about(0.02);
      t.tone(u * t.seconds, f, 0.0115, g);
      t.tone(u * t.seconds, f * 1.38, 0.009, 0.33 * g);
    }
    yield;
  }
  return t.level(-20);
}

/** One stroke after another of a cricket's wing, each louder than the last, sinking in pitch, none quite clean. */
function chirp(t: Take, at: number, hz: number, strokes: number, gain = 1) {
  for (let k = 0; k < strokes; k++) {
    const g = gain * (0.45 + (0.55 * (k + 1)) / strokes) * rand(0.72, 1);
    const f = hz * about(0.012);
    t.sing(at + k * 0.0375 * about(0.04), 0.029, (u) => f * (1.029 - 0.073 * u), (u) => g * Math.sin(Math.PI * u) ** 1.3 * rand(0.7, 1), [0.1]);
  }
}
function cricket(rate: number, hz: number, strokes: number) {
  const t = new Take(rate, 0.04 * strokes + 0.02);
  chirp(t, 0, hz, strokes);
  return t.level(-20);
}
/** The rest of the field: crickets too far away to tell apart. */
function* field(rate: number): Gradual {
  const t = new Take(rate, 8.3, true);
  for (let k = 0; k < 11; k++) {
    const [hz, strokes, gain] = [between(3700, 5100), pick([3, 4, 5, 7]), rand(0.25, 1)];
    const n = Math.round(t.seconds / rand(0.55, 1.05));
    for (let i = 0; i < n; i++) chirp(t, (t.seconds * (i + rand(0, 0.12))) / n, hz, strokes, gain);
    yield;
  }
  return t.level(-20);
}

/** 四声杜鹃, whose four notes every farmer here hears as 算黄算割: the wheat is yellow, cut the wheat. */
function cuckoo(rate: number) {
  const base = 880 * about(0.03);
  const t = new Take(rate, 1.3);
  [1, 0.97, 1.06, 0.79].forEach((p, k) => {
    const long = k === 3 ? 0.27 : 0.185;
    t.sing(k * 0.265, long, (u) => base * p * (1 + 0.035 * hill(u) - 0.03 * u), (u) => (k === 2 ? 1 : 0.85) * Math.sin(Math.PI * u ** 0.75) ** 1.3, [0.06, 0.015]);
  });
  return t.level(-20);
}

/** A few chirps of one tree sparrow. */
function sparrow(rate: number, voice: number) {
  const n = Math.floor(rand(1, 7));
  const t = new Take(rate, 0.2 + n * 0.42);
  let at = 0;
  for (let k = 0; k < n; k++) {
    const hz = voice * about(0.06);
    const g = rand(0.45, 1);
    if (Math.random() < 0.35) t.sing(at, rand(0.035, 0.05), (u) => hz * (1.75 - 0.75 * u ** 0.6), (u) => g * Math.sin(Math.PI * u ** 0.5), [0.12]);
    else t.sing(at, rand(0.075, 0.12), (u) => hz * (1 + 0.42 * Math.sin(Math.PI * u ** 0.75) - 0.08 * u), (u) => g * hill(u) ** 0.8, [0.14, 0.04]);
    at += rand(0.13, 0.42);
  }
  return t.level(-20);
}

/** A crow over the fields. A caw is a rough voice: pulses, uneven, through a wide hard throat. */
function crow(rate: number) {
  const n = pick([2, 3, 3, 4]);
  const t = new Take(rate, 0.66 * n + 0.2);
  const voice = about(0.06);
  const throat = [[1430, 0.005, 1], [1700, 0.007, 0.95], [3400, 0.0042, 0.8]] as const;
  for (let k = 0; k < n; k++) {
    const from = k * 0.64 * about(0.06);
    const long = rand(0.3, 0.42);
    const force = (u: number) => Math.min(1, u * 16) * (1 - u) ** 0.9;
    for (let at = 0, i = 0; at < long; i++) {
      const u = at / long;
      for (const [hz, t60, g] of throat) t.tone(from + at, hz * voice * (1 - 0.1 * u), t60, g * force(u) * (i % 2 ? 0.82 : 1) * rand(0.75, 1));
      at += 1 / (590 * voice * (1 + 0.15 * Math.sin(Math.PI * u ** 0.6) - 0.2 * u) * about(0.055));
    }
    for (const [hz, , g] of throat.slice(0, 2)) t.hiss(from, long, (u) => hz * voice * (1 - 0.1 * u), 3, (u) => 0.55 * g * force(u));
  }
  return t.level(-20);
}

/** Pigeons on a roof some courtyards away. The long note is rolled in the throat, and the octave is louder than the voice itself. */
function pigeon(rate: number) {
  const n = pick([2, 3, 3, 4]);
  const t = new Take(rate, n * 1.12 + 0.3);
  const base = 215 * about(0.06);
  const octave = [1.15, 0.15, 0.02];
  for (let k = 0; k < n; k++) {
    const at = k * 1.12 * about(0.03);
    const shake = wander(60);
    const [long, roll] = [0.62 * about(0.05), 26.5 * about(0.08)];
    const rolled = (u: number) => 0.5 + 0.5 * Math.cos(2 * Math.PI * roll * long * u * (1 - 0.15 * u));
    t.sing(at, 0.145, (u) => base * (0.96 + 0.1 * u), (u) => 0.6 * Math.sin(Math.PI * u ** 0.8), octave);
    t.sing(
      at + 0.225,
      long,
      (u) => base * (1 + 0.41 * Math.sin(Math.PI * u ** 0.7) - 0.26 * u) * (1 - 0.24 * (1 - 0.15 * u) * rolled(u)) * (1 + 0.027 * (shake(u) - 0.5)),
      (u) => Math.sin(Math.PI * u ** 0.6) ** 0.8 * (1 - 0.28 * rolled(u)),
      octave,
    );
    t.hiss(at + 0.225, long, () => base * 1.6, 1.1, (u) => 0.27 * hill(u) * (1 - 0.28 * rolled(u)));
    t.sing(at + 0.24 + long, 0.17, (u) => base * 0.93 * (1 - 0.08 * u), (u) => 0.5 * Math.sin(Math.PI * u ** 0.8), octave);
  }
  return t.level(-20);
}

const BELL: Material = {
  swings: 4200,
  longest: 5,
  modes: [[1181, 0.55], [1183.6, 0.35], [2437, 1], [2443, 0.5], [4080, 0.55], [4092, 0.3], [5960, 0.25]],
};
/** One touch of the small bronze bell under the eaves. */
function bell(rate: number) {
  const t = new Take(rate, 3.4);
  t.ring(0, BELL, 1, 0.00028);
  return t.level(-20);
}

/** Snow lets go of a branch and sifts down. */
function sift(rate: number) {
  const t = new Take(rate, 1.1);
  t.grit(0, 0.85, 1500, 700, 4200, 0.6, (u) => Math.sin(Math.PI * u ** 0.6) ** 1.5);
  t.hiss(0.5, 0.35, (u) => 420 - 120 * u, 0.8, (u) => 0.5 * (1 - u) ** 2 * Math.min(1, u * 20));
  return t.level(-20);
}

export const wild = { noise, flutter, leaves, cicadas, cricket, field, cuckoo, sparrow, crow, pigeon, bell, sift };
