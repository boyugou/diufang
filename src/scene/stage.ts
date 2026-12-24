import { signal } from '@preact/signals';
import * as THREE from 'three';
import { audio } from '../audio';
import { handheld } from '../device';
import type { Side } from '../engine/engine';
import { apply, blend, fit, pose, type Insets, type Pose } from './camera';
import { Dust } from './dust';
import { Environment } from './env';
import { wordTexture } from './ground';
import { Layout, rand } from './layout';
import { Marks, type Mark } from './marks';
import { Names } from './names';
import { Beat, driverless, guess, next, type Rate, ratioOf, type Sharp, STEPS, Watch } from './pace';
import { createPieces } from './pieces';
import { shadeUniforms } from './shade';
import { Thread, threadTexture } from './thread';
import { inCubic, inOut, inOutSine, outCubic, Timeline } from './timeline';
import type { BoardSpec, Piece, PieceId, PieceSet, Quality, SceneId } from './types';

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
  /** taken off the board */
  | { t: 'take'; at: number[] };

export interface StageInput {
  /** the mouse is over another point, or has come or gone; never called for touch */
  hover(p: number): void;
  press(p: number, touch: boolean): void;
  /** the pointer is held down and is over another point now */
  drag(p: number): void;
  release(p: number): void;
  /** nothing was meant by it after all: a second finger came down, or the system took the first one away */
  cancel(): void;
}

export type View = 'home' | 'game';

/** What a stone in the hand does: rise a little where it lies, hang above a point, or go with the pointer. */
export type Hold = 'rise' | { above: number } | { snap: number | null };

export interface Picture {
  /** null finds out by itself what the machine can carry */
  quality: Quality | null;
  sharp: Sharp;
  rate: Rate;
  /** no swaying leaves, no moving camera */
  still: boolean;
}

/** What was found out about this machine on an earlier visit. */
const MEMORY = 'diufang.pace';
/** What was too slow is tried again after so many ms: the machine may have been busy with something else. */
const FORGET = 3 * 24 * 3600_000;

type Where = { k: 'hand' | 'lost' | 'board'; i: number };
interface Body {
  mesh: Piece;
  side: Side;
  where: Where;
  yaw: number;
  dead: boolean;
}

const UP = new THREE.Vector3(0, 1, 0);

/** The home page: where the camera stands, and where the title is carved in front of the board. */
const HOME = {
  wide: { from: pose(-1.75, 2.2, 12.5, -24, 27, 34), x: -1.25, z: 5.95, w: 2.95 },
  tall: { from: pose(-0.1, 3.6, 16, -14, 36, 38), x: -0.5, z: 7.3, w: 3 },
};
/** The title is drawn this much taller than wide, because it is seen from so low. */
const TALLER = 1.28;
/** Where the camera stands during a game: with the heaps beside the board, or above and below it. */
const GAME = { wide: pose(0, 0, 16, 0, 58, 28), tall: pose(0, 0, 16, 0, 66, 32) };
/** What the plaques of a game cover, and where the one in the upper left corner of a wide window ends, in the pixels of ui.css. */
const PLAQUES = { wide: { top: 40, right: 20, bottom: 138, left: 20 }, tall: { top: 83, right: 8, bottom: 197, left: 8 }, corner: 83 };

export class Stage {
  readonly canvas: HTMLCanvasElement;
  readonly time = new Timeline();
  readonly layout = new Layout();
  /** What the pointer does on the ground. Points are -1 when it is not near one. */
  input: StageInput = { hover() {}, press() {}, drag() {}, release() {}, cancel() {} };

  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(30, 1, 0.1, 220);
  private env: Environment;
  private set: PieceSet;
  private marks = new Marks();
  private names = new Names();
  private dust = new Dust();
  private threads: Thread[] = [];
  private bodies: Body[] = [];
  private held: { body: Body; hold: Hold; lean: THREE.Vector2 } | null = null;
  /** where the pointer touches the ground, or null while it is somewhere else */
  private ground: THREE.Vector3 | null = null;
  private finger = false;

  private size = { w: 1, h: 1 };
  /** the window is upright */
  private tall = false;
  private insets: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
  private view: View = 'home';
  private from: Pose = pose(0, 0, 14, 0, 60);
  private to: Pose = this.from;
  private travel = { k: 1, seconds: 1 };
  private pointer = new THREE.Vector2();
  private sway = new THREE.Vector2();
  private last = 0;
  /** ms since the last frame that was not skipped */
  private since = 0;
  private clock = 0;
  private skipped = 0;
  private hovered = -1;
  private pressed: number | null = null;
  private board: BoardSpec = { cols: 7, rows: 7, palace: false, corners: true };

  constructor(
    private host: HTMLElement,
    private o: Picture & { scene: SceneId; pieces: PieceId },
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: o.quality === 'low' ? 'default' : 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.canvas = this.renderer.domElement;
    this.canvas.className = 'ground';
    host.append(this.canvas);
    this.step = this.firstStep();
    this.env = new Environment(this.renderer, this.scene, this.camera, { quality: this.tier, still: o.still, coarse: driverless(this.chip) });
    this.set = createPieces(o.pieces, this.tier);
    this.scene.add(this.names.mesh, this.marks.mesh, this.dust.points);
    this.env.setScene(o.scene);
    this.relight();
    this.listen();
    // A canvas is empty after its size has changed, so it is painted again before anybody sees that.
    new ResizeObserver(() => {
      this.resize();
      if (!this.busy) this.draw();
    }).observe(host);
    this.canvas.addEventListener('webglcontextrestored', () => (this.awake = 3));
    this.resize();
    this.renderer.setAnimationLoop((t) => this.frame(t));
  }

  // ---- how much picture the machine can carry ----

  private step: number;
  private beat = new Beat();
  private watch = new Watch();
  /** The picture was slow while something moved, or could be finer. It is looked into when things are quiet. */
  private unsure = false;
  /** steps that were found to be too slow in this place */
  private slow = new Set<number>();
  /** seconds since anything but leaves moved */
  private quiet = 0;
  /** The tier in use, and what its last measured frame took of the time it may take: above 1 the picture stutters. */
  readonly picture = signal<{ tier: Quality; load: number }>({ tier: 'mid', load: 0 });

  get tier() {
    return STEPS[this.step].tier;
  }
  /** ms that drawing one frame may take, leaving some for everything else */
  private get budget() {
    return this.o.rate === 30 ? 24 : 11;
  }
  private get chip() {
    const gl = this.renderer.getContext();
    const known = gl.getExtension('WEBGL_debug_renderer_info');
    return String(gl.getParameter(known ? known.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  }
  private firstStep() {
    if (this.o.quality) return STEPS.findIndex((s) => s.tier === this.o.quality);
    try {
      const { chip, step, slow = [], at = 0 } = JSON.parse(localStorage.getItem(MEMORY)!);
      if (chip === this.chip && STEPS[step]) {
        if (Date.now() - at < FORGET) this.slow = new Set(slow as number[]);
        return step as number;
      }
    } catch {
      // first visit, or nothing may be stored
    }
    return guess(this.chip, navigator.hardwareConcurrency || 4, handheld());
  }

  /** Draws a few frames, waits for the graphics chip to finish each, and returns the usual time in ms. */
  private measure() {
    const gl = this.renderer.getContext();
    const pixel = new Uint8Array(4);
    const times: number[] = [];
    // The first one may still have things to prepare. Two that take far too long are enough.
    for (let i = 0; i < 5 && times.filter((t) => t > this.budget * 2.5).length < 2; i++) {
      const t = performance.now();
      this.env.update(0.016, this.clock);
      this.draw();
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      if (i) times.push(performance.now() - t);
    }
    const ms = times.sort((a, b) => a - b)[times.length > 2 ? 1 : 0];
    this.picture.value = { tier: this.tier, load: ms / this.budget };
    return ms;
  }

  /** Tries one step after the other until the picture costs no more than it may. A finer one can wait: `finer` false. */
  private async tune(finer = true) {
    for (let tries = 0; tries < 8; tries++) {
      const ms = this.measure();
      if (this.o.quality) return;
      if (ms > this.budget) this.slow.add(this.step);
      const to = next(this.step, ms, this.budget, this.slow);
      this.unsure = to < this.step && !finer;
      if (to === this.step || this.unsure) break;
      await this.go(to);
    }
    try {
      localStorage.setItem(MEMORY, JSON.stringify({ chip: this.chip, step: this.step, slow: [...this.slow], at: Date.now() }));
    } catch {
      // it will be measured again next time
    }
  }

  private async go(step: number) {
    const { tier } = STEPS[step];
    if (tier !== this.tier) {
      // What the other tier needs is built while the picture goes on.
      const set = createPieces(this.o.pieces, tier);
      await this.env.prepare(tier, [set.make(0, 1), set.make(1, 2)]);
      this.busy++;
      this.step = step;
      this.env.setQuality(tier);
      this.dress(set);
      await this.env.ready();
      this.busy--;
    }
    this.step = step;
    this.resize();
    this.draw();
  }

  /** Changes the picture while the game goes on. */
  setPicture(p: Partial<Picture>): Promise<void> {
    const { quality, still } = this.o;
    Object.assign(this.o, p);
    if (still !== this.o.still) this.env.setStill(this.o.still);
    this.resize();
    if (!this.busy) this.draw();
    if (quality === this.o.quality) return Promise.resolve();
    return this.inTurn(async () => {
      this.slow.clear();
      await this.go(this.firstStep());
      await this.tune();
    });
  }

  /** Changes that take a while are made one after the other. */
  private inTurn(job: () => Promise<void>): Promise<void> {
    return (this.turn = this.turn.then(job, job));
  }
  private turn: Promise<void> = Promise.resolve();

  // ---- setting the scene ----

  get look() {
    return this.env.look;
  }

  private relight() {
    this.marks.setLook(this.env.look, this.env.sun.position);
    this.names.setLook(this.env.look, this.env.sun.position);
    this.dust.setLook(this.env.look);
    audio.setScene(this.o.scene, this.o.pieces);
  }

  /** Resolves when the first frame can be drawn without a pause. Nobody waits for the finest picture. */
  ready(): Promise<void> {
    return this.inTurn(() => this.settleIn(false));
  }
  private async settleIn(finer = true) {
    this.busy++;
    // Things that will appear later in the game are compiled now, not when they are needed.
    const spare = new Thread([0, 1, 7, 8].map((p) => this.layout.point(p)), this.layout.point(0), threadTexture());
    spare.mesh.visible = false;
    this.scene.add(spare.mesh);
    await this.env.ready();
    this.drop(spare);
    await this.tune(finer);
    this.busy--;
  }
  /** frames are not worth drawing while this is above 0 */
  private busy = 0;

  /** Resolves when the picture is on the screen and moves: a few frames after everything was set up. */
  drawn(): Promise<void> {
    this.awake = 4;
    return new Promise((done) => (this.waiting = { frames: 3, done }));
  }
  private waiting: { frames: number; done(): void } | null = null;

  /** Fades out, changes the place, and comes back when everything there is ready. */
  async setScene(id: SceneId) {
    if (id === this.o.scene) return;
    this.o.scene = id;
    const { style } = this.canvas;
    style.transition = 'opacity .3s ease';
    style.opacity = '0';
    await new Promise((r) => setTimeout(r, 320));
    await this.inTurn(async () => {
      if (id !== this.o.scene) return;
      this.env.setScene(id);
      void this.env.setBoard(this.board);
      if (this.titled) void this.setTitle(this.titled);
      this.relight();
      this.bodies.forEach((b) => b.dead && b.mesh.userData.dust(0.8, this.env.look.dust));
      this.slow.clear();
      await this.settleIn();
      this.awake = 3;
    });
    if (id !== this.o.scene) return;
    style.transition = 'opacity .7s ease';
    style.opacity = '1';
  }

  setPieces(id: PieceId): Promise<void> {
    this.o.pieces = id;
    return this.inTurn(async () => {
      if (this.o.pieces !== id || this.set.id === id) return; // another was chosen meanwhile
      const set = createPieces(id, this.tier);
      await this.env.admit([set.make(0, 1), set.make(1, 2)]);
      this.dress(set);
      // Other pieces do not lie on each other in the same way.
      this.time.finish();
      this.tidy();
      this.relight();
    });
  }

  /** Gives every stone the shape of the chosen pieces at the present quality. */
  private dress(set = createPieces(this.o.pieces, this.tier)) {
    const old = this.set;
    this.set = set;
    this.awake = 3;
    for (const b of this.bodies) {
      const m = this.set.make(b.side, seedOf(b));
      m.position.copy(b.mesh.position);
      m.quaternion.copy(b.mesh.quaternion);
      this.scene.remove(b.mesh);
      this.scene.add(m);
      b.mesh = m;
      if (b.dead) m.userData.dust(0.8, this.env.look.dust);
    }
    old.dispose();
  }

  /** Draws a board on the ground, stroke by stroke if `draw` seconds are given. */
  setBoard(b: BoardSpec, draw = 0) {
    this.board = b;
    this.layout.board = { cols: b.cols, rows: b.rows };
    this.names.setBoard(b);
    this.makeRoom();
    this.env.setClear(this.layout.clear());
    this.reframe(0.9);
    return this.env.setBoard(b, {
      draw: this.o.still ? 0 : draw,
      onStroke: (at, start, seconds, wiping) => {
        if (start) audio.play(wiping ? 'wipe' : 'scratch', { duration: seconds, pan: at.x / 7, gain: this.loud });
        this.dust.trail(at, 0.35);
      },
    });
  }

  /** Writes a b c and 1 2 3 at the edge of the board, or wipes them away. */
  setNames(on: boolean) {
    if (on === this.layout.named) return;
    this.layout.named = on;
    this.names.show(on);
    this.reframe(0.6);
  }

  /** Carves the title into the ground, facing the camera of the home page. */
  setTitle(font: string | null, draw = 0) {
    this.titled = font;
    if (!font) return this.env.setWords(null);
    const { tex } = (this.title ??= wordTexture('丢方', font));
    const { from, x, z, w } = this.tall ? HOME.tall : HOME.wide;
    return this.env.setWords({ tex, box: [x, z, w, (w / 2) * TALLER], turn: from.azimuth }, {
      draw: this.o.still ? 0 : draw,
      onStroke: (at, start, seconds, wiping) => {
        if (start) audio.play(wiping ? 'wipe' : 'scratch', { duration: seconds, gain: 0.8 });
        this.dust.trail(at, 0.6);
      },
    });
  }
  private title: { tex: THREE.Texture } | null = null;
  private titled: string | null = null;

  /** Which side sits nearest to the viewer. */
  setNear(side: Side) {
    this.layout.near = side;
  }

  // ---- stones ----

  private put(b: Body) {
    const s = this.rest(b);
    b.mesh.position.copy(s.pos);
    b.mesh.quaternion.copy(s.rot);
    b.mesh.userData.dust(b.dead ? 0.8 : 0, this.env.look.dust);
  }

  /** Where a stone lies when nothing is happening to it. */
  private rest(b: Body) {
    const { k, i } = b.where;
    if (k === 'board') {
      const pos = this.layout.point(i);
      const r = rand(i * 13 + b.side + 3);
      pos.x += (r() - 0.5) * 0.07;
      pos.z += (r() - 0.5) * 0.07;
      if (b.dead) pos.y = -b.mesh.userData.height * 0.42;
      const rot = new THREE.Quaternion().setFromAxisAngle(UP, b.yaw);
      if (b.dead) rot.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0.4).normalize(), 0.22));
      return { pos, rot };
    }
    const holder = (k === 'hand' ? b.side : 1 - b.side) as Side;
    const heap = this.bodies.filter((x) => x.side === b.side && x.where.k === k && x.where.i <= i).sort((x, y) => x.where.i - y.where.i);
    return this.layout.spot(holder, k === 'lost', this.set.id, heap.map((x) => x.mesh));
  }

  /** Every stone goes where it should lie now, gliding there over `seconds`. */
  private tidy(seconds = 0) {
    for (const b of this.bodies) {
      if (this.held?.body === b) continue;
      const a = { pos: b.mesh.position.clone(), rot: b.mesh.quaternion.clone() };
      const z = this.rest(b);
      const d = a.pos.distanceTo(z.pos);
      if (!seconds || d < 0.01) {
        this.put(b);
        continue;
      }
      const lift = Math.min(0.9, 0.2 + d * 0.12);
      this.time.add(0, seconds, (k) => this.fly(b, a, z, inOut(k), lift), { end: () => this.put(b) });
    }
  }

  private count(side: Side, k: Where['k']) {
    return this.bodies.filter((b) => b.side === side && b.where.k === k).length;
  }

  private at(p: number) {
    return this.bodies.find((b) => b.where.k === 'board' && b.where.i === p);
  }

  /** Puts every stone where `s` says, gliding there over `seconds`. */
  arrange(s: BoardState, seconds = 0) {
    this.time.finish();
    this.held = null;
    this.awake = 3;
    for (const t of this.threads.splice(0)) this.drop(t);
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
    const left = [...this.bodies].sort((a, b) => seedOf(a) - seedOf(b));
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
    for (const b of left) {
      this.scene.remove(b.mesh);
      this.set.drop(b.mesh);
    }
    this.bodies = next;
    this.tidy(seconds);
  }

  private create(side: Side, i: number): Body {
    const seed = i * 2 + side + 1;
    const mesh = this.set.make(side, seed);
    mesh.userData.seed = seed;
    this.scene.add(mesh);
    // Never along a line, where a twig would lie hidden in the furrow.
    const r = rand(seed + 40);
    const yaw = (Math.floor(r() * 4) + 0.2 + 0.6 * r()) * (Math.PI / 2);
    return { mesh, side, where: { k: 'hand', i }, yaw, dead: false };
  }

  private fly(b: Body, a: { pos: THREE.Vector3; rot: THREE.Quaternion }, z: { pos: THREE.Vector3; rot: THREE.Quaternion }, k: number, lift: number, spin?: THREE.Quaternion) {
    b.mesh.position.lerpVectors(a.pos, z.pos, k);
    b.mesh.position.y += Math.sin(Math.PI * k) * lift;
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
      else t = this.take(e.at, t);
    }
    return this.time.wait(t);
  }

  /** Loudness of everything on the board; the game behind the title is only just audible. */
  loud = 1;
  private pan = (x: number) => THREE.MathUtils.clamp(x / 7, -0.8, 0.8);
  private sound(name: Parameters<typeof audio.play>[0], at: THREE.Vector3, side: Side, extra: { gain?: number; duration?: number } = {}) {
    if (!this.time.skipping) audio.play(name, { pan: this.pan(at.x), side, ...extra, gain: (extra.gain ?? 1) * this.loud });
  }

  private land(b: Body, strength: number) {
    const p = b.mesh.position;
    this.sound('place', p, b.side, { gain: 0.75 + strength * 0.25 });
    if (!this.time.skipping) this.dust.puff(p, strength, b.mesh.userData.radius * 0.8);
  }

  /** A short rock from side to side before the stone lies still. */
  private settle(b: Body, delay: number) {
    const axis = new THREE.Vector3(Math.cos(b.yaw * 3), 0, Math.sin(b.yaw * 3));
    this.time.add(delay, 0.26, (k) => {
      const r = this.rest(b);
      const w = Math.sin(k * Math.PI * 3) * (1 - k) ** 2;
      b.mesh.position.copy(r.pos);
      b.mesh.position.y += Math.abs(w) * 0.05;
      b.mesh.quaternion.copy(r.rot).premultiply(new THREE.Quaternion().setFromAxisAngle(axis, w * 0.16));
    });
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
    let a = { pos: b.mesh.position.clone(), rot: b.mesh.quaternion.clone() };
    if (near) {
      this.time.add(t, 0.11, (k) => {
        b.mesh.position.lerpVectors(a.pos, z.pos, inCubic(k));
        b.mesh.position.x = THREE.MathUtils.lerp(a.pos.x, z.pos.x, outCubic(k));
        b.mesh.position.z = THREE.MathUtils.lerp(a.pos.z, z.pos.z, outCubic(k));
        b.mesh.quaternion.slerpQuaternions(a.rot, z.rot, k);
      }, { start: () => (a = { pos: b.mesh.position.clone(), rot: b.mesh.quaternion.clone() }), end: () => this.land(b, 1) });
      this.settle(b, t + 0.11);
      return t + 0.24;
    }
    const d = a.pos.distanceTo(z.pos);
    const seconds = 0.3 + d * 0.022;
    const spin = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(z.pos.z - a.pos.z, 0, a.pos.x - z.pos.x).normalize(), 0.9);
    this.time.add(t, seconds, (k) => this.fly(b, a, z, inOutSine(k) * 0.35 + k * 0.65, 0.75 + d * 0.1, spin), {
      start: () => {
        a = { pos: b.mesh.position.clone(), rot: b.mesh.quaternion.clone() };
        this.sound('lift', a.pos, side);
      },
      end: () => this.land(b, 1),
    });
    this.settle(b, t + seconds);
    return t + seconds + 0.12;
  }

  private isOver(b: Body, p: number) {
    const [at, to] = [b.mesh.position, this.layout.point(p)];
    return Math.hypot(at.x - to.x, at.z - to.z) < 0.75;
  }

  private move(from: number, to: number, t: number) {
    const b = this.at(from);
    if (!b) return t;
    const held = this.held?.body === b;
    const close = held && this.isOver(b, to);
    this.held = null;
    b.where = { k: 'board', i: to };
    const z = this.rest(b);
    let a = { pos: b.mesh.position.clone(), rot: b.mesh.quaternion.clone() };
    const start = () => (a = { pos: b.mesh.position.clone(), rot: b.mesh.quaternion.clone() });
    if (close) {
      this.time.add(t, 0.11, (k) => {
        b.mesh.position.lerpVectors(a.pos, z.pos, inCubic(k));
        b.mesh.quaternion.slerpQuaternions(a.rot, z.rot, k);
      }, { start, end: () => this.land(b, 0.85) });
      this.settle(b, t + 0.11);
      return t + 0.22;
    }
    const d = Math.hypot(a.pos.x - z.pos.x, a.pos.z - z.pos.z);
    const seconds = 0.2 + Math.sqrt(d) * 0.17;
    // Pushed along the line with a finger, barely off the ground.
    const lean = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(z.pos.z - a.pos.z, 0, a.pos.x - z.pos.x).normalize(), -0.12);
    this.time.add(t, seconds, (k) => {
      const e = inOut(k);
      this.fly(b, a, z, e, 0.05, lean);
      if (!this.time.skipping) this.dust.trail(b.mesh.position, 0.7);
    }, { start: () => { start(); this.sound('slide', a.pos, b.side, { duration: seconds }); }, end: () => this.land(b, 0.6) });
    this.settle(b, t + seconds);
    return t + seconds + 0.1;
  }

  private form(cells: number[], by: number, big: boolean, t: number) {
    const th = new Thread(cells.map((p) => this.layout.point(p)), this.layout.point(by), threadTexture());
    this.scene.add(th.mesh);
    this.threads.push(th);
    return t + th.tie(this.time, t, () => this.sound(big ? 'line' : 'form', this.layout.point(by), 0));
  }

  /** Lets go of every thread on the ground. */
  untie(delay = 0) {
    for (const th of this.threads.splice(0)) th.untie(this.time, delay, () => this.drop(th));
  }
  private drop(th: Thread) {
    this.scene.remove(th.mesh);
    th.dispose();
  }

  private bury(p: number, t: number) {
    const b = this.at(p);
    if (!b) return t;
    const a = { pos: b.mesh.position.clone(), rot: b.mesh.quaternion.clone() };
    b.dead = true;
    const z = this.rest(b);
    this.time.add(t, 0.22, (k) => {
      b.mesh.position.lerpVectors(a.pos, z.pos, inCubic(k));
      b.mesh.position.x += Math.sin(k * 40) * 0.012 * (1 - k);
      b.mesh.quaternion.slerpQuaternions(a.rot, z.rot, k);
      b.mesh.userData.dust(outCubic(k) * 0.8, this.env.look.dust);
    }, { start: () => this.sound('bury', a.pos, b.side), end: () => { if (!this.time.skipping) this.dust.puff(z.pos, 0.8, 0.3); } });
    return t + 0.3;
  }

  private take(points: number[], t: number) {
    let end = t;
    points.forEach((p, i) => {
      const b = this.at(p);
      if (!b) return;
      b.where = { k: 'lost', i: this.count(b.side, 'lost') };
      const wasDead = b.dead;
      b.dead = false;
      const z = this.rest(b);
      let a = { pos: new THREE.Vector3(), rot: new THREE.Quaternion() };
      const s = t + i * 0.07;
      const d = Math.hypot(z.pos.x - this.layout.point(p).x, z.pos.z - this.layout.point(p).z);
      const seconds = 0.38 + d * 0.028;
      const spin = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0.3, 0.5).normalize(), 1.4);
      this.time.add(s, 0.1, (k) => (b.mesh.position.y = a.pos.y + outCubic(k) * 0.16), {
        start: () => {
          a = { pos: b.mesh.position.clone(), rot: b.mesh.quaternion.clone() };
          this.sound('pinch', a.pos, b.side, { gain: i ? 0.6 : 1 });
          if (wasDead && !this.time.skipping) this.dust.puff(a.pos, 0.5, 0.22);
        },
        end: () => (a.pos.y += 0.16),
      });
      this.time.add(s + 0.1, seconds, (k) => {
        this.fly(b, a, z, inOutSine(k) * 0.5 + k * 0.5, 0.9 + d * 0.06, spin);
        if (wasDead) b.mesh.userData.dust(0.8 * (1 - k), this.env.look.dust);
      }, { end: () => { this.put(b); this.sound('toss', z.pos, b.side, { gain: i ? 0.6 : 1 }); } });
      end = Math.max(end, s + 0.1 + seconds * 0.7);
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
    this.held = { body: b, hold, lean: new THREE.Vector2() };
  }

  /** Whether the pointer is on the ground around the board, where nothing is in the way. */
  get near() {
    const c = this.layout.clear();
    return !!this.ground && Math.abs(this.ground.x) < c.x && Math.abs(this.ground.z) < c.z;
  }

  /** Where the hand wants the stone to be. */
  private reach({ body, hold }: { body: Body; hold: Hold }) {
    if (hold === 'rise') {
      const at = this.rest(body).pos;
      at.y += 0.34;
      return at;
    }
    let at: THREE.Vector3;
    if ('above' in hold) at = this.layout.point(hold.above);
    else {
      if (!this.ground) return body.mesh.position.clone();
      at = this.ground.clone();
      if (hold.snap !== null) {
        // Drawn towards the point it would land on, the more so the closer it is.
        const to = this.layout.point(hold.snap);
        at.sub(to).multiplyScalar(Math.min(1, Math.hypot(at.x, at.z) / 0.5)).add(to);
      }
    }
    // Clear of every stone it passes over. Under a finger it hangs higher, to be seen.
    at.y = this.finger ? 0.8 : 0.42;
    for (const b of this.bodies) {
      if (b === body) continue;
      const p = b.mesh.position;
      const over = 1 - THREE.MathUtils.smoothstep(Math.hypot(p.x - at.x, p.z - at.z), 0.45, 0.95);
      if (over > 0) at.y = Math.max(at.y, 0.42 + (p.y + b.mesh.userData.height * 0.9) * over);
    }
    return at;
  }

  /** Puts a carried stone back where it came from. */
  putBack() {
    const h = this.held;
    if (!h) return;
    this.held = null;
    const a = { pos: h.body.mesh.position.clone(), rot: h.body.mesh.quaternion.clone() };
    const z = this.rest(h.body);
    const d = a.pos.distanceTo(z.pos);
    this.time.add(0, 0.16 + d * 0.04, (k) => this.fly(h.body, a, z, inOutSine(k), d * 0.05), { end: () => this.put(h.body) });
  }

  /** The stone shivers: this cannot be done. */
  refuse(p: number) {
    const b = this.at(p);
    audio.play('refuse', { pan: this.pan(this.layout.point(Math.max(p, 0)).x) });
    if (!b || this.held?.body === b) return;
    const r = this.rest(b);
    this.time.add(0, 0.3, (k) => {
      b.mesh.position.copy(r.pos);
      b.mesh.position.x += Math.sin(k * Math.PI * 6) * 0.045 * (1 - k);
    });
  }

  /** Stones hop one after the other, to show that they belong together. */
  hop(points: number[]) {
    for (const [i, p] of points.entries()) {
      const b = this.at(p);
      if (!b || this.held?.body === b) continue;
      const r = this.rest(b);
      this.time.add(i * 0.035, 0.34, (k) => {
        b.mesh.position.copy(r.pos);
        b.mesh.position.y += Math.sin(Math.PI * k) * 0.16;
      }, { end: () => this.put(b) });
    }
  }

  mark(marks: Mark[]) {
    this.marks.set(marks, (p) => this.layout.point(p));
  }

  // ---- camera ----

  setView(v: View, insets: Insets, seconds = 1.5) {
    this.view = v;
    this.insets = insets;
    this.reframe(seconds);
  }

  /** Decides where the heaps lie in this window. True if that is not where they were. */
  private makeRoom() {
    const { layout } = this;
    const { w, h } = this.size;
    // The plaques above and below the board take about 200 px. In what is left, this arrangement gives the larger board.
    layout.portrait = h > w * 0.79 + 200;
    layout.top = layout.spread = 0;
    if (layout.portrait) {
      // Longer heaps are not so deep, and in a low window that leaves more room for the board. When they are too long for
      // the window, it gets smaller again.
      for (let best = Infinity; layout.spread < 4; layout.spread += 0.5) {
        const { distance } = fit(layout.extent(), GAME.tall, w, h, PLAQUES.tall);
        if (distance > best * 0.995) {
          layout.spread -= 0.5;
          break;
        }
        best = distance;
      }
    } else {
      // On a large screen the plaques are drawn larger, and so is the gap at its edge.
      const k = Math.max(1, Math.min(...Object.values(this.insets)) / 20);
      // The heaps stay where they are when the names come and go. With them the board is a little higher up.
      const p = fit(layout.extent(true, true), GAME.wide, w / k, h / k, PLAQUES.wide);
      // Where on the ground the one in the corner ends. The heaps begin a little below that, for they are not flat, and in
      // steps, not to move with every pixel.
      const y = (((PLAQUES.corner + 8) * k * 2) / h - 1) * Math.tan(THREE.MathUtils.degToRad(p.fov / 2));
      const z = p.target.z + (p.distance * y) / (Math.sin(p.elevation) + Math.cos(p.elevation) * y);
      layout.top = THREE.MathUtils.clamp(Math.ceil((z + layout.board.rows / 2 + 0.3) * 4) / 4, 0, layout.board.rows / 2);
    }
    const room = [layout.portrait, layout.top, layout.spread, layout.portrait && layout.named].join();
    const moved = room !== this.room;
    this.room = room;
    return moved;
  }
  private room = '';

  private reframe(seconds: number) {
    const { w, h } = this.size;
    const moved = this.makeRoom();
    const turned = this.tall !== h > w * 1.05;
    this.tall = h > w * 1.05;
    const goal = this.goal();
    if (moved) {
      this.time.finish();
      this.tidy(this.o.still ? 0 : seconds);
      this.env.setClear(this.layout.clear());
    }
    if (turned && this.titled) void this.setTitle(this.titled);
    // On a phone the plaques above and below the board span the whole window.
    // The gap that the insets add to them is as wide as at the sides.
    const { top, bottom, left } = this.insets;
    const bars = w < 520 ? { top: (top - left) / h, bottom: (bottom - left) / h } : undefined;
    this.env.setSight(goal, w / h, !seconds, bars);
    this.awake = 3;
    this.from = this.now();
    this.to = goal;
    this.travel = { k: seconds ? 0 : 1, seconds: this.o.still ? 0.001 : seconds };
  }

  private goal(): Pose {
    const { w, h } = this.size;
    if (this.view === 'home') {
      // The title just above the menu or beside it, whatever the shape of the screen, and the board behind it.
      const { from, x, z, w: half } = this.tall ? HOME.tall : HOME.wide;
      const [c, s] = [Math.cos(from.azimuth), Math.sin(from.azimuth)];
      const deep = (half / 2) * TALLER;
      // The strokes do not fill the squares of the two characters.
      const title = [-0.9, 0.88].flatMap((i) => [-0.7, 0.9].map((k) => new THREE.Vector3(x + c * half * i + s * deep * k, 0, z - s * half * i + c * deep * k)));
      const more = this.tall ? [new THREE.Vector3(0, 0, 0)] : [];
      // From farther away there would be little to see but bare ground, and the end of it.
      return fit([...title, ...more], from, w, h, this.insets, { low: true, nearest: from.distance, farthest: 1.75 * from.distance });
    }
    return fit(this.layout.extent(), this.layout.portrait ? GAME.tall : GAME.wide, w, h, this.insets);
  }
  private now() {
    return this.travel.k < 1 ? blend(this.from, this.to, inOut(this.travel.k)) : this.to;
  }

  private resize() {
    const w = this.host.clientWidth || 1;
    const h = this.host.clientHeight || 1;
    this.size = { w, h };
    this.renderer.setPixelRatio(ratioOf(STEPS[this.step], this.o.sharp, w, h, devicePixelRatio));
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.reframe(0);
  }

  // ---- input ----

  /** Follows the pointer over the ground and returns the board point it is at, or -1. */
  private pick(e: PointerEvent) {
    const r = this.canvas.getBoundingClientRect();
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), this.camera);
    // Aim at the middle of the stones rather than the ground beneath them.
    this.ground = ray.ray.intersectPlane(new THREE.Plane(UP, -0.1), new THREE.Vector3());
    this.finger = e.pointerType !== 'mouse';
    if (!this.ground) return -1;
    return this.layout.nearest(this.ground.x, this.ground.z, this.finger ? 0.62 : 0.52);
  }

  private listen() {
    const c = this.canvas;
    c.style.touchAction = 'none';
    let wasNear = false;
    window.addEventListener('pointermove', (e) => {
      if (this.pressed === e.pointerId) {
        const p = this.pick(e);
        if (p !== this.hovered) this.input.drag((this.hovered = p));
      }
      if (e.pointerType !== 'mouse') return;
      this.pointer.set((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1);
      if (this.pressed !== null) return;
      const p = e.target === c ? this.pick(e) : -1;
      if (e.target !== c) this.ground = null;
      if (p === this.hovered && this.near === wasNear) return;
      wasNear = this.near;
      this.input.hover((this.hovered = p));
    });
    document.documentElement.addEventListener('pointerleave', () => {
      if (this.pressed !== null) return;
      this.ground = null;
      wasNear = false;
      this.input.hover((this.hovered = -1));
    });
    const lift = () => {
      this.pressed = null;
      if (this.finger) {
        this.hovered = -1;
        this.ground = null;
      }
    };
    const cancel = () => {
      this.input.cancel();
      lift();
    };
    c.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      if (this.pressed !== null) {
        // Two fingers on the board place no stone. A thumb that only holds the phone is no finger on the board.
        const holds = this.hovered < 0;
        cancel();
        if (!holds) return;
      }
      this.pressed = e.pointerId;
      c.setPointerCapture(e.pointerId);
      this.input.press((this.hovered = this.pick(e)), e.pointerType !== 'mouse');
    });
    c.addEventListener('pointerup', (e) => {
      if (this.pressed !== e.pointerId) return;
      this.input.release(this.pick(e));
      lift();
    });
    c.addEventListener('pointercancel', (e) => {
      if (this.pressed === e.pointerId) cancel();
    });
    document.addEventListener('visibilitychange', () => (this.last = 0));
  }

  // ---- drawing ----

  private frame(ms: number) {
    const gap = this.last ? ms - this.last : 16;
    this.last = ms;
    this.since += gap;
    if (!this.beat.tick(gap, this.o.rate) || this.busy) return;
    const dt = Math.min(0.05, this.since / 1000);
    let moving = this.time.busy || this.travel.k < 1;
    if (moving && !this.o.quality && this.watch.add(this.since, 1000 / Math.min(this.beat.hz, this.o.rate === 'full' ? 60 : this.o.rate))) this.unsure = true;
    this.since = 0;
    this.time.update(dt);
    const drawing = [this.marks, this.names].map((x) => x.update(dt)).some(Boolean);
    const dusty = this.dust.update(dt);
    this.clock += dt;

    if (this.held) {
      const { body, lean } = this.held;
      const p = body.mesh.position;
      const to = this.reach(this.held);
      const k = 1 - Math.exp(-dt * 18);
      // It lags behind the hand a little and leans into the movement.
      const pull = new THREE.Vector2(to.x - p.x, to.z - p.z).multiplyScalar(0.55);
      lean.lerp(pull.clampLength(0, 0.4), k);
      moving ||= p.distanceTo(to) > 0.004 || lean.length() > 0.004;
      p.lerp(to, k);
      // No hand is quite steady, unless drawing it would be all this machine has to do.
      if (this.tier !== 'low' && !this.o.still) {
        p.y += Math.sin(this.clock * 2.6) * 0.0015;
        moving = true;
      }
      const angle = lean.length();
      const turn = new THREE.Quaternion().setFromAxisAngle(UP, body.yaw);
      if (angle > 1e-3) turn.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(lean.y / angle, 0, -lean.x / angle), angle));
      // In a heap it may have lain on its side.
      body.mesh.quaternion.slerp(turn, k);
    }

    if (this.travel.k < 1) this.travel.k = Math.min(1, this.travel.k + dt / this.travel.seconds);
    const f = 1 - Math.exp(-dt * 3);
    const before = this.sway.x + this.sway.y;
    this.sway.lerp(this.pointer, this.o.still ? 0 : f);
    const swaying = Math.abs(this.sway.x + this.sway.y - before) > 1e-4;

    // What has come to rest is drawn once more. After that only leaves are moving, for which every
    // second frame is plenty, and if they hang still as well there is nothing to draw at all.
    if (moving || drawing || dusty || swaying) this.awake = 2;
    this.quiet = this.awake ? 0 : this.quiet + dt;
    if (this.unsure && this.quiet > 0.8 && !this.held) {
      this.unsure = false;
      void this.inTurn(() => this.tune());
    }
    if (!this.awake && this.skipped < 1) {
      this.skipped++;
      this.idle += dt;
      return;
    }
    this.skipped = 0;
    const changed = this.env.update(dt + this.idle, this.clock);
    this.idle = 0;
    if (changed || this.awake) this.draw();
    if (this.awake) this.awake--;
  }
  private idle = 0;
  /** frames to draw even if nothing seems to move */
  private awake = 3;

  private draw() {
    apply(this.camera, this.now(), -this.sway.x * 0.028, this.sway.y * 0.016);
    this.dust.setScale((this.size.h * this.renderer.getPixelRatio()) / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2))));
    this.renderer.render(this.scene, this.camera);
    if (this.waiting && --this.waiting.frames <= 0) {
      this.waiting.done();
      this.waiting = null;
    }
  }

  /** A picture of one piece on a transparent ground. scripts/portraits.mjs saves these for the interface. */
  portrait(id: PieceId, side: Side, px = 160): string {
    const set = id === this.o.pieces ? this.set : createPieces(id, this.tier);
    const mesh = set.make(side, side ? 6 : 3);
    const scene = new THREE.Scene();
    scene.environment = this.scene.environment;
    const sun = new THREE.DirectionalLight('#fff3df', 3.2);
    sun.position.set(-3, 5, 2);
    scene.add(mesh, sun, new THREE.HemisphereLight('#dfe8f2', '#6b5640', 1.4));
    const cam = new THREE.PerspectiveCamera(20, 1, 0.1, 20);
    cam.position.set(0, 2.1, 1.75);
    cam.lookAt(0, mesh.userData.height * 0.4, 0);
    // Drawn into a corner of the real canvas, so that it gets the same tone mapping and
    // smoothing, copied out, and painted over again before the browser shows it.
    const r = this.renderer;
    const ratio = r.getPixelRatio();
    r.setScissorTest(true);
    r.setScissor(0, 0, px / ratio, px / ratio);
    r.setViewport(0, 0, px / ratio, px / ratio);
    r.setClearAlpha(0);
    r.clear();
    // The tree over the board would keep the sun away from here as well.
    const tree = shadeUniforms.shForm.value as THREE.Vector4;
    const { z, w } = tree;
    tree.z = tree.w = 0;
    r.render(scene, cam);
    tree.z = z;
    tree.w = w;
    const c = document.createElement('canvas');
    c.width = c.height = px;
    c.getContext('2d')!.drawImage(this.canvas, 0, this.canvas.height - px, px, px, 0, 0, px, px);
    r.setClearAlpha(1);
    r.setScissorTest(false);
    r.setViewport(0, 0, this.size.w, this.size.h);
    r.render(this.scene, this.camera);
    if (set !== this.set) set.dispose();
    return c.toDataURL('image/webp', 0.9);
  }

  dispose() {
    this.renderer.setAnimationLoop(null);
    this.env.dispose();
    this.set.dispose();
    this.marks.dispose();
    this.names.dispose();
    this.dust.dispose();
    this.renderer.dispose();
    this.canvas.remove();
  }
}

const seedOf = (b: Body) => (b.mesh.userData as unknown as { seed: number }).seed;
