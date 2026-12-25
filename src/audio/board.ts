import type { PiecesId, SceneId } from '../scene/types';
import type { Side } from '../engine/engine';
import { about, rand, smooth, Take, wander, type Samples } from './dsp';
import { FLOORS, PIECES, type Body, type Drag, type Floor, type Material } from './materials';

export interface Cue {
  scene: SceneId;
  pieces: PiecesId;
  side: Side;
  /** seconds a slide, a scratch or a wipe lasts */
  duration: number;
}
/** Something to be heard `at` seconds after the cue. */
export interface Part {
  at: number;
  pan?: number;
  make(rate: number): Samples;
}
export type Recipe = (cue: Cue) => Part[];

const once = (make: (rate: number, cue: Cue, floor: Floor, body: Body) => Samples): Recipe => (cue) => [
  { at: rand(0, 0.004), make: (rate) => make(rate, cue, FLOORS[cue.scene], PIECES[cue.pieces][cue.side]) },
];

/** A piece meets the ground once. */
function touch(t: Take, at: number, body: Body, floor: Floor, force: number, size: number) {
  const contact = Math.hypot(body.contact, floor.contact * body.weight ** 0.4 * (body.sink ?? 1)) * about(0.25);
  const push = force * body.weight ** 0.5;
  t.ring(at, floor, push, contact, { pitch: body.weight ** -0.12 * about(0.03) });
  // The softer the landing, the less it startles the air.
  t.knock(at, contact, 0.8 * push * Math.min(1, 0.0015 / contact));
  if (body.husk) t.grit(at, 0.03, 26, 2400, 7000, body.husk * force, (u) => (1 - u) ** 2);
  if (!floor.voice) return;
  // Even on soft ground a hard piece finds a few hard grains to click against.
  const hard = body.contact + floor.contact * 0.06;
  t.ring(at, body, force * floor.voice, hard, { damp: floor.damp, pitch: size });
  // No surface is smooth: the first millisecond is several contacts, not one.
  for (let k = 0; k < 4; k++) t.knock(at + rand(0, 0.0013), hard * about(0.6), rand(-0.45, 0.45) * force * floor.voice);
}

/** A piece arrives: first contact, the other end if it is long, then smaller and smaller bounces. */
function land(t: Take, at: number, body: Body, floor: Floor, force = 1) {
  const size = about(0.05);
  touch(t, at, body, floor, force, size);
  if (body.flop) {
    at += body.flop[0] * about(0.4);
    force *= body.flop[1] * about(0.25);
    touch(t, at, body, floor, force, size * about(0.08));
  }
  // At half a metre per second a bounce lasts a tenth of a second for each unit of speed kept.
  const kept = body.bounce * floor.bounce;
  const down = at;
  let left = force;
  for (let gap = 0.1 * kept * about(0.3); gap > 0.003; gap *= kept * about(0.2)) {
    at += gap;
    left *= kept;
    touch(t, at, body, floor, left, size * about(0.04));
  }
  // The lower the edge, the less it takes to turn it over: the rattle speeds up as it dies.
  if (body.rattle && kept > 0) {
    const long = body.rattle[0] * Math.sqrt(floor.bounce) * about(0.2);
    for (let left = 1, from = down + 0.02; left > 0.05; ) {
      touch(t, from + (1 - left) * long, body, floor, force * body.rattle[1] * Math.sqrt(floor.bounce) * left * rand(0.6, 1), size * about(0.04));
      left -= (0.034 * Math.sqrt(left) * about(0.15)) / long;
    }
  }
  // On hard ground it rocks before it lies still. On screen that takes a quarter of a second.
  for (const [after, share] of [[0.087, 0.09], [0.173, 0.03]]) if (kept > 0.1) touch(t, down + after * about(0.06), body, floor, force * share * floor.bounce, size * about(0.1));
}

/** What a landing throws up. It takes a moment to come down, and in snow the landing itself takes a moment. */
function crumbs(t: Take, at: number, floor: Floor, gain = 1) {
  const g = floor.grit;
  t.grit(at, g.seconds * about(0.3), Math.round(g.count * about(0.3)), g.low, g.high, g.gain * gain, (u) => Math.min(1, u * 14) * (1 - u) ** 2.5);
}

/** Dragging: it catches and lets go, grains tear loose, and the ground or the stick hums along. */
function drag(t: Take, at: number, seconds: number, d: Drag, floor: Floor, speed: (u: number) => number) {
  const grip = wander(Math.ceil(seconds * d.catches));
  const pace = (u: number) => speed(u) * (0.6 + 0.5 * grip(u));
  t.grit(at, seconds, d.grains * seconds, d.low, d.high, 0.4, pace);
  t.hiss(at, seconds, (u) => d.hiss * (0.55 + 0.55 * pace(u)), d.q, (u) => d.air * pace(u) ** 1.5);
  for (let k = 0, n = 90 * seconds; k < n; k++) {
    const u = Math.random();
    t.ring(at + u * seconds, d.tool ?? floor, d.rumble * 0.12 * pace(u) * Math.random() ** 2, 0.0004, { damp: d.tool ? 1 : 0.5, pitch: about(0.06) });
  }
}

/** Something brittle gives way: a few tiny breaks, quicker and quicker. */
function snap(t: Take, at: number, what: Material, gain: number) {
  let gap = 0.007;
  for (let k = 0; k < 5; k++) {
    const g = gain * (k === 2 ? 1 : rand(0.25, 0.6));
    t.ring(at, what, g, 0.00018, { damp: 0.55, pitch: about(0.15) });
    t.knock(at, 0.00022, g * 0.6);
    at += gap * about(0.4);
    gap *= 0.6;
  }
}

/** A pile answers a falling piece with the voice of its own kind, from another neighbour each time. */
const pile = (body: Body, floor: Floor): Floor => ({
  ...floor,
  swings: body.swings,
  longest: body.longest,
  modes: body.modes.map(([hz, g]) => [hz * 0.86 * about(0.18), g * rand(0.3, 1)] as const),
  contact: body.contact,
  voice: 0.7,
  damp: 0.85,
  bounce: 0.5,
});

const KNUCKLE: Body = { contact: 0.0007, weight: 1.6, bounce: 0, swings: 1, longest: 1, modes: [] };
/** The soft body of the hand and the earth together, heard when something is pulled off. */
const PULL: Material = { swings: 16, longest: 0.05, modes: [[430, 1], [690, 0.7], [1080, 0.5]] };

export const board = {
  place: once((rate, _, floor, body) => {
    const t = new Take(rate, 0.42);
    land(t, 0.001, body, floor);
    crumbs(t, 0.003, floor, body.weight ** 0.4);
    return t.level(floor.loud + 4 * Math.log10(body.weight) + rand(-1.4, 1.4));
  }),

  lift: once((rate, _, floor, body) => {
    const t = new Take(rate, 0.24);
    // fingertips close on it, it rocks loose, and what it lay on trickles back
    t.hiss(0, 0.05, (u) => 900 + 900 * u, 0.9, (u) => 0.025 * Math.sin(Math.PI * u));
    t.ring(0.012, body, 0.35, 0.0004, { damp: 0.6, pitch: 1.06 * about(0.06) });
    touch(t, 0.012 + rand(0.018, 0.03), body, floor, 0.16, 1.05);
    crumbs(t, 0.05, floor, 0.6);
    return t.level(floor.loud - 9 + rand(-1.2, 1.2));
  }),

  slide: once((rate, { duration }, floor) => {
    const t = new Take(rate, duration + 0.05);
    // the finger speeds up to the middle of the way and slows down again
    drag(t, 0, duration, floor.drag, floor, (u) => (1 - Math.abs(2 * u - 1)) ** 1.4);
    return t.level(floor.loud - 5 + rand(-1, 1));
  }),

  pinch: once((rate, _, floor, body) => {
    const t = new Take(rate, 0.36);
    snap(t, 0.001, body, 0.8);
    t.ring(0.014, PULL, 0.5, 0.0007, { pitch: about(0.07) });
    // what clung to it falls back
    crumbs(t, 0.05, floor, 1.2);
    return t.level(floor.loud / 2 - 13.5 + rand(-1.2, 1.2));
  }),

  toss: once((rate, _, floor, body) => {
    const t = new Take(rate, 0.42);
    land(t, 0.001, body, pile(body, floor), 1);
    touch(t, 0.002, body, floor, 0.4, 1);
    // the pile shifts to make room
    for (let at = rand(0.03, 0.07), force = rand(0.25, 0.5); force > 0.1; at += rand(0.02, 0.08), force *= rand(0.3, 0.7)) touch(t, at, body, pile(body, floor), force, about(0.22));
    return t.level(-29 + 3 * Math.log10(body.weight) + rand(-1.4, 1.4));
  }),

  bury: once((rate, _, floor) => {
    const t = new Take(rate, 0.42);
    const press = 0.21;
    // the earth packs tighter until it will not give any more
    t.grit(0, press, 300, floor.grit.low * 0.5, floor.grit.high * 0.7, 0.4, (u) => 0.1 + 0.9 * u ** 1.5);
    t.hiss(0, press, (u) => 1000 - 450 * u, 0.7, (u) => 0.2 * u * u);
    touch(t, press, { ...KNUCKLE, contact: 0.0022, weight: 2.4 }, floor, 0.55, 1);
    crumbs(t, press, floor, 0.6);
    return t.level(floor.loud - 1 + rand(-1, 1));
  }),

  scratch: once((rate, { duration }, floor) => {
    // Lines drawn faster than any hand could run into one another, or each would sound like a shot.
    const heard = Math.max(duration, 0.28);
    const haste = 1 - duration / heard;
    const t = new Take(rate, heard + 0.08);
    // set down, drawn, lifted: a hand eases into a line, or it would sound like a blow
    const press = (u: number) => smooth(Math.min(1, (u * heard) / (0.05 + 0.08 * haste))) * (1 - 0.12 * u) * smooth(Math.min(1, ((1 - u) * heard) / (0.05 + 0.14 * haste)));
    drag(t, 0, heard, floor.scratch, floor, press);
    return t.level(floor.loud - 3 - 9 * haste + rand(-1.2, 1.2));
  }),

  wipe: once((rate, { duration }, floor) => {
    const t = new Take(rate, duration + 0.18);
    // a palm goes to and fro and slows down at every turn; what it swept along runs out behind it
    const pace = (u: number) => (0.3 + 0.7 * Math.abs(Math.cos(11 * u))) * Math.sin(Math.PI * u);
    t.hiss(0, duration, (u) => 700 + 900 * pace(u), 0.7, (u) => 0.3 * pace(u));
    t.grit(0, duration, 6000 * duration, floor.grit.low, floor.grit.high, 0.08, pace);
    crumbs(t, duration * 0.85, floor, 0.12);
    return t.level(floor.loud - 6 + rand(-1, 1));
  }),

  refuse: once((rate, _, floor) => {
    const t = new Take(rate, 0.34);
    // two taps of a knuckle, as firm as shaking one's head
    for (const [at, force] of [[0.001, 1], [0.092 * about(0.06), 0.62]]) {
      touch(t, at, { ...KNUCKLE, weight: 1.6 / force }, floor, force, 1);
      crumbs(t, at, floor, force);
    }
    return t.level(floor.loud / 2 - 17 + rand(-0.8, 0.8));
  }),
};
