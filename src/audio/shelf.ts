import type { Cue } from './board';
import type { SoundName } from './index';
import type { Piece } from './orders';
import type { Make } from './workshop';

/**
 * What answers a touch has to be heard at once, so one of each such sound is always kept
 * ready. Every one is used a single time, and the next is a little different.
 */
export class Shelf {
  private kept = new Map<string, { cue: Cue; piece: Piece }>();
  /** how to call off what is still being made */
  private open = new Map<string, () => void>();

  constructor(private make: Make) {}

  /** Begins again with other sounds, because the ground or the pieces have changed. */
  fill(list: [SoundName, Cue][]) {
    for (const callOff of this.open.values()) callOff();
    this.kept = new Map();
    for (const [sound, cue] of list) this.order(sound, cue);
  }

  private order(sound: SoundName, cue: Cue) {
    const { kept } = this;
    const name = sound + cue.side;
    this.open.set(name, this.make({ sound, cue }, 'soon', (piece) => kept.set(name, { cue, piece })));
  }

  /** Hands over a sound: at once if it lies here, otherwise piece by piece as it gets made. */
  take(sound: SoundName, cue: Cue, use: (piece: Piece, speed: number) => void) {
    const had = this.kept.get(sound + cue.side);
    if (had) {
      this.kept.delete(sound + cue.side);
      this.order(sound, cue);
      // A line drawn a little slower is the same line, played a little slower.
      const speed = had.cue.duration / cue.duration;
      if (speed > 0.75 && speed < 1.35) return use(had.piece, speed);
    }
    this.make({ sound, cue }, 'now', (piece) => use(piece, 1));
  }
}
