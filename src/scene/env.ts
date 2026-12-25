import * as THREE from 'three';
import { apply, type Pose } from './camera';
import { Canopy } from './crown';
import { Casters } from './env/casters';
import { Contact } from './env/contact';
import { Lanterns } from './env/lanterns';
import { MOODS } from './env/moods';
import { SkyMap } from './env/sky';
import { TONE } from './env/tone';
import { Folds, Ground } from './ground';
import { pitchOf } from './layout';
import { blankMarks, join, Painter, type Rect } from './ground/painter';
import { LAYER } from './ground/plate';
import { boardStrokes, Drawing, HIDDEN, lay, wipe, wordStrokes } from './ground/strokes';
import { BEYOND, look, view } from './ground/view';
import type { Written } from './ground/words';
import { places, type Place } from './places';
import { createProps, type Props } from './props';
import { Sight, type Bars } from './props/sight';
import { shadeFor, shadeUniforms } from './shade';
import type { BoardSpec, Clear, Look, Quality, SceneId } from './types';

export interface DrawOptions {
  /** Seconds to draw it in, stroke by stroke. Without it the lines appear at once. */
  draw?: number;
  /** Called when a stroke starts and as the stick moves along it. */
  onStroke?: (at: THREE.Vector3, start: boolean, seconds: number, wiping: boolean) => void;
}

interface Words {
  tex: THREE.Texture;
  /** centre x, z and half width, half height */
  box: [number, number, number, number];
  /** Which way they face, as the azimuth of a camera that sees them upright. */
  turn?: number;
}

/** What three knows about a program. */
interface Program {
  isReady(): boolean;
  getUniforms(): void;
}

const UP = new THREE.Vector3(0, 1, 0);
const SHADOWS: Record<Quality, { sun: number; lamp: number }> = { low: { sun: 1024, lamp: 512 }, mid: { sun: 2048, lamp: 512 }, high: { sun: 2048, lamp: 1024 } };
/** On a slow machine a flame has to do with this many seconds between two pictures. */
const FLICKER = 0.045;

const square = (x: number, z: number, r: number): Rect => ({ x0: x - r, z0: z - r, x1: x + r, z1: z + r });
const boardRect = (b: BoardSpec): Rect => {
  const [x, z] = [b.cols / 2, b.rows / 2].map((half) => half * pitchOf(b) + 0.6);
  return { x0: -x, z0: -z, x1: x, z1: z };
};
const wordsRect = ({ box: [x, z, w, h], turn = 0 }: Words): Rect => {
  const [c, s] = [Math.abs(Math.cos(turn)), Math.abs(Math.sin(turn))];
  const [dx, dz] = [w * c + h * s + 0.8, w * s + h * c + 0.8];
  return { x0: x - dx, z0: z - dz, x1: x + dx, z1: z + dz };
};
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Ground, light, sky, leaf shadows and props of one of the places. */
export class Environment {
  readonly group = new THREE.Group();
  look: Look = { dust: new THREE.Color(), dustAmount: 1, mark: new THREE.Color(), markLight: false, dark: false };
  readonly sun = new THREE.DirectionalLight();
  private hemi = new THREE.HemisphereLight();
  private lamp = new THREE.PointLight();
  private lanterns: Lanterns;
  /** ground on which only one of their two shadows has been drawn anew so far */
  private half: Rect | null = null;
  /** how much light reaches things in the open */
  private lit = new THREE.Color();
  private marks = blankMarks();
  private view = view();
  private folds = new Folds();
  private painter: Painter;
  private contact!: Contact;
  /** there is neither of them before a scene has been set */
  private ground: Ground | null = null;
  private props: Props | null = null;
  private crown: Canopy | null = null;
  private sky: SkyMap | null = null;
  /** stones and threads, which are somebody else's, and the props */
  private things = new Casters();
  private litter = new Casters();
  id: SceneId = 'loess';
  private place!: Place;
  private clear: Clear = { x: 6.9, z: 3.9 };
  private board: BoardSpec | null = null;
  private words: Words | null = null;
  private drawing: { board?: Drawing; words?: Drawing } = {};
  private takes = 0;
  private time = 0;
  /** seconds since the props last moved */
  private rest = 0;
  /** seconds until props that had to make room have got to their new places */
  private arrival = 0;
  /** Something has been set that shows in the next picture. */
  private fresh = true;
  /** kept for the sake of their programs until the quality has been changed */
  private spare: { dispose(): void }[] = [];
  /** programs with which the ground, the sky and the crown of the tree are painted */
  private brushes = new Set<Program>();
  /** programs with which something has been drawn */
  private used = new WeakSet<Program>();
  /** samples per pixel of the canvas; asking for it later would mean waiting for all that is being drawn */
  private samples: number;
  private sight = new THREE.Vector3();
  /** what was to be seen when it was last decided what stands in the picture */
  private seen: Sight | null = null;

  constructor(
    private renderer: THREE.WebGLRenderer,
    private scene: THREE.Scene,
    private camera: THREE.PerspectiveCamera,
    private o: { quality: Quality; still: boolean; coarse?: boolean },
  ) {
    renderer.debug.checkShaderErrors = import.meta.env.DEV; // which means to wait for every program
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate = false; // see `update`
    renderer.toneMapping = TONE;
    shadeFor(o.quality);
    const gl = renderer.getContext();
    this.samples = gl.getParameter(gl.SAMPLES);
    this.painter = new Painter(renderer, o.quality, this.marks, o.coarse);
    look(this.view, this.painter);
    this.sun.castShadow = true;
    this.sun.shadow.bias = -0.00012;
    this.sun.shadow.normalBias = 0.003;
    this.lamp.castShadow = true;
    this.lamp.shadow.camera.near = 0.3;
    this.lamp.shadow.camera.far = 20;
    this.lamp.shadow.bias = -0.0009;
    this.lamp.shadow.normalBias = 0.012;
    this.lamp.shadow.radius = 2;
    for (const l of [this.sun, this.lamp, this.hemi]) l.layers.enable(LAYER);
    this.lanterns = new Lanterns(renderer);
    this.shadows();
    this.group.add(this.sun, this.sun.target, this.hemi);
    this.scene.add(this.group);
    renderer.domElement.addEventListener('webglcontextrestored', this.restore);
  }

  /** Whatever had been painted is gone when the browser has taken the graphics context away and given it back. */
  private restore = () => {
    this.painter.dispose();
    this.painter = new Painter(this.renderer, this.o.quality, this.marks, this.o.coarse);
    look(this.view, this.painter);
    this.used = new WeakSet();
    this.shadows();
    if (this.ground) this.setScene(this.id);
  };

  /** Which place this is. It has to be there already, see places.ts. */
  setScene(id: SceneId) {
    this.id = id;
    this.place = places.get(id);
    const m = MOODS[id];
    const d = new THREE.Vector3(...m.sun).normalize();
    this.sun.color.set(m.sunlight);
    this.sun.intensity = m.power;
    this.hemi.color.set(m.above);
    this.hemi.groundColor.set(m.below);
    this.hemi.intensity = m.ambient;
    this.hemi.position.set(...m.open);
    this.lit.copy(this.sun.color).multiplyScalar(m.power * d.y).add(this.hemi.color.clone().multiplyScalar(m.ambient)).multiplyScalar(1 / Math.PI);
    this.renderer.toneMappingExposure = m.exposure;
    this.look.dust.set(m.look.dust);
    this.look.mark.set(m.look.mark);
    Object.assign(this.look, { dustAmount: m.look.dustAmount, markLight: m.look.markLight, dark: m.look.dark });

    const u = shadeUniforms;
    u.shU.value.crossVectors(UP, d).normalize();
    u.shV.value.crossVectors(d, u.shU.value).normalize();
    u.shForm.value.set(m.crown[0], m.branch[0], m.crown[1], m.branch[1]);
    u.shEdge.value.set(...m.shade);
    u.shEave.value.set(...(m.eave ?? [0, 0, 0, 0]));
    u.shNight.value = m.lamp || m.lanterns ? 1 : 0;
    const v = this.view;
    v.gHaze.value.set(m.haze);
    v.gAirAt.value.set(...m.air);
    v.gForm.value.set(...m.form);
    this.sun.castShadow = !m.lamp && !m.lanterns;
    this.group.remove(this.lamp, this.lanterns.group);
    this.look.lamp = m.lamp && this.lamp.position;
    if (m.lamp) {
      this.lamp.color.set(m.lamp.colour);
      this.lamp.decay = m.lamp.decay;
      this.lamp.distance = m.lamp.reach;
      this.lamp.shadow.intensity = m.lamp.shadow;
      this.lamp.position.set(0, 0, 0); // nowhere yet, so that the ground is lit from its new place
      this.group.add(this.lamp);
    }
    if (m.lanterns) {
      this.lanterns.hang(m.lanterns);
      this.group.add(this.lanterns.group);
    }
    this.painter.set(this.place.ground, m.lanterns ? new THREE.Vector4(...m.lanterns.hang[0].at, 1) : new THREE.Vector4(d.x, d.y, d.z, 0), 0.3, 1);

    // Drivers build programs at the same time as we draw leaves and model cups, so they are given theirs first.
    this.painter.compile();
    this.sky?.dispose();
    this.sky = new SkyMap(this.renderer, m.sky, d);
    this.scene.environment = this.sky.texture;
    this.crown?.dispose();
    this.crown = new Canopy(this.renderer, this.place.tree);
    u.shTex.value = this.crown.texture;
    this.brushes = new Set(this.programs);
    this.furnish();
  }

  /**
   * Builds the programs that `setQuality(q)` will ask for while the picture goes on, for on a
   * slow machine that takes seconds. `more` is whatever else will be shown then, made for `q`.
   */
  async prepare(q: Quality, more: THREE.Object3D[] = []): Promise<void> {
    const now = this.o.quality;
    if (q === now || !this.ground) return;
    const others = this.scene.children.filter((o) => o !== this.group);
    const [contact, ground, props] = [new Contact(this.renderer, q), this.groundFor(q), this.propsFor(q)];
    this.shadeAs(q, others);
    contact.compile();
    ground.compile(this.scene);
    for (const o of [ground.group, props.group, ...others, ...more]) this.renderer.compile(o, this.camera, this.scene);
    this.shadeAs(now, others);
    this.discard();
    this.spare = [contact, ground, props];
    await this.built();
    shadeFor(q);
    ground.plate?.develop(this.scene);
    shadeFor(now);
    await this.rehearse([ground.group, props.group, ...more], q);
  }

  /** Has the programs of new things built and tried out while the picture goes on. */
  admit(things: THREE.Object3D[]): Promise<void> {
    return this.rehearse(things);
  }

  private discard() {
    for (const x of this.spare.splice(0)) x.dispose();
  }

  /** Has things shaded in the way that belongs to `q`. */
  private shadeAs(q: Quality, things: THREE.Object3D[]) {
    shadeFor(q);
    for (const t of things) t.traverse((o) => {
      for (const m of [(o as THREE.Mesh).material ?? []].flat()) m.needsUpdate = true;
    });
  }

  /** Changes how much picture there is, and with it what it costs. `ready` tells when it can be drawn. */
  setQuality(q: Quality) {
    if (q === this.o.quality) return;
    this.o.quality = q;
    this.shadeAs(q, this.scene.children.filter((o) => o !== this.group));
    // On the way down from the middle what has been painted can stay: only painting something new costs more.
    const old = this.painter;
    if (q !== old.quality && !(q === 'low' && old.quality === 'mid')) {
      this.painter = new Painter(this.renderer, q, this.marks, this.o.coarse);
      this.painter.like(old);
      this.painter.compile();
      this.brushes = new Set(this.programs);
      look(this.view, this.painter);
      old.dispose();
    }
    this.shadows();
    if (this.ground) this.furnish();
    this.discard();
  }

  /** With reduced motion nothing moves by itself. */
  setStill(still: boolean) {
    if (still === this.o.still) return;
    this.o.still = still;
    if (this.props) this.strew();
    this.setClear(this.clear);
  }

  /** Makes room for the shadows. */
  private shadows() {
    const { quality } = this.o;
    for (const [l, size] of [[this.sun, SHADOWS[quality].sun], [this.lamp, SHADOWS[quality].lamp]] as const) {
      l.shadow.mapSize.setScalar(size);
      l.shadow.dispose();
      l.shadow.map = null;
    }
    this.lanterns.size(quality);
    this.contact?.dispose();
    this.contact = new Contact(this.renderer, quality);
    this.contact.compile();
    this.view.coMap.value = this.contact.map.texture;
  }

  /** Puts everything in its place that depends on where we are and on the quality. */
  private furnish() {
    this.ground = this.swap(this.ground, this.groundFor(this.o.quality));
    this.survey();
    this.strew();
    this.setClear(this.clear);
  }

  private groundFor(q: Quality) {
    return new Ground(this.renderer, this.view, this.folds, this.place.table, q, this.lit);
  }

  private propsFor(q: Quality) {
    // On a slow machine only a flame is alive.
    const props = createProps(this.place, q, { still: this.o.still || (q === 'low' && !MOODS[this.id].lamp) });
    if (this.words) props.setWords(this.words.box, this.words.turn ?? 0);
    if (this.seen) props.setSight(this.seen);
    props.setClear(this.clear);
    return props;
  }

  private strew() {
    this.props = this.swap(this.props, this.propsFor(this.o.quality));
  }

  /** Puts `now` in the place of `old`, and lets it take over the programs that both use. */
  private swap<T extends Ground | Props>(old: T | null, now: T): T {
    this.group.add(now.group);
    this.renderer.compile(now.group, this.camera, this.scene);
    old?.dispose();
    return now;
  }

  /**
   * Resolves when the next picture, and everything that may show up later, can be drawn without
   * a pause. Programs are built side by side, and the ground is painted a little at a time. It leaves
   * off as soon as nobody has `wanted` this place any more.
   */
  async ready(wanted = () => true): Promise<void> {
    this.ground?.compile(this.scene);
    this.renderer.compile(this.scene, this.camera);
    await this.built(this.brushes, wanted);
    if (!wanted()) return;
    // The rest is still being built, and so can be what has come in the meantime.
    this.order(this.scene.children);
    this.sky?.paint();
    this.crown?.paint();
    for (let n = 4; this.painter.left && wanted(); ) n = await this.little(n, () => this.painter.flush(n, 0));
    await this.rehearse(this.scene.children, this.o.quality, wanted);
    await this.built(undefined, wanted);
    if (!wanted()) return;
    this.update(0, this.time);
    this.fresh = true;
  }

  private get programs(): Program[] {
    return this.renderer.info.programs as unknown as Program[];
  }

  /** The programs of one thing, undefined where they have not been asked for or are gone. */
  private programsOf(o: THREE.Object3D) {
    const { properties } = this.renderer;
    return [(o as THREE.Mesh).material ?? []].flat().map((m) => (properties.get(m) as { currentProgram?: Program }).currentProgram);
  }

  /** Starts building the programs of whatever has none. */
  private order(things: THREE.Object3D[]) {
    for (const t of things) t.traverse((o) => {
      if (this.programsOf(o).includes(undefined)) this.renderer.compile(o, this.camera, this.scene);
    });
  }

  /** Waits for the programs under construction, or for some of them. */
  private async built(some?: Set<Program>, wanted = () => true) {
    const gl = this.renderer.getContext();
    const those = () => this.programs.filter((p) => !some || some.has(p));
    while (!gl.isContextLost() && wanted() && !those().every((p) => p.isReady())) await pause(5);
    if (!wanted()) return;
    // three asks for a list of its uniforms when a program is first used. The answer is only quick while nothing is being drawn.
    for (const p of those()) if (!gl.isContextLost()) p.getUniforms();
  }

  /** Does `n` things, waits until they are done, and returns how many the machine can manage in a moment. */
  private async little(n: number, things: () => void): Promise<number> {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const t = performance.now();
    things();
    const done = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)!;
    gl.flush();
    do await pause(1);
    while (gl.getSyncParameter(done, gl.SYNC_STATUS) === gl.UNSIGNALED);
    gl.deleteSync(done);
    return Math.max(1, Math.min(64, Math.round((n * 14) / (performance.now() - t))));
  }

  /**
   * A driver finishes a program only when something is drawn with it for the first time, and
   * everything stands still meanwhile. So whatever is new among `things` is drawn once where
   * nobody sees it. They have been made for quality `q`.
   */
  private async rehearse(things: THREE.Object3D[], q = this.o.quality, wanted = () => true) {
    if (!wanted()) return;
    const { renderer: r, scene } = this;
    let queue: THREE.Object3D[] = [];
    this.order(things);
    for (const t of things) t.traverse((o) => {
      const unused = this.programsOf(o).filter((p) => p && !this.used.has(p));
      for (const p of unused) this.used.add(p!);
      if (unused.length) queue.push(o);
    });
    if (!queue.length) return;
    // It has to be made like the canvas in every way, or the driver would begin again there.
    const hall = new THREE.WebGLRenderTarget(4, 4, { samples: this.samples, stencilBuffer: true, internalFormat: 'RGBA8' });
    hall.texture.colorSpace = THREE.SRGBColorSpace;
    Object.assign(hall, { isXRRenderTarget: true });
    const eye = this.camera.clone();
    eye.layers.set(LAYER);
    const show = (o: THREE.Object3D) => {
      const culled = o.frustumCulled;
      const up: THREE.Object3D[] = [];
      let root = o;
      for (let p: THREE.Object3D | null = o; p; p = p.parent) {
        root = p;
        if (!p.visible) up.push(p);
        p.visible = true;
      }
      if (root !== scene) scene.add(root);
      o.frustumCulled = false;
      o.layers.enable(LAYER);
      shadeFor(q); // three asks for the program once more when it is first used
      r.setRenderTarget(hall);
      r.render(scene, eye);
      r.setRenderTarget(null);
      shadeFor(this.o.quality);
      o.layers.disable(LAYER);
      o.frustumCulled = culled;
      if (root !== scene) scene.remove(root);
      for (const p of up) p.visible = false;
    };
    for (let n = 1; queue.length && wanted() && !r.getContext().isContextLost(); ) {
      const now = queue.filter((o) => this.programsOf(o).every((p) => p?.isReady())).slice(0, n);
      if (now.length) {
        for (const o of now) for (const p of this.programsOf(o)) p?.getUniforms(); // see `built`
        n = await this.little(n, () => now.forEach(show));
      } else await pause(5);
      // Some may have been thrown away while we were waiting.
      queue = queue.filter((o) => !now.includes(o) && !this.programsOf(o).includes(undefined));
    }
    // What has not had its turn yet may be needed in the next place, too.
    for (const o of queue) for (const p of this.programsOf(o)) if (p) this.used.delete(p);
    hall.dispose();
  }

  /** `null` rubs the board out. */
  setBoard(b: BoardSpec | null, { draw = 0, onStroke }: DrawOptions = {}): Promise<void> {
    const same = b && this.board && (Object.keys(b) as (keyof BoardSpec)[]).every((k) => b[k] === this.board![k]);
    if (same && !draw) return Promise.resolve();
    this.drawing.board?.stop();
    delete this.drawing.board;
    const { painter: p, marks: m } = this;
    const old = this.board;
    this.board = b && { ...b };
    this.survey();
    if (draw) this.takes++;
    const strokes = b ? boardStrokes(b, m, this.takes) : [];
    if (!draw) {
      lay(b, m);
      for (const s of strokes) s.go(1);
      for (const r of [old, b]) if (r) p.touch(boardRect(r));
      return Promise.resolve();
    }
    if (old) strokes.unshift(wipe(boardRect(old), 'x', m, () => lay(b, m)));
    else lay(b, m);
    this.drawing.board = new Drawing(strokes, draw, onStroke);
    return this.drawing.board.done;
  }

  /** Carves words into the ground. */
  setWords(w: Words | null, { draw = 0, onStroke }: DrawOptions = {}): Promise<void> {
    this.drawing.words?.stop();
    delete this.drawing.words;
    const { painter: p, marks: m } = this;
    const old = this.words;
    this.words = w && { ...w, box: [...w.box] };
    this.survey();
    this.props?.setWords(w && w.box, w?.turn ?? 0);
    this.hurry();
    if (!w) {
      if (!old) return Promise.resolve();
      const gone = () => m.uWordsRun.value.set(0, 0);
      if (!draw) {
        gone();
        p.touch(wordsRect(old));
        return Promise.resolve();
      }
      this.drawing.words = new Drawing([wipe(wordsRect(old), 'y', m, gone)], draw, onStroke);
      return this.drawing.words.done;
    }
    m.uWords.value = w.tex;
    m.uWordsBox.value.set(...w.box);
    m.uWordsDown.value.set(Math.sin(w.turn ?? 0), Math.cos(w.turn ?? 0));
    m.uWipe.value.y = HIDDEN;
    m.uWordsRun.value.set(draw ? 0 : 1e3, 1);
    if (old) p.touch(wordsRect(old));
    p.touch(wordsRect(w));
    if (!draw) return Promise.resolve();
    this.drawing.words = new Drawing(wordStrokes(w.tex.userData.written as Written, m), draw, onStroke);
    return this.drawing.words.done;
  }

  private survey() {
    this.folds.drawnOn([...(this.board ? [boardRect(this.board)] : []), ...(this.words ? [wordsRect(this.words)] : [])], this.o.quality);
  }

  /** Watching props glide to their new places is too dear for a slow machine: there they arrive at once. */
  private hurry() {
    this.fresh = true;
    if (this.o.quality === 'low') this.props?.update(9, this.time);
  }

  setClear(c: Clear) {
    this.clear = { ...c };
    this.contact.half = this.view.coHalf.value = Math.max(c.x, c.z) + 0.8;
    this.ground?.setClear(c);
    this.props?.setClear(c);
    this.hurry();
    this.aim();
    this.arrival = 1;
    const flame = this.props?.flame;
    if (!flame) return;
    const at = flame.clone();
    at.y += MOODS[this.id].lamp!.lift;
    if (at.equals(this.lamp.position)) return;
    this.lamp.position.copy(at);
    // The furrows throw shadows away from the lamp, wherever it has been put.
    this.painter.set(this.place.ground, new THREE.Vector4(...at.toArray(), 1), 0.5, 0.2);
  }

  /**
   * Tells where the camera is going to come to rest, the shape of the window and what bars cover of it, so that nothing
   * large is left at the edge of the picture of which only a sliver would show. `atOnce` if the camera is there already.
   */
  setSight(from: Pose, aspect: number, atOnce = false, bars: Bars = { top: 0, bottom: 0 }) {
    const eye = new THREE.PerspectiveCamera(from.fov, aspect, 0.1, 500);
    apply(eye, from);
    const old = this.seen?.eye;
    // In the middle of a game the camera gives way a little whenever a line of text breaks. Nothing is moved for that.
    if (old?.aspect === aspect && old.quaternion.angleTo(eye.quaternion) < 0.01 && old.position.distanceTo(eye.position) < 0.025 * from.distance) return;
    this.seen = new Sight(eye, bars);
    this.props?.setSight(this.seen, atOnce);
    this.hurry();
    this.arrival = 1;
  }

  /** Fits the shadow map round the playing area and the props that lie not too far from it. */
  private aim() {
    const { sun, clear, props } = this;
    const { sun: from, room } = MOODS[this.id];
    sun.position.set(...from).normalize().multiplyScalar(20);
    const cam = sun.shadow.camera;
    cam.position.copy(sun.position);
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld();
    const box = new THREE.Box3();
    const ball = new THREE.Sphere();
    const cover = (x: number, y: number, z: number, r: number) => {
      ball.center.set(x, y, z).applyMatrix4(cam.matrixWorldInverse);
      box.expandByPoint(ball.center.clone().addScalar(r)).expandByPoint(ball.center.subScalar(r));
    };
    for (const x of [-1, 1]) for (const z of [-1, 1]) for (const y of [0, 2]) cover(x * (clear.x + 1.2), y, z * (clear.z + 1.2), 0);
    const at = new THREE.Matrix4();
    props?.group.updateMatrixWorld();
    props?.group.traverseVisible((o) => {
      if (!(o instanceof THREE.Mesh) || !o.castShadow) return;
      if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
      for (let i = 0; i < (o instanceof THREE.InstancedMesh ? o.count : 1); i++) {
        if (o instanceof THREE.InstancedMesh) o.getMatrixAt(i, at);
        else at.identity();
        const { center: c, radius } = ball.copy(o.geometry.boundingSphere!).applyMatrix4(at.premultiply(o.matrixWorld));
        // What is high up is on its way down, and will lie somewhere else.
        if (c.y < 2 && Math.abs(c.x) < clear.x + room && Math.abs(c.z) < clear.z + room) cover(c.x, c.y, c.z, radius);
      }
    });
    Object.assign(cam, { left: box.min.x, right: box.max.x, bottom: box.min.y, top: box.max.y, near: Math.max(0.1, -box.max.z - 4), far: -box.min.z + 2 });
    cam.updateProjectionMatrix();
    this.things.forget();
  }

  /** The ground on which something at `at` of radius `r` shows: under it, and where its shadow falls. */
  private cast = (at: THREE.Vector3, r: number): Rect => {
    const under = square(at.x, at.z, r + 1);
    const top = at.y + r;
    const lamps = MOODS[this.id].lanterns ? this.lanterns.lights : this.props?.flame ? [this.lamp] : [];
    if (!lamps.length) {
      const s = this.sun.position;
      return join(under, square(at.x - (s.x / s.y) * top, at.z - (s.z / s.y) * top, r));
    }
    return lamps.reduce((on, { position: l }) => {
      const k = l.y / Math.max(l.y / 8, l.y - top);
      return join(on, square(l.x + (at.x - l.x) * k, l.z + (at.z - l.z) * k, r * k));
    }, under);
  };

  /** Lets the wind and the drawing go on. Returns false if the picture has not changed, apart from what the camera does. */
  update(dt: number, time: number): boolean {
    const { quality, still } = this.o;
    const { painter, ground, props, lamp } = this;
    if (!ground || !props) return false;
    this.sky?.paint();
    this.crown?.paint();
    const slow = quality === 'low';
    this.time = time;
    let changed = this.fresh;
    this.fresh = false;

    for (const k of ['board', 'words'] as const) if (this.drawing[k]?.update(dt, (r) => painter.touch(r))) delete this.drawing[k];
    const drawn = painter.flush();
    const painted = ground.paint();
    ground.seenFrom(Math.asin(-this.camera.getWorldDirection(this.sight).y));

    // The leaves hang still on a slow machine, so that the ground can be painted once.
    const t = still || slow ? 5 : time;
    // The wind comes in long breaths, and each one passes.
    const gust = 0.5 + 0.3 * Math.sin(t * 0.21) + 0.2 * Math.sin(t * 0.47 + 1.3);
    shadeUniforms.shWind.value.set(0.55 * gust + 0.1 * Math.sin(t * 0.9), 0.3 * gust + 0.08 * Math.sin(t * 0.73 + 2), t * 1.25 + 0.6 * Math.sin(t * 0.21), 0.05 + 0.13 * gust);
    shadeUniforms.shDrift.value.set(-t * 0.021, t * 0.008, 1.25, 1.6);

    this.rest += dt;
    if (!still && (slow ? props.flame && this.rest > FLICKER : true)) {
      props.update(this.rest, time);
      this.rest = 0;
      changed = true;
    }
    const { lanterns: hung } = MOODS[this.id];
    if (hung) this.lanterns.swing(still || slow ? null : time);

    if (this.arrival > 0 && (this.arrival -= dt) <= 0) this.aim();
    // Shadows are only drawn again when something that throws one has moved.
    this.scene.updateMatrixWorld();
    const moved = this.things.look(this.scene.children.filter((o) => o !== this.group), this.cast);
    const strewn = this.litter.look([props.group], this.cast);
    const throwers = hung ? this.lanterns.turn(moved || strewn) : moved || strewn ? [props.flame ? lamp : this.sun] : [];
    throwers.forEach((l, i) => {
      const draw = () => this.contact.update(this.scene, this.camera, props.group, l, moved && !i);
      if (l instanceof THREE.SpotLight) this.lanterns.draw(l, draw);
      else draw();
    });

    const { plate } = ground;
    const power = MOODS[this.id].lamp?.power ?? 0;
    if (plate) {
      for (const r of [drawn, this.half]) if (r) plate.touch(r);
      this.half = null;
      for (const c of [this.things, this.litter]) {
        const on = c.litter ? BEYOND : c.where;
        if (!on) continue;
        plate.touch(on);
        if (hung && this.lanterns.waiting) this.half = join(this.half, on);
      }
      lamp.intensity = power;
      plate.develop(this.scene);
      plate.flicker(props.flame ? props.glow : 1);
    }
    lamp.intensity = power * props.glow;
    return changed || !!drawn || painted || throwers.length > 0;
  }

  dispose() {
    this.drawing.board?.stop();
    this.drawing.words?.stop();
    this.discard();
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.restore);
    for (const x of [this.props, this.ground, this.folds, this.painter, this.contact, this.crown, this.sky, this.sun, this.lamp, this.lanterns]) x?.dispose();
    this.scene.remove(this.group);
  }
}
