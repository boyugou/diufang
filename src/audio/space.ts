import { rand, smooth, type Samples } from './dsp';

/**
 * The answer of a farmyard: a few walls and trunks some metres away, then a short soft
 * wash that loses its highs first. Left and right are different places, so it is wide.
 */
export function yard(rate: number): [Samples, Samples] {
  const side = () => {
    const seconds = 0.6;
    const out = new Float32Array(Math.round(seconds * rate));
    let open = 0;
    let wash = 0;
    let dull = 0;
    let low = 0;
    for (let i = 0; i < out.length; i++) {
      if (i % 32 === 0) {
        const t = i / rate;
        open = 1 - Math.exp((-2 * Math.PI * (700 + 3800 * Math.exp(-t / 0.1))) / rate);
        // sparse at first: the wash needs a moment to build up
        wash = 0.3 * 10 ** (-3 * (t / 0.62)) * smooth(Math.min(1, t / 0.045)) * smooth(Math.min(1, (seconds - t) / 0.1));
      }
      dull += open * (rand(-1, 1) - dull);
      low += 0.025 * (dull - low);
      out[i] = (dull - low) * wash;
    }
    for (let k = 0; k < 8; k++) {
      const at = 0.007 * 1.38 ** (k + rand(-0.35, 0.35));
      const width = 0.0004 + at * 0.02;
      const gain = (k % 2 ? -1 : 1) * (0.9 / (1 + at * 45));
      for (let i = 0, n = Math.round(width * rate); i < n; i++) out[Math.round(at * rate) + i] += (gain * Math.sin((Math.PI * (i + 0.5)) / n) * 1.6) / Math.sqrt(n);
    }
    let energy = 0;
    for (const x of out) energy += x * x;
    return out.map((x) => x / Math.sqrt(energy)) as Samples;
  };
  return [side(), side()];
}
