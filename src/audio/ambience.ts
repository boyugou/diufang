import type { SceneId } from '../scene/types';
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
/** Every sound in `wild` is finished at this loudness, so that levels here are plain dB. */
const MADE_AT = -20;
/** How loud white noise is once only a band of it is left. */
const bandOf = (hz: number, q: number) => Math.sqrt((Math.PI * hz) / q / 2 / (1.5 * RATE));

/** Loudness in still air, and what a full gust adds, in dB. */
interface Air {
  calm: number;
  gust?: number;
  /** how far apart left and right are, 0 to 1 */
  wide?: number;
}

/** What all weather is made from. */
interface Raw {
  noise: AudioBuffer;
  flutter: AudioBuffer;
}

/**
 * The air of one scene. Wind and leaves swell with the same gusts; everything else
 * happens now and then. All of it is decided at random as time goes on, so there is no
 * cycle to notice, however long the page stays open.
 */
class Stage {
  private steady: GainNode;
  private calls: GainNode;
  /** 0 still … 1 a full gust, left and right: a gust crosses the yard, so one side has it first */
  private gusts: ConstantSourceNode[];
  private last = [0, 0];
  /** the pitch of the wind, which rises with it */
  private pitches: { param: AudioParam; hz: number; side: number }[] = [];
  private running: AudioScheduledSourceNode[] = [];
  private events: { next: number; run: (at: number) => number }[] = [];
  private gone = false;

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

  private run<T extends AudioScheduledSourceNode>(source: T, offset = 0): T {
    if (source instanceof AudioBufferSourceNode) source.start(0, offset);
    else source.start();
    this.running.push(source);
    return source;
  }

  /** Has something made. If the scene is over by then, nobody is waiting for it. */
  private order(nature: Nature, o: number[], use: (sound: AudioBuffer) => void) {
    this.make({ nature, rate: FAR, with: o }, 'later', (piece) => this.gone || use(this.desk.buffer(piece)));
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
    return this.run(source, buffer.duration * offset);
  }

  private pan(where: number, to: GainNode) {
    const p = this.desk.ctx.createStereoPanner();
    p.pan.value = where;
    p.connect(to);
    return p;
  }
  /** Weather comes from both sides at once, never from the middle. */
  private beside(side: number, { wide = 0.8 }: Air) {
    return this.pan((side ? 1 : -1) * wide, this.steady);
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
    for (const side of [0, 1]) {
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.value = q;
      filter.frequency.value = hz;
      // The pitch drifts over seconds; working it out for every sample would be a waste.
      filter.frequency.automationRate = 'k-rate';
      this.pitches.push({ param: filter.frequency, hz, side });
      const unrest = ctx.createGain();
      this.loop(this.raw.flutter, Math.random(), SLOW).connect(unrest.gain);
      this.loop(this.raw.noise).connect(filter).connect(unrest).connect(this.swell(side, air, 1 / bandOf(hz, q))).connect(this.beside(side, air));
    }
  }

  /** A steady bed: the same loop left and right, in two different places, which makes it wide. */
  bed(what: 'leaves' | 'field', o: number[], air: Air) {
    this.order(what, o, (sound) => {
      const from = Math.random() / 2;
      for (const side of [0, 1]) this.loop(sound, from + side / 2).connect(this.swell(side, air, gainOf(-MADE_AT))).connect(this.beside(side, air));
    });
  }

  /** Cicadas that rise out of the background, stay for a while and sink back. */
  cicadas(hz: number, o: { loud: number; pan: number; rest: [number, number]; stay: [number, number] }) {
    this.order('cicadas', [hz], (sound) => {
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

  private call(sound: AudioBuffer, at: number, loud: number, pan: number, to: GainNode, speed = 1) {
    const { ctx } = this.desk;
    const source = ctx.createBufferSource();
    source.buffer = sound;
    source.playbackRate.value = speed;
    const level = ctx.createGain();
    level.gain.value = gainOf(loud - MADE_AT);
    const place = this.pan(pan, to);
    source.connect(level).connect(place);
    source.start(at);
    source.onended = () => place.disconnect();
  }

  /** Something heard now and then, `every` so many seconds, each time from somewhere else. */
  sometimes(every: [number, number], what: Nature, loud: number, { hz = 0, from = -0.8, to = 0.8 } = {}) {
    this.often(every[0] * 0.3, every[1], (at) => {
      this.order(what, [hz], (sound) => this.call(sound, at, loud + rand(-4, 1), rand(from, to), this.calls));
      return rand(...every);
    });
  }

  /** A cricket sings for a while at its own pace, then listens. */
  singer(hz: number, strokes: number, pace: number, loud: number, pan: number) {
    const takes: AudioBuffer[] = [];
    for (let k = 0; k < 4; k++) this.order('cricket', [hz, strokes], (sound) => takes.push(sound));
    let left = 0;
    this.often(0, 6, (at) => {
      if (!takes.length) return 1;
      if (left <= 0) left = Math.round(rand(6, 24));
      left--;
      this.call(pick(takes), at, loud + rand(-1.5, 0.5), pan, this.steady, about(0.006));
      return left > 0 ? pace * about(0.1) : rand(3, 14);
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
    this.gone = true;
    this.events = [];
    for (const { gain } of [this.steady, this.calls]) {
      gain.cancelScheduledValues(now);
      gain.setTargetAtTime(0, now, FADE / 4);
    }
    for (const s of this.running) s.stop(now + FADE * 1.5);
    this.running[0].onended = () => {
      this.steady.disconnect();
      this.calls.disconnect();
    };
  }
}

/**
 * Loudness is given at full volume. At half, where most people will leave it, everything is
 * 12 dB lower. A machine that is not `rich` hears fewer voices, and its wind is part of the
 * leaves, which costs nothing while it blows.
 */
const SCENES: Record<SceneId, (s: Stage, rich: boolean) => void> = {
  // A summer afternoon under a poplar.
  loess(s, rich) {
    s.bed('leaves', [1800, rich ? 0 : 1], { calm: -48, gust: -35 });
    s.cicadas(4900, { loud: -40, pan: -0.65, rest: [6, 18], stay: [5, 14] });
    s.sometimes([26, 75], 'cuckoo', -40);
    if (!rich) return;
    s.wind(800, 3.2, { calm: -52, gust: -43 });
    s.cicadas(5300, { loud: -44, pan: 0.75, rest: [8, 24], stay: [4, 12] });
  },
  // Almost nothing.
  snow(s, rich) {
    s.wind(780, 3.2, { calm: -52, gust: -44, wide: 0.9 });
    s.sometimes([28, 80], 'crow', -38);
    s.sometimes([35, 95], 'sift', -42);
    if (rich) s.wind(1350, 4, { calm: -63, gust: -51 });
  },
  // Night air, and a lamp close by.
  lamp(s, rich) {
    s.bed('field', [], { calm: rich ? -47 : -44, wide: 0.95 });
    s.singer(4760, 4, 0.8, -41, -0.7);
    s.flame(-44);
    if (!rich) return;
    s.wind(620, 2.8, { calm: -50, gust: -45 });
    s.singer(4980, 5, 0.95, -45, 0.8);
    s.singer(4550, 7, 1.1, -45, 0.25);
  },
  // A courtyard with a tree in it.
  slate(s, rich) {
    s.bed('leaves', [2200, rich ? 0 : 1], { calm: -47, gust: -36 });
    s.sometimes([3, 13], 'sparrow', -39, { hz: 2900, from: -0.9, to: -0.1 });
    s.sometimes([4, 17], 'sparrow', -42, { hz: 3250, from: 0.1, to: 0.9 });
    if (!rich) return;
    s.wind(850, 3, { calm: -53, gust: -45 });
    s.sometimes([9, 30], 'sparrow', -45, { hz: 2650 });
  },
  // Late afternoon, brick still warm.
  brick(s, rich) {
    s.sometimes([14, 45], 'pigeon', -38);
    s.sometimes([9, 34], 'bell', -44, { from: 0.3, to: 0.6 });
    if (!rich) return s.bed('leaves', [1500, 1], { calm: -46, gust: -36 });
    s.wind(600, 2.6, { calm: -48, gust: -41 });
    s.bed('leaves', [1500], { calm: -53, gust: -42 });
  },
  // At noon on the threshing floor.
  wheat(s) {
    s.wind(800, 3.2, { calm: -52, gust: -43 });
  },
  // By the Wei River.
  shore(s) {
    s.wind(700, 3, { calm: -50, gust: -42 });
  },
  // Rain that has set in.
  rain(s) {
    s.wind(600, 2.6, { calm: -50, gust: -44 });
  },
  // Indoors.
  kang(s) {
    s.wind(500, 2.6, { calm: -58, gust: -52 });
  },
  // An evening of the New Year.
  lantern(s) {
    s.wind(600, 2.6, { calm: -50, gust: -45 });
  },
};

/** The sound of the place, for as long as someone is there. */
export class Ambience {
  private raw: Raw | null = null;
  private scene: SceneId | null = null;
  private now: Stage | null = null;

  constructor(
    private desk: Desk,
    private make: Make,
    private rich: boolean,
  ) {
    make({ nature: 'noise', rate: RATE }, 'later', (noise) =>
      make({ nature: 'flutter', rate: 500 }, 'later', (flutter) => {
        this.raw = { noise: desk.buffer(noise), flutter: desk.buffer({ ...flutter, rate: 500 / SLOW }) };
        this.enter();
      }),
    );
  }

  /** Fades over to another scene, or to silence. */
  show(scene: SceneId | null) {
    if (scene === this.scene) return;
    this.scene = scene;
    this.now?.leave();
    this.now = null;
    this.enter();
  }

  private enter() {
    if (!this.scene || !this.raw) return;
    this.now = new Stage(this.desk, this.make, this.raw);
    SCENES[this.scene](this.now, this.rich);
    this.pump();
  }

  /** Decides everything that will be heard in the next three seconds. */
  pump() {
    this.now?.pump(this.desk.ctx.currentTime + 3);
  }
}
