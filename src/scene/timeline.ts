export type Ease = (k: number) => number;
export const linear: Ease = (k) => k;
export const outCubic: Ease = (k) => 1 - (1 - k) ** 3;
export const inCubic: Ease = (k) => k ** 3;
export const inOut: Ease = (k) => (k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2);
export const inOutSine: Ease = (k) => 0.5 - Math.cos(Math.PI * k) / 2;
export const outSine: Ease = (k) => Math.sin((Math.PI * k) / 2);
/** Overshoots a little, then settles. */
export const outBack: Ease = (k) => 1 + 2.2 * (k - 1) ** 3 + 1.2 * (k - 1) ** 2;

interface Clip {
  at: number;
  seconds: number;
  update: (k: number) => void;
  start?: () => void;
  end?: () => void;
  began: boolean;
}

/**
 * Everything that moves is a clip on one timeline, scheduled ahead. That makes it easy
 * to jump to the end when the player undoes a move or is faster than the animation.
 */
export class Timeline {
  private now = 0;
  private clips: Clip[] = [];
  speed = 1;
  /** true while jumping to the end, so that callbacks can skip sounds and dust */
  skipping = false;

  get busy() {
    return this.clips.length > 0;
  }

  /** `delay` and `seconds` are in unscaled seconds from now. */
  add(delay: number, seconds: number, update: (k: number) => void, o: { start?: () => void; end?: () => void } = {}) {
    this.clips.push({ at: this.now + delay, seconds, update, ...o, began: false });
  }
  call(delay: number, fn: () => void) {
    this.add(delay, 0, () => {}, { end: fn });
  }
  wait(seconds: number) {
    return new Promise<void>((done) => this.call(seconds, done));
  }

  update(dt: number) {
    this.now += dt * this.speed;
    this.run();
  }

  /** Runs everything that is still pending to its end, in order. */
  finish() {
    this.skipping = true;
    while (this.clips.length) {
      this.now = Math.max(this.now, ...this.clips.map((c) => c.at + c.seconds));
      this.run();
    }
    this.skipping = false;
  }

  private run() {
    const due = this.clips.filter((c) => c.at <= this.now).sort((a, b) => a.at - b.at);
    for (const c of due) {
      if (!c.began) {
        c.began = true;
        c.start?.();
      }
      // Decided by the same sum that finish() jumps to: the division below can round to just under 1.
      const over = this.now >= c.at + c.seconds;
      c.update(over ? 1 : (this.now - c.at) / c.seconds);
      if (over) {
        this.clips.splice(this.clips.indexOf(c), 1);
        c.end?.();
      }
    }
  }
}
