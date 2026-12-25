import * as THREE from 'three';
import { audio } from '../audio';
import type { Side } from '../engine/engine';
import type { Dust } from './dust';
import type { Environment } from './env';
import { type Layout, rand, type Spot } from './layout';
import { Thread, threadTexture } from './thread';
import { inCubic, inOut, inOutSine, outCubic, outSine, type Timeline } from './timeline';
import type { Piece, PieceSet } from './types';

/** Where every stone is. Everything the stage shows can be rebuilt from this. */
export interface BoardState {
  /** 0 empty, 1 and 2 live stones, 3 and 4 dead stones of the first and second player */
  cells: ArrayLike<number>;
  hand: [number, number];
  /** stones of each side that have left the board */
  lost: [number, number];
}

export type StageEvent =
  | { t: 'place'; side: Side; to: number }
  | { t: 'move'; from: number; to: number }
  /** a shape was completed by the stone on `by` */
  | { t: 'form'; cells: number[]; by: number; big: boolean }
  /** killed, but it stays on the board until placing ends */
  | { t: 'bury'; at: number }
  /** and it is a live one again after all */
  | { t: 'wake'; at: number }
  /** taken off the board */
  | { t: 'take'; at: number[] }
  /** taken off the board, and back in the hand of its own side */
  | { t: 'back'; at: number[] };

/** What a stone in the hand does: rise a little where it lies, hang above a point, or go with the pointer. */
export type Hold = 'rise' | { above: number } | { snap: number | null };

/** Where the pointer touches the ground, null while it is somewhere else, and whether it is a finger, which hides what is under it. */
export interface Pointer {
  ground: THREE.Vector3 | null;
  finger: boolean;
}

type Where = { k: 'hand' | 'lost' | 'board'; i: number };
interface Body {
  mesh: Piece;
  side: Side;
  where: Where;
  yaw: number;
  dead: boolean;
  /** how much dust lies on it at this moment */
  dusty: number;
  /** the number of what it is doing, or has done last */
  doing: number;
}
interface Held {
  body: Body;
  hold: Hold;
  lean: THREE.Vector2;
}

/** How a stone is seen at some moment. */
type Look = Spot & { size: number; dust: number };

const UP = new THREE.Vector3(0, 1, 0);
/** The size of a stone that is not there yet, or no longer. With none at all it would have no shape either. */
const SPECK = 1e-3;
/** How much dust lies on a dead stone. */
const CAKED = 0.8;
/** How far a stone sways in the hand, in sizes of a stone: about a pixel. */
const SWAY = 0.006;

/** The stones of both sides, in the heaps, on the board, in the hand and in the air, and the threads that tie them together. */
export class Stones {
  /** the one in the hand */
  held: Held | null = null;
  /** Loudness of everything on the board; the game behind the title is only just audible. */
  loud = 1;
  private bodies: Body[] = [];
  /** those that are not needed any more, until they are out of sight */
  private leaving: Body[] = [];
  /** resolves when the last of them is */
  gone: Promise<void> = Promise.resolve();
  private threads: Thread[] = [];
  /** when the last of them is pulled tight */
  private tight = 0;

  constructor(
    private scene: THREE.Scene,
    private time: Timeline,
    private layout: Layout,
    private dust: Dust,
    private env: Environment,
    /** what they look like */
    public set: PieceSet,
  ) {}

  /** They are drawn together, for there are many. */
  many = false;

  /** Gives every stone the shape of other pieces, or of the same ones at another quality, or draws them in the other way. */
  dress(set: PieceSet, many: boolean) {
    for (const b of [...this.leaving]) this.remove(b);
    const old = { set: this.set, meshes: this.bodies.map((b) => b.mesh) };
    if (this.many) this.scene.remove(old.set.crowd.group);
    // Some may be there that were only to try it out.
    if (many) {
      set.crowd.drop();
      this.scene.add(set.crowd.group);
    }
    Object.assign(this, { set, many });
    for (const b of this.bodies) {
      const { position, quaternion, scale } = b.mesh;
      const m = this.make(b.side, b.mesh.userData.seed);
      m.position.copy(position);
      m.quaternion.copy(quaternion);
      m.scale.copy(scale);
      b.mesh = m;
      if (b.dusty) this.powder(b, b.dusty);
    }
    this.scene.remove(...old.meshes);
    if (old.set !== set) old.set.dispose();
    else for (const m of old.meshes) set.drop(m);
    if (!many && old.set === set) set.crowd.drop();
  }

  private remove(b: Body) {
    b.doing = ++this.told;
    this.leaving = this.leaving.filter((x) => x !== b);
    this.scene.remove(b.mesh);
    (this.many ? this.set.crowd : this.set).drop(b.mesh);
  }

  private make(side: Side, seed: number) {
    if (this.many) return this.set.crowd.make(side, seed);
    const m = this.set.make(side, seed);
    this.scene.add(m);
    return m;
  }

  /** The dust on dead stones has the colour of the place. */
  soil() {
    for (const b of this.bodies) if (b.dusty) this.powder(b, b.dusty);
  }
  private powder(b: Body, dust: number) {
    b.dusty = dust;
    b.mesh.userData.dust(dust, this.env.look.dust);
  }

  private seen({ mesh, dusty }: Body): Look {
    return { pos: mesh.position.clone(), rot: mesh.quaternion.clone(), size: mesh.scale.x, dust: dusty };
  }

  private put(b: Body, s = this.rest(b)) {
    b.mesh.position.copy(s.pos);
    b.mesh.quaternion.copy(s.rot);
    b.mesh.scale.setScalar(s.size);
    this.powder(b, s.dust);
  }

  /** how much stones have been told to do */
  private told = 0;
  /**
   * Moves a stone. It does one thing at a time: once it begins with this, nothing that it was told before moves it any
   * more. A hand that is fast takes a stone away again before it has come to rest.
   */
  private act(b: Body, delay: number, seconds: number, update: (k: number) => void, o: { start?: () => void; end?: () => void } = {}) {
    const n = ++this.told;
    this.time.add(delay, seconds, (k) => b.doing === n && update(k), {
      start: () => {
        if (b.doing > n) return;
        b.doing = n;
        o.start?.();
      },
      end: () => b.doing === n && o.end?.(),
    });
  }

  /** The stones of a side in one of its heaps, the lowest first. */
  private heap(side: Side, k: Where['k']) {
    return this.bodies.filter((b) => b.side === side && b.where.k === k).sort((a, b) => a.where.i - b.where.i);
  }

  /** Where and how a stone lies when nothing is happening to it. Whoever asks for many of one heap can bring the `heap`. */
  private rest(b: Body, heap?: Body[]): Look {
    const { k, i } = b.where;
    const { pitch, size } = this.layout;
    const dust = b.dead ? CAKED : 0;
    if (k === 'board') {
      const pos = this.layout.point(i);
      const r = rand(i * 13 + b.side + 3);
      pos.x += (r() - 0.5) * 0.07 * pitch;
      pos.z += (r() - 0.5) * 0.07 * pitch;
      if (b.dead) pos.y = -b.mesh.userData.height * 0.42 * size;
      const rot = new THREE.Quaternion().setFromAxisAngle(UP, b.yaw);
      if (b.dead) rot.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0.4).normalize(), 0.22));
      return { pos, rot, size, dust };
    }
    const holder = (k === 'hand' ? b.side : 1 - b.side) as Side;
    const below = (heap ?? this.heap(b.side, k)).filter((x) => x.where.i <= i);
    return { ...this.layout.spot(holder, k === 'lost', this.set.id, below.map((x) => x.mesh)), size, dust };
  }

  /** Ends all that is going on, but leaves whatever is in the air where it is seen at this moment. Says which stones these are. */
  private halt(): Set<Body> {
    const all = this.bodies.map((b) => ({ b, ...this.seen(b) }));
    this.time.finish();
    const air = all.filter(({ b, pos }) => pos.distanceTo(b.mesh.position) > 0.01);
    for (const { b, ...look } of air) this.put(b, look);
    return new Set(air.map(({ b }) => b));
  }

  /** Every stone goes where it should lie now, gliding there over `seconds`. One in the air turns off where it is. */
  tidy(seconds = 0, air = this.halt()) {
    const { size, board } = this.layout;
    const heaps = new Map(([0, 1] as Side[]).flatMap((s) => (['hand', 'lost'] as const).map((k) => [k + s, this.heap(s, k)] as const)));
    for (const b of this.bodies) {
      if (this.held?.body === b) continue;
      const heap = heaps.get(b.where.k + b.side);
      const a = this.seen(b);
      const z = this.rest(b, heap);
      const d = a.pos.distanceTo(z.pos);
      if (!seconds || (d < 0.01 && a.size === size)) this.put(b, z);
      else if (a.size === SPECK) {
        // One that was not there before comes down where it belongs, the lowest of a heap first.
        this.put(b, z);
        this.fall(b, z, size, 0);
        const late = b.where.i / (heap?.length ?? board.cols * board.rows);
        this.act(b, late * 0.5 * seconds, 0.5 * seconds, (k) => this.fall(b, z, size, k), { end: () => this.put(b, z) });
      } else {
        // One in the air is under way already, and high enough.
        const [ease, up] = air.has(b) ? [outSine, a.pos.y] : [inOut, 0];
        const lift = Math.max(0, Math.min(0.9, 0.2 * size + d * 0.12) - up);
        this.act(b, 0, seconds, (k) => this.fly(b, a, z, ease(k), lift), { end: () => this.put(b, z) });
      }
    }
  }

  /** Comes into sight a little above `z`, and lies there with `k` 1. */
  private fall(b: Body, z: Spot, size: number, k: number) {
    b.mesh.position.copy(z.pos);
    b.mesh.position.y += 1.4 * size * (1 - inCubic(k));
    b.mesh.quaternion.copy(z.rot);
    b.mesh.scale.setScalar(Math.max(SPECK, size * outCubic(k)));
  }

  private count(side: Side, k: Where['k']) {
    return this.bodies.filter((b) => b.side === side && b.where.k === k).length;
  }

  private at(p: number) {
    return this.bodies.find((b) => b.where.k === 'board' && b.where.i === p);
  }

  /** Puts every stone where `s` says, gliding there over `seconds`. */
  arrange(s: BoardState, seconds = 0) {
    const air = this.halt();
    this.held = null;
    if (seconds) this.untie();
    else for (const t of this.threads.splice(0)) this.drop(t);
    const want: { side: Side; where: Where; dead: boolean }[] = [];
    for (const side of [0, 1] as Side[]) {
      for (let i = 0; i < s.hand[side]; i++) want.push({ side, where: { k: 'hand', i }, dead: false });
      for (let p = 0; p < s.cells.length; p++) {
        const c = s.cells[p];
        if (c === side + 1 || c === side + 3) want.push({ side, where: { k: 'board', i: p }, dead: c > 2 });
      }
      for (let i = 0; i < s.lost[side]; i++) want.push({ side, where: { k: 'lost', i }, dead: false });
    }
    // Stones already in the right place stay; the rest fill the gaps. The first ones go to the hand, so that its heap is
    // made of the same stones when a game goes on after a reload.
    const left = [...this.bodies].sort((a, b) => a.mesh.userData.seed - b.mesh.userData.seed);
    const next: Body[] = [];
    const open = want.filter((w) => {
      const i = left.findIndex((b) => b.side === w.side && b.where.k === w.where.k && b.where.i === w.where.i);
      if (i < 0) return true;
      const b = left.splice(i, 1)[0];
      b.dead = w.dead;
      next.push(b);
      return false;
    });
    for (const w of open) {
      const i = left.findIndex((b) => b.side === w.side);
      const b = i >= 0 ? left.splice(i, 1)[0] : this.create(w.side, next.filter((b) => b.side === w.side).length);
      b.where = w.where;
      b.dead = w.dead;
      next.push(b);
    }
    this.bodies = next;
    this.leaving = left;
    if (seconds && left.length) this.gone = this.time.wait(0.5 * seconds);
    for (const b of [...left]) {
      const a = this.seen(b);
      if (seconds) this.act(b, 0, 0.5 * seconds, (k) => this.fall(b, a, a.size, 1 - k), { end: () => this.remove(b) });
      else this.remove(b);
    }
    this.tidy(seconds, air);
  }

  private create(side: Side, i: number): Body {
    const seed = i * 2 + side + 1;
    const mesh = this.make(side, seed);
    mesh.scale.setScalar(SPECK);
    // Never along a line, where a twig would lie hidden in the furrow.
    const r = rand(seed + 40);
    const yaw = (Math.floor(r() * 4) + 0.2 + 0.6 * r()) * (Math.PI / 2);
    return { mesh, side, where: { k: 'hand', i }, yaw, dead: false, dusty: 0, doing: 0 };
  }

  private fly(b: Body, a: Look, z: Look, k: number, lift: number, spin?: THREE.Quaternion) {
    b.mesh.position.lerpVectors(a.pos, z.pos, k);
    b.mesh.position.y += Math.sin(Math.PI * k) * lift;
    b.mesh.scale.setScalar(THREE.MathUtils.lerp(a.size, z.size, k));
    if (a.dust !== z.dust) this.powder(b, THREE.MathUtils.lerp(a.dust, z.dust, k));
    b.mesh.quaternion.slerpQuaternions(a.rot, z.rot, k);
    if (spin) b.mesh.quaternion.premultiply(new THREE.Quaternion().slerp(spin, Math.sin(Math.PI * k)));
  }

  /** Plays a list of events. Resolves when the next move may begin. */
  play(events: StageEvent[]): Promise<void> {
    let t = 0;
    for (const e of events) {
      if (e.t === 'place') t = this.place(e.side, e.to, t);
      else if (e.t === 'move') t = this.move(e.from, e.to, t);
      else if (e.t === 'form') t = this.form(e.cells, e.by, e.big, t);
      else if (e.t === 'bury') t = this.bury(e.at, t);
      else if (e.t === 'wake') t = this.wake(e.at, t);
      else t = this.take(e.at, t, e.t === 'take' ? 'lost' : 'hand');
    }
    return this.time.wait(t);
  }

  private pan = (x: number) => THREE.MathUtils.clamp(x / 7, -0.8, 0.8);
  private sound(name: Parameters<typeof audio.play>[0], at: THREE.Vector3, side: Side, extra: { gain?: number; duration?: number } = {}) {
    if (!this.time.skipping) audio.play(name, { pan: this.pan(at.x), side, ...extra, gain: (extra.gain ?? 1) * this.loud });
  }

  private land(b: Body, strength: number) {
    const p = b.mesh.position;
    this.sound('place', p, b.side, { gain: 0.75 + strength * 0.25 });
    if (!this.time.skipping) this.dust.puff(p, strength, b.mesh.userData.radius * 0.8 * this.layout.size);
  }

  /** A short rock from side to side before the stone lies still at `r`. */
  private settle(b: Body, delay: number, r: Look) {
    const axis = new THREE.Vector3(Math.cos(b.yaw * 3), 0, Math.sin(b.yaw * 3));
    this.act(b, delay, 0.26, (k) => {
      const w = Math.sin(k * Math.PI * 3) * (1 - k) ** 2;
      b.mesh.position.copy(r.pos);
      b.mesh.position.y += Math.abs(w) * 0.05 * this.layout.size;
      b.mesh.quaternion.copy(r.rot).premultiply(new THREE.Quaternion().setFromAxisAngle(axis, w * 0.16));
    }, { end: () => this.put(b, r) });
  }

  private place(side: Side, to: number, t: number) {
    const inHand = this.bodies.filter((b) => b.side === side && b.where.k === 'hand');
    const held = this.held?.body.side === side && this.held.body.where.k === 'hand' ? this.held.body : null;
    const b = held ?? inHand.reduce<Body | null>((m, x) => (m && m.where.i > x.where.i ? m : x), null);
    if (!b) return t;
    // The one on top of the pile goes; if a held stone came from elsewhere, close the gap.
    const top = Math.max(...inHand.map((x) => x.where.i));
    const other = inHand.find((x) => x.where.i === top && x !== b);
    if (other) other.where = { k: 'hand', i: b.where.i };
    b.where = { k: 'board', i: to };
    const near = held && this.isOver(b, to);
    this.held = null;
    const z = this.rest(b);
    let a = this.seen(b);
    if (near) {
      this.act(b, t, 0.11, (k) => {
        b.mesh.position.lerpVectors(a.pos, z.pos, inCubic(k));
        b.mesh.position.x = THREE.MathUtils.lerp(a.pos.x, z.pos.x, outCubic(k));
        b.mesh.position.z = THREE.MathUtils.lerp(a.pos.z, z.pos.z, outCubic(k));
        b.mesh.quaternion.slerpQuaternions(a.rot, z.rot, k);
      }, { start: () => (a = this.seen(b)), end: () => this.land(b, 1) });
      this.settle(b, t + 0.11, z);
      return t + 0.24;
    }
    const d = a.pos.distanceTo(z.pos);
    const seconds = 0.3 + d * 0.022;
    const spin = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(z.pos.z - a.pos.z, 0, a.pos.x - z.pos.x).normalize(), 0.9);
    this.act(b, t, seconds, (k) => this.fly(b, a, z, inOutSine(k) * 0.35 + k * 0.65, 0.75 * this.layout.size + d * 0.1, spin), {
      start: () => {
        a = this.seen(b);
        this.sound('lift', a.pos, side);
      },
      end: () => this.land(b, 1),
    });
    this.settle(b, t + seconds, z);
    return t + seconds + 0.12;
  }

  private isOver(b: Body, p: number) {
    const [at, to] = [b.mesh.position, this.layout.point(p)];
    return Math.hypot(at.x - to.x, at.z - to.z) < 0.75 * this.layout.pitch;
  }

  private move(from: number, to: number, t: number) {
    const b = this.at(from);
    if (!b) return t;
    const held = this.held?.body === b;
    const close = held && this.isOver(b, to);
    this.held = null;
    b.where = { k: 'board', i: to };
    const z = this.rest(b);
    let a = this.seen(b);
    const start = () => (a = this.seen(b));
    if (close) {
      this.act(b, t, 0.11, (k) => {
        b.mesh.position.lerpVectors(a.pos, z.pos, inCubic(k));
        b.mesh.quaternion.slerpQuaternions(a.rot, z.rot, k);
      }, { start, end: () => this.land(b, 0.85) });
      this.settle(b, t + 0.11, z);
      return t + 0.22;
    }
    const d = Math.hypot(a.pos.x - z.pos.x, a.pos.z - z.pos.z);
    const seconds = 0.2 + Math.sqrt(d) * 0.17;
    // Pushed along the line with a finger, barely off the ground.
    const lean = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(z.pos.z - a.pos.z, 0, a.pos.x - z.pos.x).normalize(), -0.12);
    this.act(b, t, seconds, (k) => {
      const e = inOut(k);
      this.fly(b, a, z, e, 0.05 * this.layout.size, lean);
      if (!this.time.skipping) this.dust.trail(b.mesh.position, 0.7);
    }, { start: () => { start(); this.sound('slide', a.pos, b.side, { duration: seconds }); }, end: () => this.land(b, 0.6) });
    this.settle(b, t + seconds, z);
    return t + seconds + 0.1;
  }

  private form(cells: number[], by: number, big: boolean, t: number) {
    const th = new Thread(cells.map((p) => this.layout.point(p)), this.layout.point(by), threadTexture(), this.layout.pitch);
    this.scene.add(th.mesh);
    this.threads.push(th);
    const end = t + th.tie(this.time, t, () => this.sound(big ? 'line' : 'form', this.layout.point(by), 0));
    this.tight = this.time.now + end;
    return end;
  }

  /** Lets go of every thread on the ground, `delay` seconds after the last of them is pulled tight. */
  untie(delay = 0) {
    const wait = Math.max(0, this.tight - this.time.now) + delay;
    for (const th of this.threads.splice(0)) th.untie(this.time, wait, () => this.drop(th));
  }
  private drop(th: Thread) {
    this.scene.remove(th.mesh);
    th.dispose();
  }

  private bury(p: number, t: number) {
    const b = this.at(p);
    if (!b) return t;
    let a = this.seen(b);
    b.dead = true;
    const { size } = this.layout;
    const z = this.rest(b);
    this.act(b, t, 0.22, (k) => {
      b.mesh.position.lerpVectors(a.pos, z.pos, inCubic(k));
      b.mesh.position.x += Math.sin(k * 40) * 0.012 * size * (1 - k);
      b.mesh.quaternion.slerpQuaternions(a.rot, z.rot, k);
      this.powder(b, THREE.MathUtils.lerp(a.dust, z.dust, outCubic(k)));
    }, {
      start: () => {
        a = this.seen(b);
        this.sound('bury', a.pos, b.side);
      },
      end: () => {
        if (!this.time.skipping) this.dust.puff(z.pos, 0.8, 0.3 * size);
      },
    });
    return t + 0.3;
  }

  private wake(p: number, t: number) {
    const b = this.at(p);
    if (!b) return t;
    let a = this.seen(b);
    b.dead = false;
    const { size } = this.layout;
    const z = this.rest(b);
    this.act(b, t, 0.26, (k) => this.fly(b, a, z, inOutSine(k), 0.24 * size), {
      start: () => {
        a = this.seen(b);
        this.sound('pinch', a.pos, b.side);
        if (!this.time.skipping) this.dust.puff(a.pos, 0.5, 0.22 * size);
      },
      end: () => this.land(b, 0.6),
    });
    this.settle(b, t + 0.26, z);
    return t + 0.36;
  }

  private take(points: number[], t: number, to: 'lost' | 'hand') {
    const { size } = this.layout;
    let end = t;
    points.forEach((p, i) => {
      const b = this.at(p);
      if (!b) return;
      if (this.held?.body === b) this.held = null;
      b.where = { k: to, i: this.count(b.side, to) };
      const wasDead = b.dead;
      b.dead = false;
      const z = this.rest(b);
      let a = this.seen(b);
      const s = t + i * 0.07;
      const d = Math.hypot(z.pos.x - this.layout.point(p).x, z.pos.z - this.layout.point(p).z);
      const seconds = 0.38 + d * 0.028;
      const spin = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0.3, 0.5).normalize(), 1.4);
      this.act(b, s, 0.1, (k) => (b.mesh.position.y = a.pos.y + outCubic(k) * 0.16 * size), {
        start: () => {
          a = this.seen(b);
          this.sound('pinch', a.pos, b.side, { gain: i ? 0.6 : 1 });
          if (wasDead && !this.time.skipping) this.dust.puff(a.pos, 0.5, 0.22 * size);
        },
        end: () => (a.pos.y += 0.16 * size),
      });
      this.act(b, s + 0.1, seconds, (k) => {
        this.fly(b, a, z, inOutSine(k) * 0.5 + k * 0.5, 0.9 * size + d * 0.06, spin);
      }, { end: () => { this.put(b, z); this.sound('toss', z.pos, b.side, { gain: i ? 0.6 : 1 }); } });
      // Where one goes back, another may come down in its place as soon as it is out of the way.
      end = Math.max(end, s + 0.1 + (to === 'hand' ? 0 : seconds * 0.7));
    });
    return end;
  }

  /** Picks up a stone, from the pile or the board. */
  carry(from: { side: Side } | { point: number }, hold: Hold) {
    const b = 'side' in from
      ? this.bodies.filter((x) => x.side === from.side && x.where.k === 'hand').reduce<Body | null>((m, x) => (m && m.where.i > x.where.i ? m : x), null)
      : this.at(from.point);
    if (!b) return;
    if (this.held?.body === b) {
      this.held.hold = hold;
      return;
    }
    this.putBack();
    this.sound('lift', b.mesh.position, b.side);
    // It may still have been on its way somewhere.
    b.doing = ++this.told;
    this.held = { body: b, hold, lean: new THREE.Vector2() };
  }

  /** Where the hand wants the stone to be. */
  private reach({ body, hold }: Held, { ground, finger }: Pointer) {
    const { pitch, size } = this.layout;
    if (hold === 'rise') {
      const at = this.rest(body).pos;
      at.y += 0.34 * size;
      return at;
    }
    let at: THREE.Vector3;
    if ('above' in hold) at = this.layout.point(hold.above);
    else {
      if (!ground) return body.mesh.position.clone();
      at = ground.clone();
      if (hold.snap !== null) {
        // Drawn towards the point it would land on, the more so the closer it is.
        const to = this.layout.point(hold.snap);
        at.sub(to).multiplyScalar(Math.min(1, Math.hypot(at.x, at.z) / (0.5 * pitch))).add(to);
      }
    }
    // Clear of every stone it passes over. Under a finger it hangs higher, to be seen.
    at.y = (finger ? 0.8 : 0.42) * size;
    for (const b of this.bodies) {
      // One that is only just coming is not in the way yet.
      if (b === body || b.mesh.scale.x < 0.99 * size) continue;
      const p = b.mesh.position;
      const over = 1 - THREE.MathUtils.smoothstep(Math.hypot(p.x - at.x, p.z - at.z), 0.45 * pitch, 0.95 * pitch);
      if (over > 0) at.y = Math.max(at.y, 0.42 * size + (p.y + b.mesh.userData.height * 0.9 * size) * over);
    }
    return at;
  }

  /**
   * The stone in the hand goes after the pointer. True as long as it is on its way.
   * No hand is quite steady: it sways a little with the `clock`, if there is one. That much is seen
   * just as well in the frames that are drawn for the leaves, and does not ask for more of them.
   */
  follow(dt: number, pointer: Pointer, clock: number | null): boolean {
    if (!this.held) return false;
    const { body, lean } = this.held;
    const p = body.mesh.position;
    const to = this.reach(this.held, pointer);
    const k = 1 - Math.exp(-dt * 18);
    // It lags behind the hand a little and leans into the movement.
    const pull = new THREE.Vector2(to.x - p.x, to.z - p.z).multiplyScalar(0.55);
    lean.lerp(pull.clampLength(0, 0.4), k);
    const sway = clock === null ? 0 : SWAY * this.layout.size;
    const grown = body.mesh.scale.x / this.layout.size;
    const dust = body.dead ? CAKED : 0;
    const moving = p.distanceTo(to) > 0.004 + sway || lean.length() > 0.004 || Math.abs(grown - 1) > 0.004 || body.dusty !== dust;
    if (clock !== null) to.y += Math.sin(clock * 2.6) * sway;
    p.lerp(to, k);
    body.mesh.scale.setScalar(THREE.MathUtils.lerp(grown, 1, k) * this.layout.size);
    if (body.dusty !== dust) this.powder(body, Math.abs(body.dusty - dust) < 0.01 ? dust : THREE.MathUtils.lerp(body.dusty, dust, k));
    const angle = lean.length();
    const turn = new THREE.Quaternion().setFromAxisAngle(UP, body.yaw);
    if (angle > 1e-3) turn.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(lean.y / angle, 0, -lean.x / angle), angle));
    // In a heap it may have lain on its side.
    body.mesh.quaternion.slerp(turn, k);
    return moving;
  }

  /** The points of the board where it does not look like this. */
  unlike(cells: ArrayLike<number>): number[] {
    const now = new Map(this.bodies.filter((b) => b.where.k === 'board').map((b) => [b.where.i, b.side + (b.dead ? 3 : 1)]));
    return Array.from(cells, (_, p) => p).filter((p) => (now.get(p) ?? 0) !== cells[p]);
  }

  /** Puts a carried stone back where it came from. */
  putBack() {
    const b = this.held?.body;
    if (!b) return;
    this.held = null;
    const a = this.seen(b);
    const z = this.rest(b);
    const d = a.pos.distanceTo(z.pos);
    this.act(b, 0, 0.16 + d * 0.04, (k) => this.fly(b, a, z, inOutSine(k), d * 0.05), { end: () => this.put(b, z) });
  }

  /** Whether it is in its place, though it may tremble there. In the hand and in the air it can neither shiver nor hop. */
  private lies(b: Body, { pos }: Spot) {
    return this.held?.body !== b && b.mesh.position.distanceTo(pos) < 0.2 * this.layout.size;
  }

  /** The stone shivers: this cannot be done. */
  refuse(p: number) {
    const b = this.at(p);
    audio.play('refuse', { pan: this.pan(this.layout.point(Math.max(p, 0)).x) });
    if (!b) return;
    const r = this.rest(b);
    if (!this.lies(b, r)) return;
    this.act(b, 0, 0.3, (k) => {
      b.mesh.position.copy(r.pos);
      b.mesh.position.x += Math.sin(k * Math.PI * 6) * 0.045 * this.layout.size * (1 - k);
    }, { end: () => this.put(b, r) });
  }

  /** Stones hop one after the other, to show that they belong together. */
  hop(points: number[]) {
    for (const [i, p] of points.entries()) {
      const b = this.at(p);
      if (!b) continue;
      const r = this.rest(b);
      if (!this.lies(b, r)) continue;
      this.act(b, i * 0.035, 0.34, (k) => {
        b.mesh.position.copy(r.pos);
        b.mesh.position.y += Math.sin(Math.PI * k) * 0.16 * this.layout.size;
      }, { end: () => this.put(b, r) });
    }
  }
}
