import * as THREE from 'three';
import type { Insets } from './camera';
import type { Spot } from './loupe';

interface Look {
  /** the share of the picture that fills the window; at 1 it is all of it */
  share: number;
  /** the spot on the ground that is in the middle of what the interface leaves free */
  mid: THREE.Vector3;
}

/** The closest look makes the gaps between lines this much wider than those of a board with eight. */
const CLOSEST = 1.4;
/** Two fingers that leave nearly all of the picture have not meant to come closer. */
const NEARLY = 0.92;
/** This much of what is seen on either side of the middle has to be board. */
const HOLD = 0.3;
/** Two fingers that rest do so without moving anything: by how much they may part, and how many pixels they may go. */
const RESTS = { apart: 0.05, px: 7 };
/** How fast it glides, and how fast back to the whole board, which is a longer way. */
const [PACE, HOME] = [14, 8];
const GROUND = new THREE.Plane(new THREE.Vector3(0, 1, 0));
const { clamp, lerp } = THREE.MathUtils;

/** What is too far is not refused at once, but gives way less and less. */
function give(v: number, from: number, to: number, soft: number) {
  const inside = clamp(v, from, to);
  const over = Math.abs(v - inside);
  return inside + (Math.sign(v - inside) * soft * over) / (over + soft);
}
const between = (a: Spot, b: Spot): Spot => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const apart = (a: Spot, b: Spot) => Math.max(20, Math.hypot(a.x - b.x, a.y - b.y));

/**
 * A closer look at a board with many lines, as through field glasses: a part of the picture fills the window. Nothing in it
 * moves against anything else, so what lies under a finger stays there, wherever that goes.
 */
export class Closer {
  /** It sees the whole picture. Whoever moves the camera keeps this one up to date. */
  readonly camera = new THREE.PerspectiveCamera();
  private now: Look = { share: 1, mid: new THREE.Vector3() };
  /** where it is gliding to */
  private to: Look | null = null;
  /** two fingers: how things were when they came down, and what lay under the middle of them */
  private pair: { share: number; apart: number; mid: Spot; under: Spot; rests: boolean } | null = null;
  /** a wheel that is turned: where the pointer is, and what lay under it at first */
  private wheel: { spot: Spot; under: Spot } | null = null;
  private window = { w: 1, h: 1 };
  /** what the interface leaves free, and how much the way back takes of its lower right corner */
  private free = { x0: 0, y0: 0, x1: 1, y1: 1 };
  private corner = { w: 0, h: 0 };
  private board: THREE.Vector3[] = [];
  private pitch = 1;

  /** Says how large the window is, what the interface covers of it, and which part of the ground is the board. */
  fit(w: number, h: number, { left, top, right, bottom, corners }: Insets, corner: { w: number; h: number }, board: THREE.Vector3[], pitch: number) {
    this.window = { w, h };
    this.corner = corner;
    this.free = { x0: left, y0: Math.max(top, ...(corners ?? []).map((c) => c.h)), x1: Math.max(left + 1, w - right), y1: Math.max(top + 1, h - bottom) };
    this.board = board;
    this.pitch = pitch;
  }

  get share() {
    return this.now.share;
  }
  /** It glides, or would if no finger held it. */
  get moving() {
    return !!this.to;
  }
  /** Whether it is close, and going to stay so. */
  get close() {
    return (this.to ?? this.now).share < (this.pair ? NEARLY : 1);
  }
  /** the smallest share there may be */
  private get least() {
    return Math.min(1, this.pitch / CLOSEST);
  }
  private get centre(): Spot {
    const { x0, y0, x1, y1 } = this.free;
    return { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
  }

  // ---- from the ground to the whole picture and back ----

  private seen(p: THREE.Vector3): Spot {
    const v = p.clone().project(this.camera);
    return { x: ((v.x + 1) / 2) * this.window.w, y: ((1 - v.y) / 2) * this.window.h };
  }
  private ground({ x, y }: Spot): THREE.Vector3 {
    const { w, h } = this.window;
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((x / w) * 2 - 1, 1 - (y / h) * 2), this.camera);
    return ray.ray.intersectPlane(GROUND, new THREE.Vector3()) ?? new THREE.Vector3();
  }

  /** The part of the whole picture that fills the window: where it begins, and its share. */
  view({ share, mid } = this.now) {
    if (share === 1) return { x: 0, y: 0, share };
    const at = this.seen(mid);
    const c = this.centre;
    return { x: at.x - c.x * share, y: at.y - c.y * share, share };
  }
  /** What is at a spot of the window. */
  private under(spot: Spot, look = this.now): Spot {
    const v = this.view(look);
    return { x: v.x + spot.x * v.share, y: v.y + spot.y * v.share };
  }

  /** The look with this share and `under` at `spot`, or the nearest one with enough of the board in it. */
  private look(share: number, under: Spot, spot: Spot, soft = false): Look {
    const c = this.centre;
    const { x0, y0, x1, y1 } = this.free;
    const board = this.board.map((p) => this.seen(p));
    // All of the picture cannot be shifted, and hardly less than that only a little.
    const loose = Math.min(1, (1 - share) * 4);
    const along = (v: number, all: number[], middle: number, span: number) => {
      const [low, high] = [Math.min(...all), Math.max(...all)];
      const [a, b] = [Math.min(low + HOLD * span * share, (low + high) / 2), Math.max(high - HOLD * span * share, (low + high) / 2)];
      const ends = [lerp(middle, a, loose), lerp(middle, b, loose)].sort((p, q) => p - q);
      return soft ? give(v, ends[0], ends[1], 0.12 * span * share) : clamp(v, ends[0], ends[1]);
    };
    const x = along(under.x + (c.x - spot.x) * share, board.map((p) => p.x), c.x, x1 - x0);
    const y = along(under.y + (c.y - spot.y) * share, board.map((p) => p.y), c.y, y1 - y0);
    return { share, mid: this.ground({ x, y }) };
  }

  // ---- what brings one closer ----

  private begin() {
    if (this.now.share === 1 && !this.to) this.now.mid = this.ground(this.centre);
  }

  /** Two fingers have come down. */
  hold(a: Spot, b: Spot) {
    this.begin();
    this.to = this.wheel = null;
    const mid = between(a, b);
    // Those that already hold it go on from where they are.
    this.pair = { share: this.now.share, apart: apart(a, b), mid, under: this.under(mid), rests: !this.pair };
  }
  /** They have moved, and the ground goes with them. */
  pull(a: Spot, b: Spot) {
    let { pair } = this;
    if (!pair) return;
    const mid = between(a, b);
    if (pair.rests) {
      if (Math.abs(Math.log(apart(a, b) / pair.apart)) < RESTS.apart && Math.hypot(mid.x - pair.mid.x, mid.y - pair.mid.y) < RESTS.px) return;
      // From here on, or it would leap by as much as they have gone without being followed.
      pair = this.pair = { ...pair, apart: apart(a, b), mid, under: this.under(mid), rests: false };
    }
    const share = give(Math.log((pair.share * pair.apart) / apart(a, b)), Math.log(this.least), 0, 0.25);
    this.now = this.look(Math.min(1, Math.exp(share)), pair.under, mid, true);
  }
  /** They are gone. What went too far comes back. */
  let() {
    if (!this.pair) return;
    this.pair = null;
    const { share } = this.now;
    if (share > NEARLY) return this.whole();
    this.to = this.look(Math.max(share, this.least), this.under(this.centre), this.centre);
  }

  /** So many times closer to what is at `spot`, or farther away if that is less than 1. */
  by(times: number, spot: Spot) {
    this.begin();
    const from = this.to ?? this.now;
    const share = clamp(from.share / times, this.least, 1);
    if (share > NEARLY && times < 1) return this.whole();
    // Read again at every turn, it would slip a little further each time a limit is near.
    if (this.wheel?.spot.x !== spot.x || this.wheel.spot.y !== spot.y) this.wheel = { spot, under: this.under(spot, from) };
    this.to = this.look(share, this.wheel.under, spot);
  }

  /** Back to the whole board. */
  whole(atOnce = false) {
    this.pair = this.wheel = null;
    if (atOnce) this.now.share = 1;
    this.to = this.now.share < 1 ? { share: 1, mid: this.ground(this.centre) } : null;
  }

  /** Whether nothing lies over any of these spots on the ground, now or when it has come to rest. */
  sees(points: THREE.Vector3[]) {
    const { x0, y0, x1, y1 } = this.free;
    const { w, h } = this.corner;
    const v = this.view(this.to ?? this.now);
    return points.every((p) => {
      const at = this.seen(p);
      const [x, y] = [(at.x - v.x) / v.share, (at.y - v.y) / v.share];
      return x > x0 && x < x1 && y > y0 && y < y1 && (x < x1 - w || y < y1 - h);
    });
  }

  /** Glides on, or is there with `atOnce`. True as long as it moves. */
  update(dt: number, atOnce = false): boolean {
    const { now, to } = this;
    if (!to) return false;
    const k = 1 - Math.exp(-dt * (to.share === 1 ? HOME : PACE));
    // In step with each other, so that what the pointer is on does not move meanwhile.
    const [a, b] = [this.seen(now.mid), this.seen(to.mid)];
    if (atOnce || (Math.abs(now.share - to.share) < 0.002 && Math.hypot(a.x - b.x, a.y - b.y) < 0.4)) {
      this.now = to;
      this.to = null;
    } else this.now = { share: lerp(now.share, to.share, k), mid: this.ground({ x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k) }) };
    return true;
  }
}
