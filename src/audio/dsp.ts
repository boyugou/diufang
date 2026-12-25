// Sound as plain arithmetic on samples. Nothing here touches Web Audio, so every sound
// can be tested and measured without a browser.

import type { Material } from './materials';

export type Samples = Float32Array<ArrayBuffer>;

/** A long sound, made a stretch at a time so that something more urgent never waits for all of it. */
export type Gradual<T = Samples> = Generator<undefined, T>;

/** Samples per second. Nothing here lives above 20 kHz, and a device that runs at another rate converts while it plays. */
export const RATE = 48000;

export const rand = (a: number, b: number) => a + Math.random() * (b - a);
/** A factor near 1, as likely to be above as below. */
export const about = (k: number) => Math.exp(rand(-k, k));
/** A pitch between two others, spread the way the ear hears pitch. */
export const between = (low: number, high: number) => low * (high / low) ** Math.random();
export const pick = <T>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)];
export const smooth = (k: number) => k * k * (3 - 2 * k);

/** A slow random curve through 0 … 1, for things that are never quite steady. It ends where it began. */
export function wander(points: number) {
  const p = Array.from({ length: points }, Math.random);
  return (u: number) => {
    const x = u * points;
    const i = Math.floor(x);
    const a = p[i % points];
    return a + (p[(i + 1) % points] - a) * smooth(x - i);
  };
}

/** White noise, from -1 to 1. */
export function hush(n: number): Samples {
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = Math.random() * 2 - 1;
  return out;
}

/** Single blows, as strong in all as noise would be. Most are next to nothing and a few have weight, as drops do. */
export function drops(n: number, count: number, weight = 1.5): Samples {
  const out = new Float32Array(n);
  let energy = 0;
  for (let k = 0; k < count; k++) {
    // sizes as in steady rain, in millimetres
    const blow = Math.min(4.4, 0.4 - Math.log(1 - Math.random()) / 3) ** weight;
    out[Math.floor(Math.random() * n)] += Math.random() < 0.5 ? -blow : blow;
    energy += blow * blow;
  }
  const scale = Math.sqrt(n / 3 / energy);
  for (let i = 0; i < n; i++) out[i] *= scale;
  return out;
}

/** A stretch of sound being built up, one physical event at a time. */
export class Take {
  readonly data: Samples;

  /** With `loop`, whatever runs over the end carries on from the start, so there is no seam. */
  constructor(
    readonly rate: number,
    seconds: number,
    private loop = false,
  ) {
    this.data = new Float32Array(Math.ceil(seconds * rate));
  }

  get seconds() {
    return this.data.length / this.rate;
  }

  /** One partial, set going by a push of `push` seconds and then left to fade by 60 dB in `t60`. */
  tone(at: number, hz: number, t60: number, gain: number, push = 0) {
    const { data, rate } = this;
    if (hz > rate * 0.45) return;
    const w = (2 * Math.PI * hz) / rate;
    const r = 10 ** (-3 / (t60 * rate));
    const c = r * Math.cos(w);
    const s = r * Math.sin(w);
    const rise = Math.max(1, push * rate);
    let i = Math.round(at * rate);
    let x = gain;
    let y = 0;
    for (let k = 0, n = Math.ceil(t60 * rate * 1.2); k < n; k++, i++) {
      if (i >= data.length) {
        if (!this.loop) break;
        i -= data.length;
      }
      data[i] += k < rise ? y * smooth(k / rise) : y;
      const t = x * c - y * s;
      y = x * s + y * c;
      x = t;
    }
  }

  /**
   * A contact sets something ringing. Swings that turn back before the contact is over
   * are cancelled by it, which is why the same stone clicks on slate and thuds on earth.
   */
  ring(at: number, what: Material, gain: number, contact: number, o: { damp?: number; pitch?: number } = {}) {
    const { damp = 1, pitch = 1 } = o;
    for (const [hz, g] of what.modes) {
      const f = hz * pitch * about(0.012);
      // Where it is struck decides how much each mode gets, and which way it swings first.
      const push = (gain * g * about(0.45)) / (1 + (2 * f * contact) ** 2);
      if (push > 0.002) this.tone(at, f, (damp * about(0.12)) / (f / what.swings + 1 / what.longest), Math.random() < 0.5 ? push : -push, contact);
    }
  }

  /** The slap of a contact on the air: one swing out and back while it lasts. */
  knock(at: number, contact: number, gain: number) {
    const from = at * this.rate;
    const n = contact * this.rate;
    for (let i = Math.ceil(from); i < Math.min(from + n, this.data.length); i++) this.data[i] += gain * Math.sin((2 * Math.PI * (i - from)) / n);
  }

  /** Loose particles striking each other. `force` follows the stretch, 0 to 1: more of it means more of them, harder and higher. */
  grit(at: number, seconds: number, count: number, low: number, high: number, gain: number, force: (u: number) => number) {
    for (let k = 0; k < count; k++) {
      const u = Math.random();
      const v = force(u);
      if (Math.random() > v) continue;
      const hz = between(low, high) * (0.65 + 0.4 * v);
      this.tone(at + u * seconds, hz, rand(4, 12) / hz, gain * v * Math.random() ** 3);
    }
  }

  /** Noise in a band, or blows. Pitch and strength follow the stretch, 0 to 1. */
  hiss(at: number, seconds: number, hz: (u: number) => number, q: number, gain: (u: number) => number, grain = hush) {
    const { data, rate, loop } = this;
    const from = Math.round(at * rate);
    const n = loop ? data.length : Math.min(data.length - from, Math.round(seconds * rate));
    const noise = grain(n);
    let s1 = 0;
    let s2 = 0;
    let g = 0;
    let h = 0;
    let level = 0;
    let step = 0;
    // A loop starts a little before its beginning, at its own end, so that the filter is in full swing there.
    for (let k = loop ? -Math.round(0.05 * rate) : 0; k < n; k++) {
      if (k <= 0 || k % 32 === 0) {
        const u = Math.max(0, k) / n;
        g = Math.tan((Math.PI * Math.min(hz(u), rate * 0.45)) / rate);
        h = 1 / (1 + g * (g + 1 / q));
        level = gain(u);
        step = (gain(Math.min(1, u + 32 / n)) - level) / 32;
      }
      const v = h * (s1 + g * (noise[k < 0 ? k + n : k] - s2));
      s1 = 2 * v - s1;
      s2 += 2 * g * v;
      if (k >= 0) data[from + k] += (v / q) * level;
      level += step;
    }
  }

  /** A throat or a wing: a tone whose pitch and strength follow the stretch, with overtones of the given strengths. */
  sing(at: number, seconds: number, hz: (u: number) => number, gain: (u: number) => number, overtones: readonly number[] = []) {
    const { data, rate } = this;
    const n = Math.round(seconds * rate);
    let i = Math.round(at * rate);
    let phase = 0;
    let step = 0;
    let level = gain(0);
    let climb = 0;
    for (let k = 0; k < n; k++, i++) {
      if (i >= data.length) {
        if (!this.loop) break;
        i -= data.length;
      }
      if (k % 32 === 0) {
        step = (2 * Math.PI * hz(k / n)) / rate;
        climb = (gain(Math.min(1, (k + 32) / n)) - level) / 32;
      }
      let x = Math.sin(phase);
      for (let h = 0; h < overtones.length; h++) x += overtones[h] * Math.sin(phase * (h + 2));
      data[i] += x * level;
      phase += step;
      level += climb;
    }
  }

  /**
   * A bubble that a drop or a wave has shut in, `mm` in radius. It rings by itself, once the water is still
   * around it, and higher the closer it comes to the surface. That is all there is to the sound of water.
   * Where water runs it is torn apart sooner: `haste` times as fast.
   */
  blip(at: number, mm: number, gain: number, haste = 1) {
    const { data, rate } = this;
    const hz = 3000 / mm;
    if (hz > rate * 0.3) return;
    const fade = haste * (130 / mm + 228 / mm ** 1.5);
    const keep = Math.exp(-fade / rate);
    let i = Math.round(at * rate);
    let phase = 0;
    let level = gain;
    for (let k = 0, n = Math.ceil((6.9 / fade) * rate); k < n; k++, i++) {
      if (i >= data.length) {
        if (!this.loop) break;
        i -= data.length;
      }
      data[i] += level * Math.sin(phase);
      phase += (2 * Math.PI * hz * (1 + (0.15 * fade * k) / rate)) / rate;
      level *= keep;
    }
  }

  /** What the air leaves of a sound from far away: less and less above `hz`. */
  dull(hz: number) {
    const { data, rate, loop } = this;
    const open = 1 - Math.exp((-2 * Math.PI * hz) / rate);
    let low = 0;
    if (loop) for (const x of data.subarray(-Math.round(0.02 * rate))) low += open * (x - low);
    for (let i = 0; i < data.length; i++) data[i] = low += open * (data[i] - low);
    return this;
  }

  /** Walls, roofs or hills send it back for so many seconds, `share` of it, each time later and weaker. */
  echo(seconds: number, share: number) {
    const { data, rate } = this;
    const dry = data.slice();
    for (let k = 0; k < 18; k++) {
      const after = 0.03 + seconds * (k / 18) ** 1.3 * about(0.12);
      const from = Math.round(after * rate);
      const gain = (Math.random() < 0.5 ? -share : share) * 10 ** ((-1.4 * after) / seconds) * rand(0.5, 1);
      for (let i = from; i < dry.length; i++) data[i] += gain * dry[i - from];
    }
    return this;
  }

  add(other: Take, at: number, gain = 1) {
    const from = Math.round(at * this.rate);
    for (let i = 0, n = Math.min(other.data.length, this.data.length - from); i < n; i++) this.data[from + i] += other.data[i] * gain;
    return this;
  }

  /**
   * Finishes a take: closes the end and sets how loud its loudest tenth of a second is,
   * in dB. Lows count for less, as they do to the ear and on small speakers. With every
   * sound set this way, the balance is one table of numbers, whatever they are made of.
   */
  level(db: number, ceiling = 0.72): Samples {
    const { data, rate, loop } = this;
    const pole = (hz: number) => 1 - Math.exp((-2 * Math.PI * hz) / rate);
    const still = loop ? 0 : pole(25);
    const dull = pole(400);
    const ear = 1 / (0.1 * rate);
    let drift = 0;
    let low = 0;
    let heard = 0;
    let loudest = 0;
    let peak = 0;
    for (let i = 0; i < data.length; i++) {
      drift += still * (data[i] - drift);
      const x = (data[i] -= drift);
      low += dull * (x - low);
      heard += ear * ((x - low) ** 2 - heard);
      if (heard > loudest) loudest = heard;
      if (Math.abs(x) > peak) peak = Math.abs(x);
    }
    const gain = Math.min(10 ** (db / 20) / Math.sqrt(loudest), ceiling / peak);
    const close = loop ? 0 : Math.min(data.length, Math.round(0.008 * rate));
    for (let i = 0; i < data.length; i++) data[i] *= data.length - 1 - i < close ? (gain * (data.length - 1 - i)) / close : gain;
    return data;
  }
}
