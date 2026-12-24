import { about, pick, rand, Take } from './dsp';
import type { Part, Recipe } from './board';
import { PIECES, type Material } from './materials';

// The three sounds that drive Qinqiang, the opera of Guanzhong: the bangzi that beats
// time, the skin-covered sanxian, and a low drum underneath.

/** Two sticks of jujube wood, 25 cm round and 20 cm square, struck together: free bars near 2 and 3.4 kHz. */
const BANGZI: Material = { swings: 170, longest: 0.16, modes: [[985, 0.25], [2060, 1], [2290, 0.3], [3410, 0.75], [4870, 0.35], [7250, 0.2]] };
const DRUM: Material = { swings: 26, longest: 0.5, modes: [[96, 1], [153, 0.7], [205, 0.55], [222, 0.4], [281, 0.4], [350, 0.3], [470, 0.2]] };
/** The snakeskin over the shallow box, where a sanxian gets its dry, nasal edge. */
const SKIN: Material = { swings: 27, longest: 0.12, modes: [[300, 0.8], [425, 0.75], [555, 0.7], [760, 0.6], [1080, 0.6], [1450, 0.5], [2080, 0.45], [2900, 0.3]] };

/** 1 = G, as Qinqiang is usually pitched, so the open strings of a sanxian give 5 2 5. */
const DO = 196;
const cents = (c: number) => 2 ** (c / 1200);
/**
 * Degrees of the scale in cents. 欢音 leans on 6 and 3. 苦音 replaces them with a 7 that
 * is lower than ours and a 4 that is higher, each about halfway between two frets.
 */
const DEGREE = { 1: 0, 2: 204, 3: 386, 4: 550, 5: 702, 6: 884, 7: 1050 } as const;
type Degree = keyof typeof DEGREE;
const pitch = (degree: Degree, octave = 0) => DO * cents(DEGREE[degree] + 1200 * octave);

interface Pluck {
  /** seconds the string rings, by 60 dB */
  ring?: number;
  /** 0 a hard plectrum near the bridge … 1 the flesh of the thumb */
  soft?: number;
  seconds?: number;
  /** pitch as a factor, `t` seconds after the pluck */
  bend?: (t: number) => number;
}

/** A plucked string: a push that runs back and forth, losing a little at every turn. */
function pluck(rate: number, hz: number, o: Pluck = {}): Take {
  const { ring = 0.95, soft = 0, seconds = 1, bend = () => 1 } = o;
  const push = new Take(rate, 0.16);
  push.knock(0, (0.0002 + 0.0003 * soft) * about(0.1), 1);
  push.hiss(0, 0.012, () => 1500, 0.7, (u) => 0.45 * (1 - u) * (1 - 0.6 * soft));
  push.ring(0, SKIN, 1.6 - soft, 0.0002);
  const at = Math.round((rate / hz) * (0.13 + 0.07 * soft) * about(0.12));

  const t = new Take(rate, seconds);
  const dull = 0.16 + 0.24 * soft;
  const lag = dull / (1 - dull);
  // A string swings in two planes: one works the skin and tires quickly, the other lingers.
  for (const [off, share, gain] of [[1, 0.55, 1], [1.0006, 1, 0.42]] as const) {
    const line = new Float32Array(t.data.length);
    const keep = 10 ** (-3 / (hz * ring * share));
    // A faint echo from partway along makes neighbouring overtones die unevenly, as real ones do.
    const knot = Math.round((rate / hz) * rand(0.48, 0.66));
    let period = 0;
    let mellow = 0;
    for (let i = 0; i < line.length; i++) {
      if (i % 32 === 0) {
        const now = i / rate;
        // Pulled aside, the string is tighter than at rest, so it starts sharp.
        period = rate / (hz * off * bend(now) * cents(24 * Math.exp(-now / 0.05))) - lag;
      }
      const from = i - period;
      const k = Math.floor(from);
      let x = 0;
      if (k > 0) {
        const f = from - k;
        const a = line[k - 1];
        const b = line[k];
        const c = line[k + 1];
        const d = line[k + 2];
        x = b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
      }
      if (i > knot) x += 0.012 * (line[i - knot] - x);
      mellow += (1 - dull) * (x - mellow);
      line[i] = (i < push.data.length ? push.data[i] : 0) - (i >= at && i - at < push.data.length ? push.data[i - at] : 0) + keep * mellow;
      t.data[i] += gain * line[i];
    }
  }
  // So small a body cannot carry the lowest notes.
  let low = 0;
  const a = 1 - Math.exp((-2 * Math.PI * 140) / rate);
  for (let i = 0; i < t.data.length; i++) t.data[i] -= low += a * (t.data[i] - low);
  return t.add(push, 0, 0.18);
}

/** A finger sliding along the neck into the note, from so many cents away. */
const glide = (from: number, over: number) => (t: number) => cents(from * Math.exp(-t / over));

const strung = (at: number, loud: number, hz: number, o: Pluck = {}): Part => ({ at, pan: rand(-0.12, 0.12), make: (rate) => pluck(rate, hz, o).level(loud + rand(-0.8, 0.8)) });

const clap = (at: number, loud: number): Part => ({
  at: at + rand(0, 0.006),
  pan: 0.18,
  make: (rate) => {
    const t = new Take(rate, 0.2);
    t.ring(0, BANGZI, 1, 0.00016, { pitch: about(0.008) });
    t.knock(0, 0.0002, 0.7);
    return t.level(loud + rand(-1, 1));
  },
});

const beat = (at: number, loud: number): Part => ({
  at,
  pan: -0.1,
  make: (rate) => {
    const t = new Take(rate, 0.7);
    t.ring(0, DRUM, 1, 0.0022, { pitch: about(0.02) });
    t.knock(0, 0.0035, 1.2);
    return t.level(loud + rand(-0.8, 0.8));
  },
});

/** The thread runs round the stones, clicking past each one, until it is tight. */
function thread(stones: number, tight: number, loud: number): Recipe {
  return ({ pieces, side }) => [
    {
      at: 0,
      make: (rate) => {
        const t = new Take(rate, tight + 0.06);
        t.hiss(0, tight, (u) => 1100 + 2300 * u * u, 1.1, (u) => 0.12 * u ** 1.5);
        t.grit(0, tight, 60, 1500, 5000, 0.16, (u) => u);
        for (let k = 0; k < stones; k++) t.ring(tight * ((k + 0.6) / stones) ** 0.75, PIECES[pieces][side], 0.2 + (0.25 * k) / stones, 0.00025, { damp: 0.7, pitch: 1 + 0.05 * k });
        return t.level(loud);
      },
    },
  ];
}

/** A string that was slack a moment ago: it comes up to pitch, a hair past it, and holds. */
const tighten = (t: number) => cents(-90 * Math.exp(-t / 0.02) + 12 * Math.exp(-(((t - 0.075) / 0.035) ** 2)));

/** Open strings only, so that it agrees with whatever tune comes later. */
const OPEN: readonly (readonly number[])[] = [
  [pitch(5, -1), pitch(2), pitch(5)],
  [pitch(5, -1), pitch(1), pitch(5)],
  [pitch(1), pitch(5), pitch(1, 1)],
  [pitch(2), pitch(5), pitch(2, 1)],
];
/** When the thread is tight, counted from the start of the sound. The picture relies on it. */
const TIGHT = 0.12;

export const music = {
  // Strings alone. The drum and the clapper are kept for a whole line.
  form: (cue) => [
    ...thread(4, TIGHT, -34)(cue),
    ...pick(OPEN).map((hz, k) => strung(TIGHT + k * rand(0.016, 0.024), -26.5 - k, hz * about(0.002), { ring: 1.5, soft: 0.2, seconds: 1.4, bend: tighten })),
  ],

  line: (cue) => [
    ...thread(7, TIGHT, -31)(cue),
    beat(TIGHT, -26),
    ...[pitch(5, -1), pitch(2), pitch(5), pitch(1, 1), pitch(5, 1)].map((hz, k) => strung(TIGHT + k * rand(0.024, 0.03), -26 - k * 0.6, hz, { ring: 1.8, soft: 0.3, seconds: 1.7, bend: tighten })),
    clap(TIGHT + 0.14, -31),
  ],

  phase: () => [clap(0, -30), beat(0, -28), strung(0.004, -26, pitch(5, -1)), clap(0.3, -33), clap(0.45, -30), strung(0.45, -25, pitch(1)), strung(0.6, -24, pitch(5), { ring: 1.4, seconds: 1.3 })],

  /**
   * 欢音: up from the low 5 to the bright 3, held with quick strokes as a plucked string must be, and home.
   * The strong beats are doubled at the octave, as two strings would. The clapper has the last word.
   */
  win: () => {
    const e = 0.17;
    const quick = { ring: 0.8, seconds: 0.9 };
    const tune: [beat: number, degree: Degree, octave: number, loud: number][] = [
      [0, 5, -1, -27],
      [1, 6, -1, -28],
      [2, 1, 0, -26],
      [3, 2, 0, -28],
      [4, 3, 0, -24.5],
      [4.5, 3, 0, -28],
      [4.75, 3, 0, -27.5],
      [5, 3, 0, -27],
      [5.5, 2, 0, -28],
      [6, 1, 0, -27],
      [7, 2, 0, -27],
    ];
    return [
      ...tune.flatMap(([b, degree, octave, loud]) => {
        const at = b * e + rand(0, 0.012);
        // the high note is reached by sliding up the neck
        const note = strung(at, loud, pitch(degree, octave), b === 4 ? { ...quick, bend: glide(-190, 0.03) } : quick);
        return b % 2 ? [note] : [note, strung(at + 0.007, loud - 5, pitch(degree, octave + 1), { ...quick, ring: 0.64 })];
      }),
      ...[pitch(5, -1), pitch(2), pitch(5), pitch(5, 1)].map((hz, k) => strung(8 * e + k * 0.016, -28 + k * 0.4, hz, { ring: 1.4, seconds: 1.4 })),
      beat(8 * e, -30),
      ...[0, 4, 8, 9, 9.5, 10].map((b) => clap(b * e, b === 8 || b === 10 ? -31 : -34)),
    ];
  },

  /** 苦音 */
  lose: () => {
    const low = { ring: 1.3, soft: 0.5, seconds: 1.2 };
    const weep = (t: number) => cents(-28 * Math.min(1, t / 0.18) * (0.5 - 0.5 * Math.cos(2 * Math.PI * 5.2 * t)));
    return [
      strung(0, -24, pitch(5), low),
      strung(0.34, -23.5, pitch(4), { ...low, bend: glide(150, 0.05) }),
      strung(0.62, -25, pitch(2), low),
      strung(0.86, -25, pitch(1), low),
      strung(1.14, -23.5, pitch(7, -1), { ...low, ring: 1.6, bend: weep }),
      beat(1.74, -29),
      strung(1.74, -24, pitch(5, -1), { ring: 2.2, soft: 0.7, seconds: 1.9 }),
    ];
  },

  /** Only 1, 2 and 5, the notes both scales share: the same call, and the same answer. */
  draw: () => [
    strung(0, -26, pitch(1)),
    strung(0.2, -25, pitch(5)),
    clap(0.42, -31),
    strung(0.62, -26, pitch(1)),
    strung(0.82, -25, pitch(5)),
    clap(1.04, -31),
    ...[pitch(5, -1), pitch(2), pitch(5)].map((hz, k) => strung(1.24 + k * 0.03, -26, hz, { ring: 1.6, soft: 0.3, seconds: 1.5 })),
  ],

  /** 5 6 1, quickly, and no more than that. */
  correct: () => [strung(0, -30, pitch(5)), strung(0.09, -30, pitch(6)), strung(0.18, -27.5, pitch(1, 1), { ring: 1.1, seconds: 1.1, bend: glide(-120, 0.025) })],

  /** The strings stopped with the palm, twice, going down. */
  wrong: () => ([4, 2] as const).map((degree, k) => strung(k * 0.13, -27, pitch(degree), { ring: 0.16, soft: 0.7, seconds: 0.3 })),

  tick: () => [
    {
      at: 0,
      make: (rate) => {
        const t = new Take(rate, 0.12);
        t.ring(0, BANGZI, 1, 0.0003, { damp: 0.4, pitch: 0.82 * about(0.02) });
        return t.level(-31 + rand(-0.6, 0.6));
      },
    },
  ],
} satisfies Record<string, Recipe>;
