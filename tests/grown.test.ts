import { afterEach, describe, expect, it, vi } from 'vitest';

/** How many pixels of a window of this size one pixel of the interface covers, and what the style sheets are told. */
async function grownIn(w: number, h: number) {
  let told = '';
  vi.resetModules();
  vi.stubGlobal('CSS', { supports: () => true });
  vi.stubGlobal('document', { documentElement: { clientWidth: w, style: { setProperty: (_: string, v: string) => (told = v) } } });
  vi.stubGlobal('window', { addEventListener() {} });
  for (const [key, value] of Object.entries({ innerWidth: w, innerHeight: h, outerWidth: w, outerHeight: h })) vi.stubGlobal(key, value);
  const { grown } = await import('../src/ui/grown');
  expect(told).toBe(String(grown));
  return grown;
}

describe('the size of the interface', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('is as drawn on phones and laptops, and larger on large screens', async () => {
    for (const [w, h] of [[320, 568], [390, 844], [844, 390], [1440, 900]]) expect(await grownIn(w, h)).toBe(1);
    expect(await grownIn(2560, 1440)).toBeGreaterThan(1.5);
  });

  it('is never too wide for the window, however much the browser has enlarged the page', async () => {
    for (const phone of [320, 360, 390])
      for (const zoom of [1.1, 1.3, 1.6, 2]) {
        const w = Math.floor(phone / zoom);
        const grown = await grownIn(w, 600 / zoom);
        expect(w / grown).toBeGreaterThanOrEqual(320 - 1e-6);
        // Whoever wants everything larger gets that all the same, wherever there is room for it.
        if (phone >= 360) expect(grown * zoom).toBeGreaterThan(1.09);
      }
  });
});
