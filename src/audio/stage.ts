import type { Desk } from './desk';
import { about, pick, rand, RATE } from './dsp';
import type { Nature } from './orders';
import type { Make } from './workshop';

const FADE = 2;
/** Creatures are too far off to have highs worth keeping, so they are made at half the rate, for half the work. */
const FAR = RATE / 2;
/** Something that changes a few times a second needs few points. It is stored as sound and played this much slower. */
const SLOW = 1 / 16;
const gainOf = (db: number) => 10 ** (db / 20);
/** Everything the surroundings consist of is finished at this loudness, so that levels are plain dB. */
const MADE_AT = -20;
/** How loud white noise is once only a band of it is left. */
const bandOf = (hz: number, q: number) => Math.sqrt((Math.PI * hz) / q / 2 / (1.5 * RATE));

/** From so much to so much, usually seconds. */
export type Span = readonly [from: number, to: number];

/** Loudness in still air, and what a full gust adds, in dB. */
export interface Air {
  calm: number;
  gust?: number;
  /** how far apart left and right are, 0 to 1 */
  wide?: number;
  /** the one spot it comes from, if it is not all around */
  pan?: number;
}

/** A voice that repeats itself for a while and then rests. */
export interface Song {
  /** seconds from one beginning to the next, and how unsteady that is; without it, one follows right on the other */
  pace?: number;
  loose?: number;
  /** how many times in a row, and how long the rest is */
  row: Span;
  rest: Span;
  loud: number;
  pan: number;
  /** it comes closer in the course of a row and goes away again */
  passing?: boolean;
  /** walls and trees answer, which costs more than the voice itself */
  echo?: boolean;
  /** how many different ones there are to choose from, and how often a used one is replaced */
  kept?: number;
  fresh?: number;
  rate?: number;
}

/** What all weather is made from. */
export interface Raw {
  noise: AudioBuffer;
  flutter: AudioBuffer;
}
const POINTS = 500;
/** Has it made, once for all places. */
export function gather(desk: Desk, make: Make, use: (raw: Raw) => void) {
  make({ nature: 'noise', rate: RATE }, 'later', (noise) =>
    make({ nature: 'flutter', rate: POINTS }, 'later', (flutter) => use({ noise: desk.buffer(noise), flutter: desk.buffer({ ...flutter, rate: POINTS / SLOW }) })),
  );
}

/**
 * The air of one scene. Wind and leaves swell with the same gusts; everything else
 * happens now and then. All of it is decided at random as time goes on, so there is no
 * cycle to notice, however long the page stays open.
 */
export class Stage {
  private steady: GainNode;
  private calls: GainNode;
  /** 0 still … 1 a full gust, left and right: a gust crosses the yard, so one side has it first */
  private gusts: ConstantSourceNode[];
  private last = [0, 0];
  /** the pitch of the wind, which rises with it */
  private pitches: { param: AudioParam; hz: number; side: number }[] = [];
  private running = new Set<AudioScheduledSourceNode>();
  private events: { next: number; run: (at: number) => number }[] = [];
  /** what has been ordered and is not here yet */
  private open = new Set<{ callOff: () => void }>();

  constructor(
    private desk: Desk,
    private make: Make,
    private raw: Raw,
  ) {
    const { ctx } = desk;
    [this.steady, this.calls] = [desk.steady, desk.calls.input].map((to) => {
      const out = ctx.createGain();
      out.gain.value = 0;
      out.gain.setTargetAtTime(1, ctx.currentTime, FADE / 4);
      out.connect(to);
      return out;
    });
    this.gusts = [0, 1].map(() => {
      const g = ctx.createConstantSource();
      g.offset.value = 0.15;
      return this.run(g);
    });
    let [force, first, until] = [0.15, 0, 0];
    this.often(0, 0, (at) => {
      if (at >= until) {
        force = Math.random() ** 1.7;
        first = Math.random() < 0.7 ? 0 : 1;
        until = at + rand(2.2, 6.5);
      }
      // Within a gust the air keeps fluttering, and differently on each side.
      for (const side of [0, 1]) {
        const when = at + (side === first ? 0 : rand(0.3, 0.8));
        const now = force * about(0.3);
        // it comes up quicker than it dies down
        this.gusts[side].offset.setTargetAtTime(now, when, now > this.last[side] ? rand(0.4, 0.8) : rand(1, 2));
        this.last[side] = now;
        for (const p of this.pitches) if (p.side === side) p.param.setTargetAtTime(p.hz * 2 ** (0.6 * now + rand(-0.3, 0.2)), when, 0.5);
      }
      return rand(0.4, 1.1);
    });
  }

  private run<T extends AudioScheduledSourceNode>(source: T, at = 0, offset = 0): T {
    if (source instanceof AudioBufferSourceNode) source.start(at, offset);
    else source.start(at);
    this.running.add(source);
    source.addEventListener('ended', () => this.running.delete(source));
    return source;
  }

  /** Has something made for this scene. */
  private order(nature: Nature, o: number[], rate: number, use: (sound: AudioBuffer) => void) {
    const job = { callOff: () => {} };
    this.open.add(job);
    job.callOff = this.make({ nature, rate, with: o }, 'later', (piece) => {
      this.open.delete(job);
      use(this.desk.buffer(piece));
    });
  }

  /** Calls `run` again and again; it returns how long to wait until the next time. */
  private often(from: number, to: number, run: (at: number) => number) {
    this.events.push({ next: this.desk.ctx.currentTime + rand(from, to), run });
  }

  private loop(buffer: AudioBuffer, offset = Math.random(), speed = 1) {
    const source = this.desk.ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.playbackRate.value = speed * about(0.015);
    return this.run(source, 0, buffer.duration * offset);
  }

  private pan(where: number, to: GainNode) {
    const p = this.desk.ctx.createStereoPanner();
    p.pan.value = where;
    p.connect(to);
    return p;
  }

  /** Where the two halves of something steady go. Weather comes from both sides at once, never from the middle. */
  private around({ wide = 0.8, pan }: Air) {
    return pan === undefined ? [-wide, wide].map((where) => this.pan(where, this.steady)) : [this.pan(pan, this.steady)];
  }

  /** A level that follows the gusts. */
  private swell(side: number, { calm, gust }: Air, scale: number) {
    const { ctx } = this.desk;
    const level = ctx.createGain();
    level.gain.value = gainOf(calm) * scale;
    if (gust !== undefined) {
      const more = ctx.createGain();
      more.gain.value = gainOf(gust) * scale;
      this.gusts[side].connect(more).connect(level.gain);
    }
    return level;
  }

  /** Wind: noise around `hz`, the more of a howl the higher `q`. It is never steady, not even within a gust. */
  wind(hz: number, q: number, air: Air) {
    const { ctx } = this.desk;
    this.around(air).forEach((place, side) => {
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.value = q;
      filter.frequency.value = hz;
      // The pitch drifts over seconds; working it out for every sample would be a waste.
      filter.frequency.automationRate = 'k-rate';
      this.pitches.push({ param: filter.frequency, hz, side });
      const unrest = ctx.createGain();
      this.loop(this.raw.flutter, Math.random(), SLOW).connect(unrest.gain);
      this.loop(this.raw.noise).connect(filter).connect(unrest).connect(this.swell(side, air, 1 / bandOf(hz, q))).connect(place);
    });
  }

  /**
   * Something steady: the same loop left and right, in two different places, which makes it wide. Before
   * anybody can learn it by heart, another one takes over.
   */
  bed(what: Nature, o: number[], air: Air, rate = FAR) {
    const { ctx } = this.desk;
    const levels = this.around(air).map((place, side) => {
      const level = this.swell(side, air, gainOf(-MADE_AT));
      level.connect(place);
      return level;
    });
    let playing: { source: AudioBufferSourceNode; turn: GainNode }[] = [];
    this.often(0, 0, (at) => {
      this.order(what, o, rate, (sound) => {
        const now = Math.max(at, ctx.currentTime);
        // The old one goes more slowly than the new one comes, or both together would be too soft for a moment.
        for (const { source, turn } of playing) {
          turn.gain.setTargetAtTime(0, now, 2);
          source.stop(now + 14);
        }
        const from = Math.random() / 2;
        playing = levels.map((level, side) => {
          const turn = ctx.createGain();
          turn.gain.value = 0;
          turn.gain.setTargetAtTime(1, now, 0.8);
          const source = this.loop(sound, from + side / 2);
          source.connect(turn).connect(level);
          source.addEventListener('ended', () => turn.disconnect());
          return { source, turn };
        });
      });
      return rand(26, 44);
    });
  }

  /** Cicadas that rise out of the background, stay for a while and sink back. */
  cicadas(hz: number, o: { loud: number; pan: number; rest: Span; stay: Span }) {
    this.order('cicadas', [hz], FAR, (sound) => {
      const level = this.desk.ctx.createGain();
      level.gain.value = 0;
      const source = this.loop(sound);
      source.connect(level).connect(this.pan(o.pan, this.steady));
      this.often(0, o.rest[1], (at) => {
        const [rise, stay, fall] = [rand(1, 2.2), rand(...o.stay), rand(1, 2)];
        level.gain.setTargetAtTime(gainOf(o.loud - MADE_AT) * about(0.35), at, rise);
        level.gain.setTargetAtTime(0, at + rise + stay, fall);
        source.playbackRate.setTargetAtTime(about(0.03), at, 0.5);
        source.playbackRate.setTargetAtTime(0.93, at + rise + stay, fall * 1.5);
        return rise + stay + fall * 4 + rand(...o.rest);
      });
    });
  }

  private call(sound: AudioBuffer, at: number, loud: number, place: AudioNode, speed = 1) {
    const { ctx } = this.desk;
    const source = ctx.createBufferSource();
    source.buffer = sound;
    source.playbackRate.value = speed;
    const level = ctx.createGain();
    level.gain.value = gainOf(loud - MADE_AT);
    source.connect(level).connect(place);
    source.addEventListener('ended', () => level.disconnect());
    return this.run(source, at);
  }

  /** Something heard now and then, `every` so many seconds, each time from somewhere else. */
  sometimes(every: Span, what: Nature, loud: number, { hz = 0, from = -0.8, to = 0.8, echo = true, rate = FAR } = {}) {
    this.often(every[0] * 0.3, every[1], (at) => {
      this.order(what, [hz], rate, (sound) => {
        const place = this.pan(rand(from, to), echo ? this.calls : this.steady);
        this.call(sound, at, loud + rand(-4, 1), place).addEventListener('ended', () => place.disconnect());
      });
      return rand(...every);
    });
  }

  /** Something that sings, drips or creaks at its own pace. */
  singer(what: Nature, o: number[], { pace, loose = 0.1, row, rest, loud, pan, passing = false, echo = false, kept = 4, fresh = 0.12, rate = FAR }: Song) {
    const takes: AudioBuffer[] = [];
    let k = 0;
    const another = () => this.order(what, o, rate, (sound) => (takes[k++ % kept] = sound));
    for (let i = 0; i < kept; i++) another();
    const place = this.pan(pan, echo ? this.calls : this.steady);
    let [left, all, beat] = [0, 0, 1];
    this.often(0, rest[0], (at) => {
      if (!takes.length) return 1;
      if (left <= 0) left = all = Math.round(rand(...row));
      const sound = pick(takes);
      const near = passing ? -16 * (1 - Math.sin((Math.PI * (left - 0.5)) / all)) : 0;
      this.call(sound, at, loud + near + rand(-1.5, 0.5), place, about(0.006));
      if (Math.random() < fresh) another();
      left--;
      // It is not the same all the time, but it does not leap either.
      beat += 0.1 * (about(2 * loose) - beat);
      return left > 0 ? (pace ? pace * beat * about(loose) : sound.duration * 0.98) : rand(...rest);
    });
  }

  /** The flame of an oil lamp, shuddering in the draught. */
  flame(loud: number) {
    const { ctx } = this.desk;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 0.8;
    filter.frequency.value = 380;
    const level = ctx.createGain();
    level.gain.value = 0;
    this.loop(this.raw.noise).connect(filter).connect(level).connect(this.pan(0, this.steady));
    const full = gainOf(loud) / bandOf(380, 0.8);
    let unrest = 0.3;
    this.often(0, 1, (at) => {
      if (Math.random() < 0.12) unrest = Math.random() ** 2;
      level.gain.setTargetAtTime(full * (0.12 + unrest * Math.random()), at, 0.035);
      return rand(0.07, 0.2);
    });
  }

  pump(until: number) {
    const now = this.desk.ctx.currentTime;
    for (const e of this.events) while (e.next < until) e.next = Math.max(e.next, now) + e.run(Math.max(e.next, now));
  }

  leave() {
    const now = this.desk.ctx.currentTime;
    this.events = [];
    for (const { callOff } of this.open) callOff();
    for (const { gain } of [this.steady, this.calls]) {
      gain.cancelScheduledValues(now);
      gain.setTargetAtTime(0, now, FADE / 4);
    }
    this.gusts[0].addEventListener('ended', () => {
      this.steady.disconnect();
      this.calls.disconnect();
    });
    for (const source of this.running) source.stop(now + FADE * 1.5);
  }
}
