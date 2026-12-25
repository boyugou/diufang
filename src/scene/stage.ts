import { signal } from '@preact/signals';
import * as THREE from 'three';
import { audio } from '../audio';
import { handheld } from '../device';
import type { Side } from '../engine/engine';
import { apply, blend, fit, pose, type Insets, type Pose } from './camera';
import { Closer } from './closer';
import { Dust } from './dust';
import { Environment } from './env';
import { Fingers } from './fingers';
import { wordTexture } from './ground';
import { Layout } from './layout';
import { Loupe, NEEDED, type Spot } from './loupe';
import { type Mark, type MarkKind, Marks } from './marks';
import { Names } from './names';
import { Beat, driverless, guess, next, type Rate, ratioOf, type Sharp, STEPS, Watch } from './pace';
import { createPieces } from './pieces';
import { shadeUniforms } from './shade';
import { type BoardState, type Hold, type StageEvent, Stones } from './stones';
import { Thread, threadTexture } from './thread';
import { inOut, Timeline } from './timeline';
import type { BoardSpec, PieceId, PieceSet, PiecesId, Quality, SceneId } from './types';

export type { BoardState, Hold, StageEvent } from './stones';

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

export type View = 'home' | 'game';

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

const UP = new THREE.Vector3(0, 1, 0);
const away = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.y - b.y);

/** So far off the mark a finger may be, in CSS pixels, and so far apart two taps on the same place. */
const [BLUR, AGAIN] = [11, 6];
/** It takes so many ms to see through the magnifying glass where a finger is, and nobody has seen it when a second tap comes so soon. */
const [LOOKS, TWICE] = [550, 700];
/** Where lines are so close together, in CSS pixels, that every few taps would hit the wrong point, a tap only aims. */
const AIMS = 32;
/** Marks that somebody has to see, wherever they are. */
const NEWS: MarkKind[] = ['hint', 'choice', 'red', 'cursor'];
/** In the last ms before it is lifted it only rolls, if it goes no farther than so many pixels. */
const ROLLS = { ms: 90, px: 10 };

/** The home page: where the camera stands, and where the title is carved in front of the board. */
const HOME = {
  wide: { from: pose(-1.75, 2.2, 12.5, -24, 27, 34), x: -1.25, z: 5.95, w: 2.95 },
  tall: { from: pose(-0.1, 3.6, 16, -14, 36, 38), x: -0.5, z: 7.3, w: 3 },
};
/** One of each side, to have everything built that it takes to draw them. */
function samples(set: PieceSet, many: boolean): THREE.Object3D[] {
  const { make } = many ? set.crowd : set;
  const two = [make(0, 1), make(1, 2)];
  if (!many) return two;
  set.crowd.group.updateMatrixWorld();
  return [set.crowd.group];
}

/** The title is drawn this much taller than wide, because it is seen from so low. */
const TALLER = 1.28;
/** Where the camera stands during a game: with the heaps beside the board, or above and below it. */
const GAME = { wide: pose(0, 0, 16, 0, 58, 28), tall: pose(0, 0, 16, 0, 66, 32) };
/**
 * What the plaques of a game cover, where the one in the upper left corner of a wide window ends, and how large the one is
 * that leads back from a closer look, in the pixels of ui.css.
 */
const PLAQUES = { wide: { top: 40, right: 20, bottom: 138, left: 20 }, tall: { top: 83, right: 8, bottom: 197, left: 8 }, corner: 83, back: { w: 195, h: 74 } };

export class Stage {
  readonly canvas: HTMLCanvasElement;
  readonly time = new Timeline();
  readonly layout = new Layout();
  /** What the pointer does on the ground. Points are -1 when it is not near one. */
  input: StageInput = { hover() {}, press() {}, drag() {}, release: () => false, cancel() {}, pull: () => 0 };

  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(30, 1, 0.1, 220);
  private env: Environment;
  private stones: Stones;
  private marks = new Marks();
  private names = new Names();
  private dust = new Dust();
  private loupe = new Loupe();
  private closer = new Closer();
  /** One looks at a part of a large board, and there has to be a way back. */
  readonly partly = signal(false);
  /** points where something happens or can be done, that have to be seen as soon as no finger is on the board */
  private news: number[] = [];
  private told: number[] = [];
  /** What the pointer has just done happened where somebody was looking. */
  private own = false;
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
  /** where the pointer is in the window, and how far apart lines were there when it last needed help */
  private spot: Spot = { x: 0, y: 0 };
  private apart = NEEDED;
  /** the last tap that was over too soon to be sure, and until when another one belongs to it */
  private tap: { p: number; at: Spot; until: number } | null = null;
  /** the point over which a stone hangs until another tap means it */
  private aimed: number | null = null;
  /** What is seen through the glass, if the finger is on that. */
  private through: ((s: Spot) => Spot) | null = null;
  /** null while the ground is bare */
  private board: BoardSpec | null = { cols: 7, rows: 7, palace: false, corners: true };

  constructor(
    private host: HTMLElement,
    private o: Picture & { scene: SceneId; pieces: PiecesId },
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: o.quality === 'low' ? 'default' : 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.canvas = this.renderer.domElement;
    this.canvas.className = 'ground';
    host.append(this.canvas);
    this.step = this.firstStep();
    this.env = new Environment(this.renderer, this.scene, this.camera, { quality: this.tier, still: o.still, coarse: driverless(this.chip) });
    this.stones = new Stones(this.scene, this.time, this.layout, this.dust, this.env, createPieces(o.pieces, this.tier));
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
      await this.env.prepare(tier, samples(set, this.stones.many));
      this.busy++;
      this.step = step;
      this.env.setQuality(tier);
      this.stones.dress(set, this.stones.many);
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
    this.begun = true;
    return this.inTurn(() => this.settleIn(false));
  }
  private begun = false;
  private async settleIn(finer = true) {
    this.busy++;
    // Things that will appear later in the game are compiled now, not when they are needed.
    const spare = new Thread([0, 1, 7, 8].map((p) => this.layout.point(p)), this.layout.point(0), threadTexture());
    spare.mesh.visible = false;
    this.scene.add(spare.mesh);
    await this.env.ready();
    this.scene.remove(spare.mesh);
    if (this.close) await this.env.admit(this.loupe.parts);
    spare.dispose();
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

  get place() {
    return this.o.scene;
  }

  /**
   * Fades out, changes the place, and comes back when everything there is ready. Other pieces, and whatever
   * else `unseen` changes, are there when the picture comes back.
   */
  async setScene(id: SceneId, pieces = this.o.pieces, unseen?: () => void) {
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
      this.stones.soil();
      this.o.pieces = pieces;
      await this.dress();
      unseen?.();
      this.slow.clear();
      await this.settleIn();
      this.awake = 3;
    });
    if (id !== this.o.scene) return;
    style.transition = 'opacity .7s ease';
    style.opacity = '1';
  }

  setPieces(id: PiecesId): Promise<void> {
    this.o.pieces = id;
    return this.inTurn(() => this.dress());
  }
  /** Lays down the pieces that were chosen last. */
  private async dress() {
    const id = this.o.pieces;
    if (this.stones.set.id === id) return;
    const set = createPieces(id, this.tier);
    await this.env.admit(samples(set, this.stones.many));
    this.stones.dress(set, this.stones.many);
    // Other pieces do not lie on each other in the same way.
    this.time.finish();
    this.stones.tidy();
    this.relight();
    this.awake = 3;
  }

  /** The lines of the board are closer together than usual, for there are more than eight. */
  private get close() {
    return this.layout.pitch < 1;
  }

  /** On a board with many lines there are many stones, and these are drawn together. Until that can be done without a pause, each is still drawn by itself. */
  private gather() {
    const many = () => this.close;
    const change = () => this.stones.dress(this.stones.set, many());
    if (!this.begun) return many() !== this.stones.many && change();
    void this.inTurn(async () => {
      if (many() === this.stones.many) return;
      await this.env.admit([...samples(this.stones.set, many()), ...(many() ? this.loupe.parts : [])]);
      if (many() !== this.stones.many) change();
      this.awake = 3;
    });
  }

  /** Draws a board on the ground, stroke by stroke if `draw` seconds are given. `null` rubs out the one that is there. */
  setBoard(b: BoardSpec | null, draw = 0) {
    this.whole(true);
    this.board = b;
    if (b) {
      this.layout.board = { cols: b.cols, rows: b.rows };
      this.dust.size = this.layout.size;
      this.gather();
      this.names.setBoard(b);
      this.makeRoom();
      this.env.setClear(this.layout.clear());
      this.reframe(0.9);
    }
    this.names.show(!!b && this.layout.named);
    return this.env.setBoard(b, {
      draw: this.o.still ? 0 : draw,
      onStroke: (at, start, seconds, wiping) => {
        if (start) audio.play(wiping ? 'wipe' : 'scratch', { duration: seconds, pan: at.x / 7, gain: this.stones.loud });
        this.dust.trail(at, 0.35);
      },
    });
  }

  /** Writes a b c and 1 2 3 at the edge of the board, or wipes them away. */
  setNames(on: boolean) {
    if (on === this.layout.named) return;
    this.layout.named = on;
    this.names.show(on && !!this.board);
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

  // ---- stones; stones.ts moves them ----

  /** Puts every stone where `s` says, gliding there over `seconds`. */
  arrange(s: BoardState, seconds = 0) {
    this.awake = 3;
    if (this.closer.close) this.news.push(...this.stones.unlike(s.cells));
    this.stones.arrange(s, seconds);
  }
  play(events: StageEvent[]) {
    if (this.closer.close && !this.own) this.news.push(...events.flatMap((e) => (e.t === 'move' ? [e.from, e.to] : e.t === 'place' ? e.to : e.t === 'form' ? e.cells : e.at)));
    return this.stones.play(events);
  }
  untie(delay = 0) {
    this.stones.untie(delay);
  }
  carry(from: { side: Side } | { point: number }, hold: Hold) {
    this.stones.carry(from, hold);
  }
  putBack() {
    this.stones.putBack();
  }
  refuse(p: number) {
    this.stones.refuse(p);
  }
  hop(points: number[]) {
    this.stones.hop(points);
  }
  set loud(gain: number) {
    this.stones.loud = gain;
  }

  /** Whether the pointer is on the ground around the board, where nothing is in the way. */
  get near() {
    const c = this.layout.clear();
    return !!this.ground && Math.abs(this.ground.x) < c.x && Math.abs(this.ground.z) < c.z;
  }

  mark(marks: Mark[]) {
    this.marks.set(marks, (p) => this.layout.point(p), this.layout.pitch);
    const { told } = this;
    this.told = marks.filter((m) => NEWS.includes(m.kind)).map((m) => m.p);
    // Whatever is under the pointer has been seen.
    if (this.closer.close) this.news.push(...this.told.filter((p) => !told.includes(p) && p !== this.hovered));
  }

  /** Back from a closer look to the whole board. Says whether there was one. */
  whole(atOnce = false): boolean {
    const { close } = this.closer;
    this.closer.whole(atOnce);
    this.news = [];
    this.awake = 3;
    return close;
  }

  /**
   * What happens outside the part of the board that one sees brings back all of it. Shifting the picture there would be a
   * shorter way, but then nobody would know which part he is looking at.
   */
  private heed() {
    const points = this.news.splice(0).map((p) => this.layout.point(p));
    if (points.length && !this.closer.sees(points)) this.closer.whole();
  }

  // ---- camera ----

  setView(v: View, insets: Insets, seconds = 1.5) {
    this.view = v;
    this.insets = insets;
    this.reframe(seconds);
  }

  /** On a large screen the plaques are drawn larger, and so is the gap at its edge. */
  private get grown() {
    const { top, right, bottom, left } = this.insets;
    return Math.max(1, Math.min(top, right, bottom, left) / 20);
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
      const k = this.grown;
      // The heaps stay where they are when the names come and go. With them the board is a little higher up.
      const p = fit(layout.extent(true, true), GAME.wide, w / k, h / k, PLAQUES.wide);
      // Where on the ground the one in the corner ends. The heaps begin a little below that, for they are not flat, and in
      // steps, not to move with every pixel.
      const y = (((PLAQUES.corner + 8) * k * 2) / h - 1) * Math.tan(THREE.MathUtils.degToRad(p.fov / 2));
      const z = p.target.z + (p.distance * y) / (Math.sin(p.elevation) + Math.cos(p.elevation) * y);
      const half = (layout.board.rows / 2) * layout.pitch;
      layout.top = THREE.MathUtils.clamp(Math.ceil((z + half + 0.3) * 4) / 4, 0, half);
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
      this.stones.tidy(this.o.still ? 0 : seconds);
      this.env.setClear(this.layout.clear());
    }
    if (turned && this.titled) void this.setTitle(this.titled);
    // On a phone the plaques above and below the board span the whole window.
    // The gap that the insets add to them is as wide as at the sides.
    const { top, bottom, left } = this.insets;
    const bars = w < 520 ? { top: (top - left) / h, bottom: (bottom - left) / h } : undefined;
    this.env.setSight(goal, w / h, !seconds, bars);
    const { cols, rows } = this.layout.board;
    const corners = [0, cols - 1, (rows - 1) * cols, rows * cols - 1].map((p) => this.layout.point(p));
    const { back } = PLAQUES;
    this.closer.fit(w, h, this.insets, { w: back.w * this.grown, h: back.h * this.grown }, corners, this.layout.pitch);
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
    const points = this.layout.extent();
    // The board comes first in these: its left side, then its right one.
    return fit(points, this.layout.portrait ? GAME.tall : GAME.wide, w, h, this.insets, { sides: [points.slice(0, 2), points.slice(2, 4)] });
  }
  private now() {
    return this.travel.k < 1 ? blend(this.from, this.to, inOut(this.travel.k)) : this.to;
  }

  private resize() {
    const w = this.host.clientWidth || 1;
    const h = this.host.clientHeight || 1;
    // The bars of a browser come and go. A window as wide as before has not been turned.
    if (w !== this.size.w) this.whole(true);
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
    this.spot = { x: e.clientX - r.left, y: e.clientY - r.top };
    const at = this.through?.(this.spot) ?? this.spot;
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((at.x / r.width) * 2 - 1, 1 - (at.y / r.height) * 2), this.camera);
    const { pitch, size } = this.layout;
    // Aim at the middle of the stones rather than the ground beneath them.
    this.ground = ray.ray.intersectPlane(new THREE.Plane(UP, -0.1 * size), new THREE.Vector3());
    this.finger = e.pointerType !== 'mouse';
    if (!this.ground) return -1;
    const { x, z } = this.ground;
    if (!this.finger) return this.layout.nearest(x, z, 0.52 * pitch);
    // A finger is as thick where lines are close together. It may come down farther outside of these.
    if (!this.close) return this.layout.nearest(x, z, 0.62);
    const gap = this.gap(x, z) * (this.through ? 2 : 1);
    // Two quick taps are one thing, and the second need not be aimed as well.
    if (this.tap && away(this.tap.at, this.spot) < (e.timeStamp < this.tap.until ? 1.5 * gap : AGAIN)) return this.tap.p;
    return this.layout.meant(x, z, Math.max(0.62 * pitch, 0.5), Math.min(0.45, BLUR / gap), this.hovered, (p) => this.input.pull(p));
  }

  /** How far apart lines are on the screen round a spot on the ground, in CSS pixels. */
  private gap(x: number, z: number) {
    const { w, h } = this.size;
    const half = this.layout.pitch / 2;
    const seen = (dx: number, dz: number) => new THREE.Vector3(x + dx, 0, z + dz).project(this.camera).multiply(new THREE.Vector3(w / 2, h / 2, 0));
    return Math.min(seen(-half, 0).distanceTo(seen(half, 0)), seen(0, -half).distanceTo(seen(0, half)));
  }

  /** How close lines are for a finger. One number for the whole board: nobody would understand why its far half asks for more care than the near one. */
  private get tight() {
    return this.close && this.finger ? this.gap(0, 0) : Infinity;
  }

  /** Holds the magnifying glass over a finger that covers more than one point, and over a stone that waits for another tap. */
  private magnify() {
    const { ground, pressed, hovered, loupe } = this;
    const needed = pressed !== null && hovered >= 0 && this.tight < NEEDED;
    if (needed) this.apart = this.gap(ground!.x, ground!.z);
    if (needed && !this.through) loupe.follow(this.spot, this.size.w);
    else loupe.follow(this.hanging, this.size.w, false);
    if (needed || loupe.shown) this.awake = 3;
  }

  /** Where the glass belongs because of a stone that waits for another tap. */
  private get hanging(): Spot | null {
    return this.aimed === null || this.tight >= NEEDED ? null : this.where(this.aimed);
  }

  /** Where a point of the board is in the window. */
  private where(p: number): Spot {
    const v = this.layout.point(p).project(this.camera);
    return { x: ((v.x + 1) / 2) * this.size.w, y: ((1 - v.y) / 2) * this.size.h };
  }

  /** A tap where lines are close together has only aimed at this point. The glass shows it until another one means it, or null lets go of it. */
  aim(p: number | null) {
    this.aimed = p;
    if (p === null) this.tap = null;
    this.magnify();
  }

  private listen() {
    const c = this.canvas;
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
      this.pointer.set((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1);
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
      if (this.aimed !== null) this.through = this.loupe.through(here({ x: e.clientX, y: e.clientY }));
      if (this.tap && e.timeStamp < this.tap.until) this.tap.until = e.timeStamp + LOOKS;
      trail = [];
      this.input.press((this.hovered = seen(e)), e.pointerType !== 'mouse');
      this.magnify();
    };
    const release = (e: PointerEvent) => {
      let p = this.pick(e);
      const before = trail.filter((s) => s.ms <= e.timeStamp - ROLLS.ms).pop();
      if (this.close && this.finger && before && away(before.at, this.spot) < ROLLS.px) p = before.p;
      // Neither the point of a pen nor that of a mouse hides anything. What was still moving under a finger is not sure.
      const sure = e.pointerType !== 'touch' || p < 0 || (this.tight > AIMS && !this.closer.moving) || e.timeStamp - trail[0].ms > LOOKS;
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
      idle: () => this.hovered < 0,
      hold: (a, b) => this.closer.hold(here(a), here(b)),
      pull: (a, b) => {
        this.closer.pull(here(a), here(b));
        this.awake = 2;
      },
      let: () => this.closer.let(),
    });
    c.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      if (this.close && this.board && e.pointerType === 'touch') {
        // Nor does the hand that lies there while a pen is on the board.
        if (this.pressed !== null && !this.fingers.busy) return;
        c.setPointerCapture(e.pointerId);
        this.fingers.down(e);
        return;
      }
      if (this.pressed !== null) {
        // Two fingers on the board place no stone. A thumb that only holds the phone is no finger on the board.
        const holds = this.hovered < 0;
        cancel();
        if (!holds) return;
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
        if (!this.close || !this.board) return;
        e.preventDefault();
        // Some wheels count lines. Two fingers that part on a trackpad come as a wheel with a key, and in small steps.
        const px = e.deltaY * (e.deltaMode ? 30 : 1) * (e.ctrlKey ? 6 : 1);
        this.closer.by(Math.exp(-THREE.MathUtils.clamp(px, -240, 240) * 0.0017), here({ x: e.clientX, y: e.clientY }));
        this.awake = 2;
      },
      { passive: false },
    );
    document.addEventListener('visibilitychange', () => (this.last = 0));
  }

  private fingers!: Fingers;
  /** The picture has moved under a pointer that has not. */
  private shifted = () => {};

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
    this.fingers.pull();
    this.time.update(dt);
    const drawing = [this.marks, this.names].map((x) => x.update(dt)).some(Boolean);
    const dusty = this.dust.update(dt);
    // Under a finger the picture stays as it is.
    if (this.pressed === null && !this.fingers.busy) {
      if (this.news.length) this.heed();
      if (this.closer.update(dt, this.o.still)) {
        moving = true;
        this.shifted();
      }
      // The window may be turned while a stone hangs over the board.
      if (this.aimed !== null) this.loupe.follow(this.hanging, this.size.w, false);
    }
    if (this.partly.value !== this.closer.close) this.partly.value = this.closer.close;
    if (this.loupe.update(dt, this.o.still)) moving = true;
    this.clock += dt;

    // The hand is steady where drawing it would be all this machine has to do.
    const pointer = { ground: this.ground, finger: this.finger && !this.loupe.shown && !this.tap };
    if (this.stones.follow(dt, pointer, this.tier === 'low' || this.o.still ? null : this.clock)) moving = true;

    if (this.travel.k < 1) this.travel.k = Math.min(1, this.travel.k + dt / this.travel.seconds);
    const f = 1 - Math.exp(-dt * 3);
    const before = this.sway.x + this.sway.y;
    this.sway.lerp(this.pointer, this.o.still ? 0 : f);
    const swaying = Math.abs(this.sway.x + this.sway.y - before) > 1e-4;

    // What has come to rest is drawn once more. After that only leaves are moving, for which every
    // second frame is plenty, and if they hang still as well there is nothing to draw at all.
    if (moving || drawing || dusty || swaying) this.awake = 2;
    this.quiet = this.awake ? 0 : this.quiet + dt;
    if (this.unsure && this.quiet > 0.8 && !this.stones.held) {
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
    const { camera, renderer: r, loupe, closer } = this;
    const { w, h } = this.size;
    const { share } = closer;
    apply(camera, this.now(), -this.sway.x * 0.028 * share, this.sway.y * 0.016 * share);
    if (this.close || camera.view?.enabled) {
      camera.clearViewOffset();
      closer.camera.copy(camera);
    }
    const { x: x0, y: y0 } = closer.view();
    /** Has the camera see only a part of the picture, and everything in it so much larger. */
    const crop = (x: number, y: number, w1: number, h1: number, part: number) => {
      if (part < 1) camera.setViewOffset(w, h, x0 + x * share, y0 + y * share, w1 * share, h1 * share);
      else if (camera.view?.enabled) camera.clearViewOffset();
      this.dust.setScale((h * r.getPixelRatio()) / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) / part);
    };
    crop(0, 0, w, h, share);
    r.render(this.scene, camera);
    if (loupe.shown) {
      const { top, right, bottom, left, corners } = this.insets;
      const upper = corners?.map((c, k) => ({ x: k ? w - c.w : c.w, y: c.h }));
      const { x, y, side, times } = loupe.open(r, h, { x0: left, y0: top, x1: w - right, y1: h - bottom, upper }, this.apart);
      crop(x, y, side, side, share / times);
      r.render(this.scene, camera);
      crop(0, 0, w, h, share);
      loupe.close(r, w, h);
    }
    if (this.waiting && --this.waiting.frames <= 0) {
      this.waiting.done();
      this.waiting = null;
    }
  }

  /** A picture of one piece on a transparent ground. scripts/portraits.mjs saves these for the interface. */
  portrait(id: PieceId, side: Side, px = 160): string {
    const set = id === this.o.pieces ? this.stones.set : createPieces(id, this.tier);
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
    if (set !== this.stones.set) set.dispose();
    return c.toDataURL('image/webp', 0.9);
  }

  dispose() {
    this.renderer.setAnimationLoop(null);
    this.env.dispose();
    this.stones.set.dispose();
    this.marks.dispose();
    this.names.dispose();
    this.dust.dispose();
    this.loupe.dispose();
    this.renderer.dispose();
    this.canvas.remove();
  }
}
