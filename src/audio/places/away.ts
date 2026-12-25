import { about, rand, Take, type Samples } from '../dsp';

/** Single blows, as strong in all as noise would be. Most are next to nothing and a few have weight, as drops do. */
export function drops(n: number, count: number): Samples {
  const out = new Float32Array(n);
  let energy = 0;
  for (let k = 0; k < count; k++) {
    // sizes as in steady rain, in millimetres
    const blow = Math.min(4.4, 0.4 - Math.log(1 - Math.random()) / 3) ** 1.5;
    out[Math.floor(Math.random() * n)] += Math.random() < 0.5 ? -blow : blow;
    energy += blow * blow;
  }
  const scale = Math.sqrt(n / 3 / energy);
  for (let i = 0; i < n; i++) out[i] *= scale;
  return out;
}

/** A take of what is not on the board but around it: water, and whatever has air and walls in between. */
export class Away extends Take {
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

  /** Air and walls let less and less through above `hz`. */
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

  /** None of this is ever played loud, so one heavy drop need not hold back all the others. */
  level(db: number) {
    return super.level(db, Infinity);
  }

  /** The wind carries it, or does not. */
  carry(gain: (u: number) => number) {
    const { data } = this;
    for (let i = 0; i < data.length; i++) data[i] *= gain(i / data.length);
    return this;
  }
}
