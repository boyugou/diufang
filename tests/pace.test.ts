import { describe, expect, it } from 'vitest';
import { Beat, guess, LAST, next, ratioOf, STEPS, Watch } from '../src/scene/pace';

describe('the first guess', () => {
  const at = (chip: string, cores = 8, handheld = false) => STEPS[guess(chip, cores, handheld)].tier;
  it.each([
    ['ANGLE (Apple, ANGLE Metal Renderer: Apple M3 Max, Unspecified Version)', 'high'],
    ['ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0, D3D11)', 'high'],
    ['ANGLE (NVIDIA, NVIDIA GeForce MX150 Direct3D11 vs_5_0 ps_5_0, D3D11)', 'mid'],
    ['ANGLE (Intel, Intel(R) Iris(R) Xe Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)', 'mid'],
    ['ANGLE (Intel, Intel(R) HD Graphics 520 Direct3D11 vs_5_0 ps_5_0, D3D11)', 'low'],
    ['ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)', 'low'],
  ])('%s', (chip, tier) => expect(at(chip)).toBe(tier));
  it.each([
    ['Apple GPU', 'mid'],
    ['Adreno (TM) 740', 'mid'],
    ['Adreno (TM) 610', 'low'],
    ['Mali-G57 MC2', 'low'],
    ['', 'low'],
  ])('handheld %s', (chip, tier) => expect(at(chip, 8, true)).toBe(tier));
});

/** Walks from a guess to rest on a machine where a million pixels cost `perMillion` ms at each tier. */
function settle(start: number, perMillion: Record<string, number>, budget = 10, w = 1366, h = 768, screen = 1) {
  const slow = new Set<number>();
  let step = start;
  for (let i = 0; i < 12; i++) {
    const s = STEPS[step];
    const r = ratioOf(s, 'auto', w, h, screen);
    const ms = (w * h * r * r * perMillion[s.tier]) / 1e6;
    if (ms > budget) slow.add(step);
    const to = next(step, ms, budget, slow);
    if (to === step) return { step, ms, tries: i + 1 };
    step = to;
  }
  throw new Error('does not settle');
}

describe('finding the right step', () => {
  it('comes to rest from any guess on any machine', () => {
    for (let k = 0; k < 400; k++) {
      const base = 0.2 * 1.02 ** k;
      for (let start = 0; start <= LAST; start++) {
        const r = settle(start, { high: base * 4, mid: base * 2, low: base });
        expect(r.tries).toBeLessThanOrEqual(8);
        if (r.step < LAST) expect(r.ms).toBeLessThanOrEqual(10);
      }
    }
  });
  it('gives a fast machine the best picture and a slow one the fastest', () => {
    expect(settle(3, { high: 0.5, mid: 0.3, low: 0.1 }).step).toBe(0);
    expect(settle(3, { high: 200, mid: 90, low: 30 }).step).toBe(LAST);
  });
});

describe('sharpness', () => {
  it('stays within the pixels of the step and the screen', () => {
    for (const s of STEPS)
      for (const [w, h, d] of [[390, 844, 3], [1366, 768, 1], [1920, 1080, 1], [3840, 2160, 1], [1440, 900, 2], [2560, 1440, 2]]) {
        const r = ratioOf(s, 'auto', w, h, d);
        expect(r).toBeLessThanOrEqual(d);
        if (r > 0.4) expect(w * h * r * r).toBeLessThanOrEqual(s.pixels * 1.0001e6);
        expect(ratioOf(s, 'soft', w, h, d)).toBeLessThanOrEqual(r);
        expect(ratioOf(s, 'full', w, h, d)).toBe(d);
      }
  });
});

describe('frame rate', () => {
  const run = (hz: number, rate: 30 | 60 | 'full') => {
    const b = new Beat();
    let drawn = 0;
    for (let i = 0; i < hz * 2; i++) {
      const draw = b.tick(1000 / hz + (i % 7 === 0 ? 0.6 : 0), rate);
      if (i >= hz && draw) drawn++;
    }
    return drawn;
  };
  it.each([
    [60, 60, 60], [60, 30, 30], [60, 'full', 60],
    [120, 60, 60], [120, 30, 30], [120, 'full', 120],
    [144, 60, 72], [165, 60, 55], [90, 60, 90], [30, 60, 30],
  ] as const)('%s Hz limited to %s draws %s', (hz, rate, n) => expect(Math.abs(run(hz, rate) - n)).toBeLessThanOrEqual(1));
});

describe('watching for a slow picture', () => {
  const feed = (gaps: (i: number) => number) => {
    const w = new Watch();
    for (let i = 0; i < 400; i++) if (w.add(gaps(i), 16.7)) return true;
    return false;
  };
  it('ignores single hitches, pauses and a steady picture', () => {
    expect(feed(() => 16.7)).toBe(false);
    expect(feed((i) => (i % 10 ? 16.7 : 50))).toBe(false);
    expect(feed((i) => (i % 2 ? 16.7 : 900))).toBe(false);
  });
  it('notices one that stays slow', () => expect(feed(() => 34)).toBe(true));
});
