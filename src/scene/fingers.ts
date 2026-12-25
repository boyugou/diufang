import type { Spot } from './loupe';

/** ms that the first finger has to wait, for a second one may be on its way; but not if it has gone so many pixels already */
const [WAIT, GOES] = [80, 6];
/** After so many ms a finger beside the board only holds the phone. */
const HOLDS = 300;

/** What becomes of them. */
export interface Hands {
  /** One finger plays, as if there were no others. These get its events as they were, the first one a little late. */
  press(e: PointerEvent): void;
  move(e: PointerEvent): void;
  release(e: PointerEvent): void;
  /** It has not played after all. */
  cancel(): void;
  /** whether it lies beside the board */
  idle(): boolean;
  /** Two take hold of the picture, pull it along, and let go of it. */
  hold(a: Spot, b: Spot): void;
  pull(a: Spot, b: Spot): void;
  let(): void;
}

interface Finger {
  id: number;
  at: Spot;
  ms: number;
}
const at = (e: PointerEvent): Spot => ({ x: e.clientX, y: e.clientY });

/** Tells one finger, which plays, from two, which bring a large board closer and never put down a stone. */
export class Fingers {
  /** the one that plays, and what nobody has been told of yet */
  private one: Finger | null = null;
  private first: PointerEvent | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** those that hold the picture; when one of them is lifted, the other goes on alone */
  private two: Finger[] = [];
  /** they have gone somewhere, and the picture has not followed yet */
  private ahead = false;

  constructor(private hands: Hands) {}

  knows(id: number) {
    return this.one?.id === id || this.two.some((f) => f.id === id);
  }
  get busy() {
    return !!this.one || this.two.length > 0;
  }

  down(e: PointerEvent) {
    const { one, two } = this;
    const f = { id: e.pointerId, at: at(e), ms: e.timeStamp };
    // A third one does nothing.
    if (two.length) return two.length < 2 && this.hold([...two, f]);
    if (one) {
      const rests = !this.first && f.ms - one.ms > HOLDS && this.hands.idle();
      this.drop();
      if (!rests) return this.hold([one, f]);
    }
    this.one = f;
    this.first = e;
    this.timer = setTimeout(() => this.tell(), WAIT);
  }

  move(e: PointerEvent) {
    const { one, two } = this;
    const held = two.find((f) => f.id === e.pointerId);
    if (held) {
      held.at = at(e);
      this.ahead = true;
    } else if (one?.id === e.pointerId) {
      if (this.first && Math.hypot(e.clientX - one.at.x, e.clientY - one.at.y) < GOES) return;
      this.tell();
      one.at = at(e);
      this.hands.move(e);
    }
  }

  /**
   * Once for every picture, those that hold it pull it along. Each of them tells of itself, and between the one and the
   * other they seem to be farther apart than they are, or closer together.
   */
  pull() {
    if (this.ahead) this.hands.pull(...this.pair());
    this.ahead = false;
  }

  up(e: PointerEvent) {
    if (this.one?.id !== e.pointerId) return this.leave(e.pointerId);
    this.tell();
    this.one = null;
    this.hands.release(e);
  }

  /** The system has taken it away. */
  lose(e: PointerEvent) {
    if (this.one?.id === e.pointerId) this.drop();
    else this.leave(e.pointerId);
  }

  /** What the first finger does counts from now on. */
  private tell() {
    clearTimeout(this.timer);
    const { first } = this;
    this.first = null;
    if (first) this.hands.press(first);
  }
  private drop() {
    clearTimeout(this.timer);
    this.one = null;
    if (!this.first) this.hands.cancel();
    this.first = null;
  }
  private leave(id: number) {
    const left = this.two.filter((f) => f.id !== id);
    if (left.length === this.two.length) return;
    this.pull();
    if (left.length) return this.hold(left);
    this.two = left;
    this.hands.let();
  }
  private hold(two: Finger[]) {
    this.pull();
    this.two = two;
    this.hands.hold(...this.pair());
  }
  /** One that is alone pulls as if another went along with it. */
  private pair(): [Spot, Spot] {
    const [a, b] = this.two;
    return [a.at, b ? b.at : { x: a.at.x + 100, y: a.at.y }];
  }
}
