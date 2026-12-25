import type { PiecesId, SceneId } from '../scene/types';

/**
 * What the pieces and the grounds are made of, as far as the ear is concerned.
 *
 * Contact times follow Hertz: a 1 cm pebble set down at 0.3 m/s stays on stone for about
 * 0.1 ms, on trodden earth for 1 to 2 ms, in snow for close to 10 ms. That alone decides
 * most of the colour. How long a material rings is a fixed number of swings, whatever the
 * pitch, and that number is how we tell wood from stone from glass. Pebbles this small
 * really ring far above hearing, so their modes stand for the short hard clack one hears.
 */
export interface Material {
  /** swings until it has faded by 60 dB */
  swings: number;
  /** seconds that even its slowest swings can last */
  longest: number;
  modes: readonly (readonly [hz: number, gain: number])[];
}

export interface Body extends Material {
  /** seconds of contact with something hard */
  contact: number;
  /** a pebble is 1 */
  weight: number;
  /** speed kept in a bounce off something hard, 0 to 1 */
  bounce: number;
  /** how far it goes into soft ground: a thin rim cuts in, something flat is stopped at once; a pebble is 1 */
  sink?: number;
  /** long or flat things land on one end first: seconds until the other end, and its force */
  flop?: readonly [seconds: number, force: number];
  /** thin round things rattle down on their edge, quicker and quicker: for so many seconds, and how hard at first */
  rattle?: readonly [seconds: number, force: number];
  /** how much a dry skin crackles when it is touched */
  husk?: number;
}

/** What it sounds like when something is dragged across the ground. */
export interface Drag {
  /** grains knocked loose per second, and the band they click in */
  grains: number;
  low: number;
  high: number;
  /** the steady part: centre, sharpness and strength of its noise */
  hiss: number;
  q: number;
  air: number;
  /** how much the ground itself joins in, or the stick that draws on it */
  rumble: number;
  /** how many times a second it catches and lets go */
  catches: number;
  tool?: Material;
}

export interface Floor extends Material {
  /** seconds a pebble's contact lasts */
  contact: number;
  /** how much of a piece's own voice comes through, and how long it may ring */
  voice: number;
  damp: number;
  /** share of a piece's bounce that the ground gives back */
  bounce: number;
  /** particles set loose by a landing: how many, over how long, how strong */
  grit: { count: number; seconds: number; low: number; high: number; gain: number };
  /** a piece pushed along it */
  drag: Drag;
  /** a line drawn on it: with a stick in earth and snow, a chisel on slate, chalk on brick */
  scratch: Drag;
  /** loudness of a landing, in dB; the other board sounds follow it */
  loud: number;
}

/** A slab has a mode every so many hertz, never quite evenly. `tilt` is its strength per octave above `from`. */
function slab(from: number, to: number, step: number, tilt: number) {
  const modes: [number, number][] = [];
  for (let k = 0; from + k * step < to; k++) {
    const hz = from + step * (k + 0.7 * ((k * 0.618) % 1));
    modes.push([hz, tilt ** Math.log2(hz / from)]);
  }
  return modes;
}

/** a river pebble */
const PEBBLE: Body = { contact: 0.0001, weight: 1, bounce: 0.35, swings: 40, longest: 0.03, modes: [[1850, 0.5], [2950, 1], [3700, 0.6], [4600, 0.7], [6900, 0.35]] };
/** a shard of grey roof tile */
const SHARD: Body = { contact: 0.00013, weight: 0.8, bounce: 0.25, flop: [0.023, 0.7], swings: 150, longest: 0.12, modes: [[1120, 0.25], [2480, 0.8], [3890, 1], [4730, 0.4], [5650, 0.6], [8200, 0.3]] };

export const PIECES: Record<PiecesId, readonly [Body, Body]> = {
  stone: [
    PEBBLE,
    // a dry twig
    { contact: 0.00022, weight: 0.25, bounce: 0.32, flop: [0.019, 0.8], swings: 55, longest: 0.09, modes: [[880, 0.4], [1480, 1], [2260, 0.35], [3150, 0.6], [5200, 0.3]] },
  ],
  pit: [
    // an apricot stone: a hollow woody shell
    { contact: 0.00016, weight: 0.35, bounce: 0.42, swings: 52, longest: 0.06, modes: [[1300, 0.35], [2250, 1], [2840, 0.4], [3700, 0.6], [5900, 0.3]] },
    SHARD,
  ],
  date: [
    // a dried date: leathery, no click at all
    { contact: 0.0013, weight: 0.45, bounce: 0.12, swings: 13, longest: 0.05, modes: [[420, 1], [760, 0.8], [1250, 0.5]] },
    // a ginkgo nut: a small hard shell
    { contact: 0.00012, weight: 0.3, bounce: 0.5, swings: 42, longest: 0.04, modes: [[2350, 0.4], [2950, 1], [4800, 0.7], [7300, 0.3]] },
  ],
  yunzi: [
    // black and white go stones, glassy and flat underneath
    { contact: 0.000085, weight: 0.7, bounce: 0.25, flop: [0.007, 0.6], swings: 125, longest: 0.08, modes: [[2720, 0.5], [3460, 0.35], [4350, 1], [5480, 0.5], [6650, 0.6], [8150, 0.35], [9300, 0.35]] },
    { contact: 0.00008, weight: 0.65, bounce: 0.25, flop: [0.006, 0.6], swings: 125, longest: 0.08, modes: [[2960, 0.5], [3790, 0.35], [4720, 1], [5930, 0.5], [7250, 0.6], [8800, 0.35], [10100, 0.35]] },
  ],
  reed: [
    // a dry sheep dropping: pressed chaff, as light as cork, and nothing in it rings
    { contact: 0.0005, weight: 0.12, bounce: 0.24, swings: 7, longest: 0.02, modes: [[640, 1], [1080, 0.8], [1750, 0.4]] },
    // a piece of reed, a tube with paper walls: the air in it answers, more than the stem does
    { contact: 0.00025, weight: 0.1, bounce: 0.34, flop: [0.015, 0.75], husk: 0.3, swings: 17, longest: 0.03, modes: [[1180, 0.4], [1790, 1], [2620, 0.45], [3700, 0.5], [5600, 0.3]] },
  ],
  corn: [
    // a kernel, hard as horn, small and flat
    { contact: 0.0001, weight: 0.13, bounce: 0.38, flop: [0.009, 0.65], swings: 26, longest: 0.02, modes: [[2950, 0.45], [4250, 1], [5900, 0.7], [8300, 0.4]] },
    // a bean: as hard, but round, so it hops
    { contact: 0.00015, weight: 0.15, bounce: 0.62, swings: 31, longest: 0.03, modes: [[1450, 0.5], [2150, 1], [3150, 0.6], [4600, 0.3]] },
  ],
  cap: [
    // a bottle cap on its teeth, with a hollow under it
    { contact: 0.00016, weight: 0.4, bounce: 0.3, sink: 2.2, rattle: [0.09, 0.35], swings: 38, longest: 0.05, modes: [[1450, 0.7], [2350, 1], [3450, 0.5], [5200, 0.5], [7600, 0.25]] },
    // and on its back, where it rocks and the rim is free
    { contact: 0.00012, weight: 0.4, bounce: 0.3, sink: 0.5, rattle: [0.2, 0.5], swings: 125, longest: 0.08, modes: [[2100, 0.4], [3250, 0.9], [3330, 0.5], [5350, 0.7], [7900, 0.35]] },
  ],
  coin: [
    // Cast bronze, 24 mm wide and 1.3 thick, with a hole. No casting is quite round, so every note is two.
    { contact: 0.00009, weight: 1.1, bounce: 0.32, sink: 1.7, rattle: [0.16, 0.4], swings: 720, longest: 0.16, modes: [[2380, 0.25], [5850, 1], [5990, 0.7], [9250, 0.4], [9410, 0.25], [13600, 0.15]] },
    // a shard of porcelain, fired to glass
    { contact: 0.00009, weight: 0.7, bounce: 0.28, sink: 0.7, flop: [0.018, 0.7], swings: 300, longest: 0.11, modes: [[1950, 0.2], [3150, 0.7], [4600, 1], [6100, 0.5], [7700, 0.6], [10700, 0.3]] },
  ],
  jade: [
    // Nephrite is tough and rings like nothing else. These two are heard as if they were the size of a palm.
    { contact: 0.00013, weight: 1.2, bounce: 0.2, sink: 0.6, swings: 560, longest: 0.2, modes: [[2260, 1], [2272, 0.45], [4870, 0.35], [7600, 0.18]] },
    { contact: 0.0002, weight: 2.6, bounce: 0.12, sink: 1.4, swings: 190, longest: 0.16, modes: [[930, 0.8], [1370, 1], [1980, 0.5], [3050, 0.35], [4700, 0.15]] },
  ],
  shard: [PEBBLE, SHARD],
};

/** What a line is drawn with: a dry branch, a chisel, a piece of chalk. */
const BRANCH: Material = { swings: 14, longest: 0.03, modes: [[390, 0.7], [720, 1], [1280, 0.8], [2100, 0.5]] };
const CHISEL: Material = { swings: 90, longest: 0.04, modes: [[2350, 0.5], [3650, 1], [5200, 0.8], [6900, 0.4]] };
const CHALK: Material = { swings: 12, longest: 0.02, modes: [[1450, 0.6], [2600, 1], [4100, 0.6]] };

const EARTH: Floor = {
  swings: 24,
  longest: 0.11,
  modes: [[152, 0.2], [230, 0.45], [335, 0.8], [480, 1], [690, 1], [960, 0.95], [1380, 0.8], [1950, 0.6]],
  contact: 0.0013,
  voice: 0.24,
  damp: 0.45,
  bounce: 0.12,
  grit: { count: 110, seconds: 0.1, low: 1000, high: 5500, gain: 0.09 },
  drag: { grains: 1100, low: 700, high: 4600, hiss: 1800, q: 0.7, air: 0.12, rumble: 0.25, catches: 30 },
  scratch: { grains: 2600, low: 900, high: 3200, hiss: 1450, q: 1.4, air: 0.4, rumble: 0.45, catches: 90, tool: BRANCH },
  loud: -28,
};

const SLATE: Floor = {
  swings: 110,
  longest: 0.09,
  modes: [[535, 0.2], ...slab(925, 9000, 420, 0.92)],
  contact: 0.00005,
  voice: 0.8,
  damp: 1,
  bounce: 1,
  grit: { count: 14, seconds: 0.04, low: 3500, high: 9000, gain: 0.03 },
  drag: { grains: 700, low: 1800, high: 7000, hiss: 3800, q: 0.8, air: 0.08, rumble: 0.6, catches: 45 },
  scratch: { grains: 1300, low: 3300, high: 9000, hiss: 4600, q: 1.4, air: 0.5, rumble: 0.8, catches: 90, tool: CHISEL },
  loud: -26,
};

const BRICK: Floor = {
  swings: 45,
  longest: 0.05,
  modes: [[238, 0.35], [410, 0.5], ...slab(780, 5600, 560, 0.95)],
  contact: 0.00016,
  voice: 0.45,
  damp: 0.6,
  bounce: 0.7,
  grit: { count: 50, seconds: 0.08, low: 2000, high: 7000, gain: 0.07 },
  drag: { grains: 900, low: 1200, high: 6200, hiss: 2900, q: 0.7, air: 0.12, rumble: 0.5, catches: 40 },
  scratch: { grains: 3300, low: 2600, high: 8500, hiss: 3900, q: 1.3, air: 0.35, rumble: 1.1, catches: 60, tool: CHALK },
  loud: -27,
};

export const FLOORS: Record<SceneId, Floor> = {
  loess: EARTH,
  lamp: { ...EARTH, loud: -29 },
  snow: {
    swings: 8,
    longest: 0.05,
    modes: [[140, 0.3], [230, 0.6], [340, 0.8], [520, 0.9]],
    contact: 0.008,
    voice: 0,
    damp: 0.15,
    bounce: 0,
    grit: { count: 420, seconds: 0.17, low: 460, high: 3300, gain: 0.3 },
    drag: { grains: 1500, low: 500, high: 3000, hiss: 1100, q: 0.6, air: 0.2, rumble: 0, catches: 35 },
    scratch: { grains: 1700, low: 600, high: 3000, hiss: 1300, q: 0.7, air: 0.5, rumble: 0.12, catches: 45, tool: BRANCH },
    loud: -34,
  },
  slate: SLATE,
  brick: BRICK,
  // Earth that was wetted, rolled and dried until it is nearly brick, with chaff over it.
  wheat: {
    ...EARTH,
    swings: 30,
    longest: 0.08,
    modes: [[205, 0.3], [310, 0.6], [450, 0.9], [650, 1], [930, 1], [1330, 0.9], [1880, 0.7], [2700, 0.4]],
    contact: 0.0007,
    voice: 0.34,
    damp: 0.5,
    bounce: 0.3,
    grit: { count: 130, seconds: 0.12, low: 1500, high: 7000, gain: 0.08 },
    drag: { grains: 1300, low: 1100, high: 6000, hiss: 2500, q: 0.7, air: 0.14, rumble: 0.3, catches: 35 },
    scratch: { grains: 2800, low: 1200, high: 4400, hiss: 2000, q: 1.2, air: 0.38, rumble: 0.5, catches: 80, tool: BRANCH },
  },
  // The board of a low table: old wood under lacquer.
  kang: {
    swings: 26,
    longest: 0.1,
    modes: [[158, 0.4], [236, 0.75], [352, 0.95], [515, 1], [748, 0.9], [1080, 0.7], [1560, 0.5], [2240, 0.35]],
    contact: 0.00026,
    voice: 0.65,
    damp: 0.8,
    bounce: 0.55,
    grit: { count: 8, seconds: 0.05, low: 2200, high: 6000, gain: 0.02 },
    drag: { grains: 420, low: 900, high: 4200, hiss: 1700, q: 0.8, air: 0.16, rumble: 0.7, catches: 28 },
    scratch: { grains: 2300, low: 1700, high: 5200, hiss: 2500, q: 1.1, air: 0.34, rumble: 1.2, catches: 55, tool: CHALK },
    loud: -28,
  },
  // Fine sand that the river has just left. A finger goes through it.
  shore: {
    swings: 9,
    longest: 0.06,
    modes: [[122, 0.4], [188, 0.8], [285, 1], [430, 0.9], [640, 0.55], [920, 0.3]],
    contact: 0.0036,
    voice: 0.03,
    damp: 0.2,
    bounce: 0,
    grit: { count: 260, seconds: 0.11, low: 800, high: 4200, gain: 0.16 },
    drag: { grains: 2100, low: 900, high: 4200, hiss: 1700, q: 0.6, air: 0.3, rumble: 0, catches: 22 },
    scratch: { grains: 3600, low: 1000, high: 4400, hiss: 1900, q: 0.6, air: 0.62, rumble: 0, catches: 18 },
    loud: -31,
  },
  // Slabs of stone below the eaves, thick, and bedded in the ground.
  rain: {
    ...SLATE,
    swings: 80,
    longest: 0.07,
    modes: [[310, 0.25], [495, 0.45], ...slab(790, 7000, 390, 0.9)],
    contact: 0.00008,
    voice: 0.7,
    damp: 0.85,
    bounce: 0.85,
    grit: { count: 26, seconds: 0.05, low: 2200, high: 7500, gain: 0.03 },
    drag: { grains: 800, low: 1500, high: 6400, hiss: 3100, q: 0.7, air: 0.12, rumble: 0.5, catches: 40 },
    scratch: { ...BRICK.scratch, rumble: 1 },
    loud: -27,
  },
  // Grey brick, with scraps of red paper and trodden snow between.
  lantern: {
    ...BRICK,
    contact: 0.0003,
    voice: 0.38,
    damp: 0.5,
    bounce: 0.5,
    grit: { count: 90, seconds: 0.12, low: 900, high: 5200, gain: 0.12 },
    drag: { grains: 1200, low: 900, high: 5200, hiss: 2100, q: 0.7, air: 0.16, rumble: 0.35, catches: 35 },
  },
};
