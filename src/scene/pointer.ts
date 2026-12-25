import * as THREE from 'three';
import type { Closer } from './closer';
import { Fingers } from './fingers';
import type { Layout } from './layout';
import { type Loupe, NEEDED, type Spot } from './loupe';

/** What the pointer does on the ground. Points are -1 when it is not near one. */
export interface StageInput {
  /** the mouse is over another point, or has come or gone; never called for touch */
  hover(p: number): void;
  press(p: number, touch: boolean): void;
  /** the pointer is held down and is over another point now */
  drag(p: number): void;
  /** `sure` is false for a tap that was over before anybody could see which of the points under the finger it would be.
   *  Says whether another tap has to mean it. */
  release(p: number, sure: boolean): boolean;
  /**
   * Nothing was meant by it after all: a second finger came down, or the system took the first one away. With `back`, a
   * stone that was in the hand before is still there.
   */
  cancel(back: boolean): void;
  /** How strongly this point draws a finger that lies between two: 0 where nothing can be done at the moment, else about 1. */
  pull(p: number): number;
}

/** What it has to know of the stage. */
export interface Sight {
  canvas: HTMLCanvasElement;
  camera: THREE.PerspectiveCamera;
  layout: Layout;
  closer: Closer;
  loupe: Loupe;
  /** of the window, in CSS pixels */
  size(): { w: number; h: number };
  /** There is a board on the ground. */
  board(): boolean;
  /** Its lines are closer together than usual, for there are more than eight. */
  close(): boolean;
  /** Has so many frames drawn, even if nothing seems to move. */
  wake(frames: number): void;
}

const UP = new THREE.Vector3(0, 1, 0);
const away = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.y - b.y);

/** So far off the mark a finger may be, in CSS pixels, and so far apart two taps on the same place. */
const [BLUR, AGAIN] = [11, 6];
/** It takes so many ms to see through the magnifying glass where a finger is, and nobody has seen it when a second tap comes so soon. */
const [LOOKS, TWICE] = [550, 700];
/** Where lines are so close together, in CSS pixels, that every few taps would hit the wrong point, a tap only aims. */
const AIMS = 32;
/** In the last ms before it is lifted it only rolls, if it goes no farther than so many pixels. */
const ROLLS = { ms: 90, px: 10 };
/** So close to the side of the window, in CSS pixels, lies the thumb of the hand that holds it. */
const RIM = 16;

/** Follows the mouse, a pen or a finger over the ground, finds out which point it is at, and says when it means it. */
export class Pointer {
  input: StageInput = { hover() {}, press() {}, drag() {}, release: () => false, cancel() {}, pull: () => 0 };
  /** the point it is at */
  hovered = -1;
  /** What it has just done happened where somebody was looking. */
  own = false;
  /** how far apart lines were where it last needed help */
  apart = NEEDED;
  /** where the mouse is in the window, from -1 to 1 each way */
  readonly mouse = new THREE.Vector2();
  /** where it touches the ground, or null while it is somewhere else */
  private ground: THREE.Vector3 | null = null;
  private finger = false;
  private pressed: number | null = null;
  /** where it is in the window */
  private spot: Spot = { x: 0, y: 0 };
  /** the last tap that was over too soon to be sure, and until when another one belongs to it */
  private tap: { p: number; at: Spot; until: number } | null = null;
  /** the point over which a stone hangs until another tap means it */
  private aimed: number | null = null;
  /** What is seen through the glass, if the finger is on that. */
  private through: ((s: Spot) => Spot) | null = null;
  private fingers!: Fingers;
  /** The picture has moved under a pointer that has not. */
  shifted = () => {};

  constructor(private s: Sight) {
    this.listen();
  }

  /** It holds something down, or two fingers hold the picture. */
  get down() {
    return this.pressed !== null || this.fingers.busy;
  }
  /** Whether it is on the ground around the board, where nothing is in the way. */
  get near() {
    const { ground } = this;
    const c = this.s.layout.clear();
    return !!ground && Math.abs(ground.x) < c.x && Math.abs(ground.z) < c.z;
  }
  /** Where the stone in the hand belongs. A finger hides it, unless the glass shows it. */
  get at() {
    return { ground: this.ground, finger: this.finger && !this.s.loupe.shown && !this.tap };
  }

  /** Follows the pointer over the ground and returns the board point it is at, or -1. */
  private pick(e: PointerEvent) {
    const r = this.s.canvas.getBoundingClientRect();
    this.spot = { x: e.clientX - r.left, y: e.clientY - r.top };
    const at = this.through?.(this.spot) ?? this.spot;
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((at.x / r.width) * 2 - 1, 1 - (at.y / r.height) * 2), this.s.camera);
    const { pitch, size } = this.s.layout;
    // Aim at the middle of the stones rather than the ground beneath them.
    this.ground = ray.ray.intersectPlane(new THREE.Plane(UP, -0.1 * size), new THREE.Vector3());
    this.finger = e.pointerType !== 'mouse';
    if (!this.ground) return -1;
    const { x, z } = this.ground;
    if (!this.finger) return this.s.layout.nearest(x, z, 0.52 * pitch);
    // A finger is as thick where lines are close together. It may come down farther outside of these.
    if (!this.s.close()) return this.s.layout.nearest(x, z, 0.62);
    const gap = this.gap(x, z) * (this.through ? 2 : 1);
    // Two quick taps are one thing, and the second need not be aimed as well.
    if (this.tap && away(this.tap.at, this.spot) < (e.timeStamp < this.tap.until ? 1.5 * gap : AGAIN)) return this.tap.p;
    return this.s.layout.meant(x, z, Math.max(0.62 * pitch, 0.5), Math.min(0.45, BLUR / gap), this.hovered, (p) => this.input.pull(p));
  }

  /** How far apart lines are on the screen round a spot on the ground, in CSS pixels. */
  private gap(x: number, z: number) {
    const { w, h } = this.s.size();
    const half = this.s.layout.pitch / 2;
    const seen = (dx: number, dz: number) => new THREE.Vector3(x + dx, 0, z + dz).project(this.s.camera).multiply(new THREE.Vector3(w / 2, h / 2, 0));
    return Math.min(seen(-half, 0).distanceTo(seen(half, 0)), seen(0, -half).distanceTo(seen(0, half)));
  }

  /** How close lines are for a finger. One number for the whole board: nobody would understand why its far half asks for more care than the near one. */
  private get tight() {
    return this.s.close() && this.finger ? this.gap(0, 0) : Infinity;
  }

  /** Holds the magnifying glass over a finger that covers more than one point, and over a stone that waits for another tap. */
  private magnify() {
    const { ground, pressed, hovered } = this;
    const { loupe } = this.s;
    const { w } = this.s.size();
    const needed = pressed !== null && hovered >= 0 && this.tight < NEEDED;
    if (needed) this.apart = this.gap(ground!.x, ground!.z);
    if (needed && !this.through) loupe.follow(this.spot, w);
    else loupe.follow(this.hanging, w, false);
    if (needed || loupe.shown) this.s.wake(3);
  }

  /** Where the glass belongs because of a stone that waits for another tap. */
  private get hanging(): Spot | null {
    return this.aimed === null || this.tight >= NEEDED ? null : this.where(this.aimed);
  }

  /** Where a point of the board is in the window. */
  private where(p: number): Spot {
    const v = this.s.layout.point(p).project(this.s.camera);
    return { x: ((v.x + 1) / 2) * this.s.size().w, y: ((1 - v.y) / 2) * this.s.size().h };
  }

  /** Two fingers that hold the picture take it along. Once for every picture. */
  pull() {
    this.fingers.pull();
  }

  /** The window may be turned while a stone hangs over the board. */
  follow() {
    if (this.aimed !== null) this.s.loupe.follow(this.hanging, this.s.size().w, false);
  }

  /** A tap where lines are close together has only aimed at this point. The glass shows it until another one means it, or null lets go of it. */
  aim(p: number | null) {
    this.aimed = p;
    if (p === null) this.tap = null;
    this.magnify();
  }

  private listen() {
    const c = this.s.canvas;
    c.style.touchAction = 'none';
    let wasNear = false;
    /** where the finger has been since it came down */
    let trail: { p: number; at: Spot; ms: number }[] = [];
    const seen = (e: PointerEvent) => {
      const p = this.pick(e);
      trail.push({ p, at: this.spot, ms: e.timeStamp });
      return p;
    };
    const drag = (e: PointerEvent) => {
      const p = seen(e);
      if (p !== this.hovered) this.input.drag((this.hovered = p));
      this.magnify();
    };
    let mouse: PointerEvent | null = null;
    const hover = (e: PointerEvent) => {
      const p = e.target === c ? this.pick(e) : -1;
      if (e.target !== c) this.ground = null;
      if (p === this.hovered && this.near === wasNear) return;
      wasNear = this.near;
      this.input.hover((this.hovered = p));
    };
    this.shifted = () => void (mouse && this.pressed === null && hover(mouse));
    window.addEventListener('pointermove', (e) => {
      if (this.fingers.knows(e.pointerId)) this.fingers.move(e);
      else if (this.pressed === e.pointerId) drag(e);
      if (e.pointerType !== 'mouse') return;
      this.mouse.set((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1);
      mouse = e;
      if (this.pressed === null) hover(e);
    });
    document.documentElement.addEventListener('pointerleave', (e) => {
      // A finger leaves whenever it is lifted. What it has aimed at stays.
      if (this.pressed !== null || (this.aimed !== null && e.pointerType !== 'mouse')) return;
      mouse = null;
      this.ground = null;
      wasNear = false;
      this.input.hover((this.hovered = -1));
    });
    const lift = () => {
      this.pressed = null;
      this.through = null;
      this.magnify();
      if (this.finger) {
        this.hovered = -1;
        this.ground = null;
      }
    };
    const cancel = (back = false) => {
      this.input.cancel(back);
      lift();
    };
    /** a spot of the window as one of the canvas */
    const here = ({ x, y }: Spot): Spot => {
      const { left, top } = c.getBoundingClientRect();
      return { x: x - left, y: y - top };
    };
    const press = (e: PointerEvent) => {
      this.pressed = e.pointerId;
      if (this.aimed !== null) this.through = this.s.loupe.through(here({ x: e.clientX, y: e.clientY }));
      if (this.tap && e.timeStamp < this.tap.until) this.tap.until = e.timeStamp + LOOKS;
      trail = [];
      this.input.press((this.hovered = seen(e)), e.pointerType !== 'mouse');
      this.magnify();
    };
    /** Whether the finger may be the thumb that holds the phone: it lies still beside the board, at the side of the window. On a narrow one it reaches the outermost lines from there. */
    const holds = () => {
      const { ground, spot } = this;
      const { board, pitch } = this.s.layout;
      const beside = !!ground && Math.abs(ground.x) > ((board.cols - 1) / 2) * pitch;
      return beside && Math.min(spot.x, this.s.size().w - spot.x) < RIM && away(trail[0].at, spot) < ROLLS.px;
    };
    const release = (e: PointerEvent) => {
      let p = this.pick(e);
      const long = e.timeStamp - trail[0].ms > LOOKS;
      if (long && e.pointerType === 'touch' && holds()) return cancel(true);
      const before = trail.filter((s) => s.ms <= e.timeStamp - ROLLS.ms).pop();
      if (this.s.close() && this.finger && before && away(before.at, this.spot) < ROLLS.px) p = before.p;
      // Neither the point of a pen nor that of a mouse hides anything. What was still moving under a finger is not sure.
      const sure = e.pointerType !== 'touch' || p < 0 || (this.tight > AIMS && !this.s.closer.moving) || long;
      this.own = true;
      const again = this.input.release(p, sure);
      this.own = false;
      this.tap = again && !sure ? { p, at: this.spot, until: e.timeStamp + TWICE } : null;
      lift();
    };
    this.fingers = new Fingers({
      press,
      move: drag,
      release,
      cancel: () => cancel(true),
      idle: () => this.hovered < 0 || holds(),
      hold: (a, b) => this.s.closer.hold(here(a), here(b)),
      pull: (a, b) => {
        this.s.closer.pull(here(a), here(b));
        this.s.wake(2);
      },
      let: () => this.s.closer.let(),
    });
    c.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      if (this.s.close() && this.s.board() && e.pointerType === 'touch') {
        // Nor does the hand that lies there while a pen is on the board.
        if (this.pressed !== null && !this.fingers.busy) return;
        c.setPointerCapture(e.pointerId);
        this.fingers.down(e);
        return;
      }
      if (this.pressed !== null) {
        // Two fingers on the board place no stone. A thumb that only holds the phone is no finger on the board. What was in
        // the hand before stays there.
        const { hovered } = this;
        cancel(true);
        if (hovered >= 0) return;
      }
      c.setPointerCapture(e.pointerId);
      press(e);
    });
    c.addEventListener('pointerup', (e) => {
      if (this.fingers.knows(e.pointerId)) this.fingers.up(e);
      else if (this.pressed === e.pointerId) release(e);
    });
    c.addEventListener('pointercancel', (e) => {
      if (this.fingers.knows(e.pointerId)) this.fingers.lose(e);
      else if (this.pressed === e.pointerId) cancel();
    });
    c.addEventListener(
      'wheel',
      (e) => {
        if (!this.s.close() || !this.s.board()) return;
        e.preventDefault();
        // Some wheels count lines. Two fingers that part on a trackpad come as a wheel with a key, and in small steps.
        const px = e.deltaY * (e.deltaMode ? 30 : 1) * (e.ctrlKey ? 6 : 1);
        this.s.closer.by(Math.exp(-THREE.MathUtils.clamp(px, -240, 240) * 0.0017), here({ x: e.clientX, y: e.clientY }));
        this.s.wake(2);
      },
      { passive: false },
    );
  }
}
