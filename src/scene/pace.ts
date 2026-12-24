import type { Quality } from './types';

// How much picture a machine can carry. A step is a tier of detail together with a limit on
// the number of pixels. The first guess comes from the name of the graphics chip; after that
// only measurements count.

export interface Step {
  tier: Quality;
  /** at most this many pixels, in millions */
  pixels: number;
  /** at most this many pixels per point of the page */
  ratio: number;
}

/** From the finest picture to the fastest. */
export const STEPS: Step[] = [
  { tier: 'high', pixels: 8.5, ratio: 2 },
  { tier: 'high', pixels: 4.2, ratio: 2 },
  { tier: 'mid', pixels: 3.2, ratio: 2 },
  { tier: 'mid', pixels: 1.7, ratio: 1.5 },
  { tier: 'low', pixels: 1.7, ratio: 1.5 },
  { tier: 'low', pixels: 0.95, ratio: 1.25 },
  { tier: 'low', pixels: 0.5, ratio: 1 },
];
export const LAST = STEPS.length - 1;

/** How sharp the player wants it: as the step says, a little less, or everything the screen has. */
export type Sharp = 'auto' | 'soft' | 'full';

/** Pixels per point of a page of `w` by `h`. */
export function ratioOf(s: Step, sharp: Sharp, w: number, h: number, screen: number): number {
  if (sharp === 'full') return Math.min(screen, 3);
  const most = Math.min(screen, s.ratio, Math.sqrt((s.pixels * 1e6) / (w * h)));
  return Math.max(0.4, sharp === 'soft' ? Math.min(most, screen * 0.6) : most);
}

/** Whether the processor has to draw everything itself, because no driver for a graphics chip can be used. */
export const driverless = (chip: string) => /swiftshader|llvmpipe|softpipe|basic render|software/i.test(chip);

/** Where to begin on a machine that has not been measured. */
export function guess(chip: string, cores: number, handheld: boolean): number {
  const c = chip.toLowerCase();
  const n = (re: RegExp) => Number(re.exec(c)?.[1] ?? NaN);
  if (driverless(c)) return LAST;
  if (/apple m\d/.test(c)) return 0;
  if (/apple/.test(c)) return 2;
  if (/nvidia|geforce|rtx|radeon (rx|pro)|arc/.test(c)) return /(gt|mx) ?\d{3}\b|gt \d/.test(c) ? 3 : 1;
  const adreno = n(/adreno[^\d]*(\d{3})/);
  if (adreno) return adreno >= 730 ? 2 : adreno >= 640 ? 3 : adreno >= 615 ? 4 : 5;
  if (/mali|immortalis|xclipse|powervr|maleoon/.test(c)) return /immortalis|xclipse|maleoon|mali-g7[2-9]|mali-g71\d/.test(c) ? 3 : 5;
  if (/iris|xe graphics|radeon/.test(c)) return 3;
  if (/intel/.test(c)) return /uhd|hd graphics 6[23]/.test(c) ? 4 : 5;
  if (handheld) return cores >= 8 ? 4 : 5;
  return cores >= 8 ? 2 : cores >= 4 ? 3 : 4;
}

/**
 * The next step to try after a frame at `step` took `ms`, when it may take `budget`. `slow` are
 * the steps already found to be too slow. The same step again means that it is right.
 */
export function next(step: number, ms: number, budget: number, slow: ReadonlySet<number>): number {
  if (ms > budget) return Math.min(LAST, step + (ms > budget * 2.5 ? 2 : 1));
  if (ms < budget * 0.3 && step > 0 && !slow.has(step - 1)) return step - 1;
  return step;
}

/** Most frames per second. `full` is whatever the screen shows. */
export type Rate = 30 | 60 | 'full';

/** Measures how often the screen asks for a frame, and says which of those times to use. */
export class Beat {
  private gaps: number[] = [];
  private count = 0;
  /** frames a second that the screen offers */
  hz = 60;

  /** `gap` is the time since the last call in ms. True if a frame should be drawn now. */
  tick(gap: number, rate: Rate): boolean {
    if (gap > 2 && gap < 60) {
      this.gaps.push(gap);
      if (this.gaps.length === 40) {
        // The shorter gaps are those in which nothing was late.
        this.hz = 1000 / this.gaps.sort((a, b) => a - b)[10];
        this.gaps = [];
      }
    }
    const every = rate === 'full' ? 1 : Math.max(1, Math.round(this.hz / rate - 0.15));
    return ++this.count % every === 0;
  }
}

/** Notices when the picture stays too slow for a while. Pauses do not count. */
export class Watch {
  private late = 0;
  private seen = 0;

  /** `gap` is the time since the frame before, `due` what it should have been, both in ms. */
  add(gap: number, due: number): boolean {
    if (gap > 400) return false;
    this.seen++;
    if (gap > due * 1.5) this.late++;
    if (this.seen < 90) return false;
    const bad = this.late > this.seen * 0.4;
    this.seen = this.late = 0;
    return bad;
  }
}
