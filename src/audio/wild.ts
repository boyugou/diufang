import { about, between, hush, pick, rand, Take, wander, type Gradual } from './dsp';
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

/** Dry straw in a hot wind: no leaf is left to brush against another, only stalks that hiss and tick. */
function* straw(rate: number): Gradual {
  const t = new Take(rate, 8.7, true);
  const points = (perSecond: number) => Math.round(perSecond * t.seconds);
  const sway = wander(points(3));
  const shiver = wander(points(19));
  for (const [hz, q, g] of [[1500, 0.8, 0.8], [2700, 0.9, 1], [4600, 1, 0.6]]) {
    const own = wander(points(27));
    t.hiss(0, t.seconds, () => hz, q, (u) => g * (0.08 + (0.25 + 0.75 * sway(u)) * (0.6 * shiver(u) + 0.4 * own(u)) ** 2.6));
    yield;
  }
  t.grit(0, t.seconds, points(140), 1900, 6200, 0.5, (u) => sway(u) * (0.4 + 0.6 * shiver(u)));
  return t.dull(4200).level(-20);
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

/** One note of a cuckoo, sung with the bill closed: it comes up from below, arches, and some breath goes with it. */
function flute(t: Take, at: number, long: number, hz: number, gain: number) {
  t.sing(at, long, (u) => hz * (1 + 0.1 * hill(u) - 0.09 * Math.exp(-12 * u)), (u) => gain * hill(u ** 0.9) ** 1.2 * rand(0.94, 1), [0.17, 0.05]);
  t.hiss(at, long, () => hz * 1.2, 1.4, (u) => 0.09 * gain * hill(u));
}
/** 大杜鹃, the common cuckoo: two notes, about a third apart. */
function cuckoo(rate: number) {
  const hz = 680 * about(0.03);
  const t = new Take(rate, 0.7);
  flute(t, 0.005, 0.13, hz, 0.9);
  flute(t, 0.35, 0.21, hz * 0.83, 1);
  return t.level(-20);
}
/** 四声杜鹃, twice as high. Every farmer here hears its four notes as 算黄算割: the wheat is yellow, cut the wheat. */
function suanhuang(rate: number) {
  const hz = 1370 * about(0.02);
  const t = new Take(rate, 1.05);
  [1, 0.96, 1.08, 0.84].forEach((p, k) => flute(t, 0.005 + k * 0.26, [0.13, 0.13, 0.155, 0.21][k], hz * p, k === 2 ? 1 : 0.85));
  return t.dull(4000).level(-20);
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

type Throat = readonly (readonly [hz: number, t60: number, gain: number])[];
/** A rough voice: pulses, uneven, through a wide hard throat. `beat` is how many there are in a second. */
function rasp(t: Take, from: number, long: number, throat: Throat, beat: (u: number) => number, loose: number, breath: number, force: (u: number) => number, open = (u: number) => 1 - 0.1 * u) {
  for (let at = 0, i = 0; at < long; i++) {
    const u = at / long;
    for (const [hz, t60, g] of throat) t.tone(from + at, hz * open(u), t60, g * force(u) * (i % 2 ? 0.82 : 1) * rand(0.75, 1));
    at += 1 / (beat(u) * about(loose));
  }
  for (const [hz, , g] of throat.slice(0, 2)) t.hiss(from, long, (u) => hz * open(u), 3, (u) => breath * g * force(u));
}

/** A crow over the fields. */
function crow(rate: number) {
  const n = pick([2, 3, 3, 4]);
  const t = new Take(rate, 0.66 * n + 0.2);
  const voice = about(0.06);
  const throat: Throat = [[1430 * voice, 0.005, 1], [1700 * voice, 0.007, 0.95], [3400 * voice, 0.0042, 0.8]];
  for (let k = 0; k < n; k++)
    rasp(t, k * 0.64 * about(0.06), rand(0.3, 0.42), throat, (u) => 590 * voice * (1 + 0.15 * Math.sin(Math.PI * u ** 0.6) - 0.2 * u), 0.055, 0.55, (u) => Math.min(1, u * 16) * (1 - u) ** 0.9);
  return t.level(-20);
}

/** A magpie outside, five or six cries a second. What reaches the room comes through paper. */
function magpie(rate: number) {
  const n = Math.floor(rand(3, 10));
  const pace = 1 / rand(4.9, 5.9);
  const t = new Take(rate, pace * n + 0.15);
  const voice = about(0.05);
  const throat: Throat = [[2350 * voice, 0.0019, 1], [2930 * voice, 0.0043, 0.86], [3880 * voice, 0.0049, 0.9]];
  for (let k = 0; k < n; k++)
    rasp(t, k * pace * about(0.02), 0.115 * about(0.1), throat, (u) => 747 * voice * (1 + 0.15 * hill(u)), 0.044, 1.2, (u) => Math.min(1, u * 11) * (1 - u) ** 0.8, (u) => 0.92 + 0.29 * hill(u ** 0.8));
  return t.dull(1900).level(-20);
}

/** A farm dog that has heard something. */
function dog(rate: number) {
  const n = pick([1, 2, 2, 3, 4]);
  const t = new Take(rate, n * 0.68 + 0.1);
  const voice = about(0.06);
  const throat: Throat = [[930 * voice, 0.014, 1], [1430 * voice, 0.008, 0.5], [3100 * voice, 0.006, 0.25]];
  for (let k = 0, at = 0.005; k < n; k++) {
    const long = 0.19 * about(0.12);
    rasp(t, at, long, throat, (u) => 565 * voice * (1 + 0.75 * hill(u ** 0.6) - 0.2 * u), 0.06, 0.9, (u) => Math.min(1, u * 26) * (1 - u) ** 1.6, (u) => 0.91 + 0.5 * hill(u ** 0.7));
    at += long + (Math.random() < 0.25 ? 0.1 : 0.39 * about(0.15));
  }
  return t.level(-20);
}

/**
 * A skylark, too high up to be seen. It repeats a figure a few times and goes on to the next, without a pause for breath,
 * so the next stretch begins right where this one ends.
 */
function lark(rate: number) {
  const t = new Take(rate, rand(6, 9));
  for (let at = 0; at < t.seconds - 1.3; ) {
    const [low, high, long, rest] = [between(2100, 3300), between(3100, 5400), rand(0.035, 0.12), rand(0.02, 0.06)];
    const [shape, trill, g] = [pick(['up', 'down', 'arch', 'dip'] as const), Math.random() < 0.3 ? rand(28, 55) : 0, rand(0.45, 1)];
    for (let k = Math.floor(rand(1, 8)); k > 0 && at < t.seconds - 0.2; k--) {
      const bend = { up: (u: number) => u, down: (u: number) => 1 - u, arch: hill, dip: (u: number) => 1 - hill(u) }[shape];
      t.sing(at, long, (u) => (low + (high - low) * bend(u)) * (1 + (trill && 0.05 * Math.sin(2 * Math.PI * trill * long * u))), (u) => g * hill(u) ** 0.7 * rand(0.92, 1));
      at += (long + rest) * about(0.04);
    }
    at += rand(0, 0.05);
  }
  return t.dull(3000).level(-20);
}

/** A white wagtail that flies off along the water, with a sharp double note at every bound. */
function wagtail(rate: number) {
  const n = pick([1, 2, 2, 3]);
  const t = new Take(rate, n * 0.8 + 0.2);
  const voice = about(0.05);
  for (let k = 0, at = 0.005; k < n; k++) {
    const g = 1 - 0.22 * k;
    t.sing(at, 0.055, (u) => voice * (5600 - 2100 * u ** 0.7), (u) => 0.75 * g * hill(u ** 0.7), [0.08]);
    t.sing(at + 0.085, 0.075, (u) => voice * (3900 + 1900 * hill(u ** 1.2)), (u) => g * hill(u ** 0.8), [0.1]);
    at += rand(0.42, 0.8);
  }
  return t.dull(5000).level(-20);
}

/** Pond frogs in the reeds on the other bank. A call is three to five croaks, a dozen in a second, and each croak a burst of pulses. */
function* frogs(rate: number): Gradual {
  const t = new Take(rate, 11.9, true);
  for (let k = 0; k < 8; k++) {
    const [hz, beat, g] = [between(1450, 2230), rand(10, 13), rand(0.25, 1)];
    for (let at = rand(0, 2); at < t.seconds - 0.4; at += Math.random() < 0.15 ? rand(1.5, 4) : rand(0.6, 1)) {
      const croaks = pick([3, 4, 4, 5]);
      const pulses = Math.round((0.86 * 192) / beat);
      for (let i = 0; i < croaks * pulses; i++) {
        const [croak, u] = [Math.floor(i / pulses), ((i % pulses) + 0.6) / pulses];
        const from = at + croak / beat + ((i % pulses) / 192) * about(0.03);
        const push = g * (0.6 + 0.4 * hill((croak + 0.7) / croaks)) * hill(u) * rand(0.7, 1);
        t.tone(from, hz * about(0.02), 0.018, push);
        t.tone(from, hz * 0.44, 0.006, 0.6 * push);
      }
    }
    yield;
  }
  return t.dull(2300).level(-20);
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

export const wild = { noise, flutter, leaves, straw, cicadas, cricket, field, frogs, cuckoo, suanhuang, sparrow, lark, wagtail, crow, magpie, dog, pigeon, bell, sift };
