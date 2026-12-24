import type { Recipe } from './board';
import { about, rand, Take, type Samples } from './dsp';
import type { Material } from './materials';

// The interface is made of rubbings on paper, a seal and the table they lie on.

const TABLE: Material = { swings: 17, longest: 0.09, modes: [[176, 0.7], [265, 1], [390, 0.9], [560, 0.7], [830, 0.5], [1240, 0.35]] };
/** A small smooth stone on a sheet of paper. */
const TAP: Material = { swings: 26, longest: 0.04, modes: [[590, 0.8], [930, 1], [1480, 0.8], [2350, 0.6], [3600, 0.35]] };

/** The seal itself, a block of soapstone the size of a thumb, held in the hand. */
const SEAL: Material = { swings: 20, longest: 0.05, modes: [[640, 0.9], [1010, 1], [1560, 0.9], [2280, 0.6], [3350, 0.35]] };

/** An ink pad, a fistful of cotton wrapped in silk. It hardly rings at all. */
const PAD: Material = { swings: 4, longest: 0.03, modes: [[240, 0.7], [390, 1], [610, 1], [930, 0.8], [1420, 0.5]] };

/** `loose` is how many seconds late it may come, for no hand keeps time like a clock. */
const once = (make: (rate: number) => Samples, loose = 0): Recipe => () => [{ at: rand(0, loose), make }];

/**
 * A sheet being turned. Paper does not bend smoothly: it gives way fold by fold, and every
 * fold is a cluster of tiny snaps, the first of them the hardest. `bright` is their pitch.
 */
function paper(t: Take, at: number, folds: readonly (readonly [after: number, force: number])[], bright: number) {
  for (const [after, force] of folds) {
    const from = at + after * about(0.12);
    const long = rand(0.035, 0.06);
    t.grit(from, long, 46, bright * 0.5, bright * 3.4, force, (u) => (1 - u) ** 2);
    t.hiss(from, long, (u) => bright * (1.5 - 0.6 * u), 0.9, (u) => 0.13 * force * Math.min(1, u * 9) * (1 - u) ** 2);
  }
}

export const ui = {
  press: once((rate) => {
    const t = new Take(rate, 0.09);
    t.ring(0, TAP, 1, 0.0006, { pitch: about(0.03) });
    t.ring(0, TABLE, 0.6, 0.0016, { pitch: 1.15 });
    t.knock(0, 0.0011, 0.5);
    t.hiss(0, 0.02, () => 2600, 0.8, (u) => 0.08 * Math.min(1, u * 8) * (1 - u));
    return t.level(-37 + rand(-0.8, 0.8));
  }),

  release: once((rate) => {
    const t = new Take(rate, 0.07);
    t.ring(0, TAP, 1, 0.0004, { damp: 0.75, pitch: 1.32 * about(0.03) });
    t.knock(0, 0.0007, 0.3);
    return t.level(-41 + rand(-0.8, 0.8));
  }),

  hover: once((rate) => {
    const t = new Take(rate, 0.05);
    t.hiss(0, 0.034 * about(0.2), (u) => 1700 + 1100 * u, 1.3, (u) => Math.sin(Math.PI * u) ** 2);
    t.grit(0.002, 0.026, 10, 1700, 4200, 0.6, (u) => 1 - u);
    return t.level(-48 + rand(-1, 1));
  }),

  open: once((rate) => {
    const t = new Take(rate, 0.3);
    // the sheet is lifted, swings over with a little air under it, and lies flat
    t.hiss(0, 0.17, (u) => 500 + 700 * u, 0.7, (u) => 0.07 * Math.sin(Math.PI * u) ** 2);
    paper(t, 0.002, [[0, 0.55], [0.045, 1], [0.1, 0.7]], 1900 * about(0.08));
    t.ring(0.15, TABLE, 0.32, 0.0018, { pitch: about(0.05) });
    paper(t, 0.15, [[0, 0.35]], 1300);
    return t.level(-37 + rand(-0.8, 0.8));
  }),

  close: once((rate) => {
    const t = new Take(rate, 0.26);
    paper(t, 0.002, [[0, 0.8], [0.05, 0.6]], 1700 * about(0.08));
    t.hiss(0.02, 0.1, (u) => 900 - 400 * u, 0.7, (u) => 0.08 * Math.sin(Math.PI * u) ** 2);
    t.ring(0.105, TABLE, 0.42, 0.0022, { pitch: 0.88 * about(0.05) });
    t.knock(0.105, 0.0028, 0.12);
    paper(t, 0.105, [[0, 0.3]], 1100);
    return t.level(-39 + rand(-0.8, 0.8));
  }),

  pat: once((rate) => {
    const t = new Take(rate, 0.1);
    // cotton gives way over many small contacts, weaker and weaker
    for (let k = 0; k < 18; k++) t.ring(0.03 * (k / 18) ** 1.4 * about(0.2), PAD, (1 - k / 18) * rand(0.4, 1), 0.0011, { pitch: about(0.4) });
    // the air in it brushes over the sheet, and damp silk comes off the paper again
    t.hiss(0, 0.06, (u) => 1100 - 450 * u, 0.8, (u) => 0.17 * Math.min(1, u * 6) * (1 - u) ** 2);
    t.grit(rand(0.045, 0.06), 0.03, 18, 1500, 3800, 0.24, (u) => 1 - u);
    return t.level(-40 + rand(-1.8, 1.8));
  }, 0.012),

  stamp: once((rate) => {
    const t = new Take(rate, 0.42);
    // the seal comes down square, or nearly so
    for (const [at, g] of [[0, 1], [rand(0.005, 0.009), 0.45]]) {
      t.ring(at, SEAL, g, 0.00045, { pitch: about(0.02) });
      t.ring(at, TABLE, 0.8 * g, 0.0012, { pitch: 0.9 * about(0.03) });
      t.knock(at, 0.0018, 0.4 * g);
    }
    // it is leaned on, and the paper settles under it
    t.grit(0.012, 0.09, 120, 700, 3200, 0.2, (u) => (1 - u) ** 1.4);
    // the paste holds on for a moment, then lets go
    const peel = rand(0.15, 0.18);
    t.hiss(peel, 0.05, (u) => 1500 + 1800 * u, 1.2, (u) => 0.06 * u * (1 - u) * 4);
    paper(t, peel, [[0.02, 0.28]], 1500);
    return t.level(-29.5 + rand(-0.6, 0.6));
  }),
} satisfies Record<string, Recipe>;
