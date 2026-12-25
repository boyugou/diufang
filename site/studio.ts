// Where the photographs of the site are taken: the scenes of the game, set up as they are needed. site/pictures.mjs
// asks for them and writes them down. The camera, the stones and the ground are those of src/scene.
import * as THREE from 'three';
import { pose } from '../src/scene/camera';
import { MOODS } from '../src/scene/env/moods';
import { wordTexture } from '../src/scene/ground';
import type { MarkKind } from '../src/scene/marks';
import { sets } from '../src/scene/pieces';
import { places } from '../src/scene/places';
import { shadeUniforms } from '../src/scene/shade';
import { Stage } from '../src/scene/stage';
import type { PieceId, SceneId } from '../src/scene/types';

// A studio looks behind the scenes, which the types of the stage do not allow.
type Any = any;

type Heap = [x: number, z: number, w: number, d: number];

export interface Frame {
  /** the finished picture, in pixels */
  w: number;
  h: number;
  scene?: SceneId;
  pieces?: PieceId;
  /** rows of points: `.` empty, `a` and `b` the two sides, `A` and `B` their dead stones */
  cells: string;
  palace?: boolean;
  hand?: [number, number];
  lost?: [number, number];
  /** target x and z, distance, azimuth and elevation in degrees, field of view */
  from: [number, number, number, number, number, number];
  /** upright, with the cup and the bowl behind the board */
  tall?: boolean;
  /** where the stones of the two sides wait: middle x and z, half width and half depth */
  heaps?: [Heap, Heap];
  /** 丢方 carved into the ground: centre x and z, half width, and how it is turned */
  words?: [number, number, number, number];
  marks?: [MarkKind, number][];
  /** stones in the air: which point, how high, and how far it leans */
  lifted?: [number, number, number][];
  /** squares and lines with a thread around them */
  ties?: number[][];
  /** changes to the hour of the day */
  mood?: object;
  /** how far the shade of the tree is pushed aside, in the plane that faces the sun */
  shade?: [number, number];
  /** no cups, leaves and grass */
  swept?: boolean;
}

const KEPT = Object.fromEntries(Object.entries(MOODS).map(([k, m]) => [k, { ...m }]));
let stage: Any;

/** The wind leans the tree a little. Here it can lean it as far as the picture wants. */
let push = [0, 0];
const wind = shadeUniforms.shWind.value as THREE.Vector4;
wind.set = (x, y, z, w) => THREE.Vector4.prototype.set.call(wind, x + push[0], y + push[1], z, w) as THREE.Vector4;

async function open(f: Frame) {
  if (stage) {
    stage.renderer.setAnimationLoop(null);
    stage.dispose();
    stage.renderer.forceContextLoss();
  }
  document.querySelector('#host')?.remove();
  const { scene = 'loess', pieces = 'stone' } = f;
  await Promise.all([places.bring(scene), sets.bring(pieces)]);
  Object.assign(MOODS[scene], KEPT[scene], f.mood);
  push = f.shade ?? [0, 0];
  // The window has two pixels to a point, so the picture is taken twice as large and scaled down.
  const host = Object.assign(document.createElement('div'), { id: 'host', style: `width:${f.w}px;height:${f.h}px` });
  document.body.append(host);
  stage = new Stage(host, { quality: 'high', sharp: 'full', rate: 60, still: true, scene, pieces });
  stage.reframe = () => {};
  stage.makeRoom = () => false;
  stage.layout.portrait = !!f.tall;
  if (f.heaps) stage.layout.heap = (holder: 0 | 1) => {
    const [x, z, w, d] = f.heaps![holder];
    return { x, z, w, d };
  };
  const rows = f.cells.trim().split(/\s+/);
  const board = { cols: rows[0].length, rows: rows.length, palace: !!f.palace, corners: true };
  const from = pose(...f.from);
  Object.assign(stage, { from, to: from, travel: { k: 1, seconds: 1 } });
  stage.env.setSight(from, f.w / f.h, true);
  stage.setBoard(board);
  if (f.words) {
    await document.fonts.load('100px Earth', '丢方');
    const [x, z, w, turn] = f.words;
    stage.env.setWords({ tex: wordTexture('丢方', 'Earth').tex, box: [x, z, w, (w / 2) * 1.28], turn: (turn * Math.PI) / 180 });
  }
  const cells = [...rows.join('')].map((c) => '.abAB'.indexOf(c));
  stage.arrange({ cells, hand: f.hand ?? [0, 0], lost: f.lost ?? [0, 0] });
  await stage.ready();
  stage.renderer.setAnimationLoop(null);
  hidden = f.swept ? [stage.env.props.group] : [];
  tie(f.ties ?? []);
  mark(f.marks ?? []);
  for (const [p, high, lean] of f.lifted ?? []) {
    const { mesh } = stage.stones.at(p);
    mesh.position.y += high;
    mesh.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0.6, 0, 0.8), lean));
  }
}
function tie(shapes: number[][]) {
  void stage.play(shapes.map((cells) => ({ t: 'form', cells, by: cells[0], big: false })));
  stage.time.finish();
}
function mark(marks: [MarkKind, number][]) {
  stage.mark(marks.map(([kind, p]) => ({ kind, p })));
}

type Pen = OffscreenCanvasRenderingContext2D;
const sheet = (w: number, h: number): Pen => new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true })!;

/** What does not show in the next pictures. Drawing the shadows brings the cups and leaves back, so they are hidden last. */
let hidden: Any[] = [];

async function snap(w: number, h: number): Promise<Pen> {
  for (let i = 0; i < 6; i++) {
    await new Promise(requestAnimationFrame);
    stage.env.update(0, stage.clock);
  }
  stage.marks.update(1);
  for (const o of hidden) o.visible = false;
  stage.renderer.render(stage.scene, stage.camera);
  const x = sheet(w, h);
  x.imageSmoothingQuality = 'high';
  x.drawImage(stage.canvas, 0, 0, w, h);
  return x;
}

/** As base64, for the way out of the browser. */
async function file(x: Pen, type = 'image/png', quality = 1) {
  const bytes = new Uint8Array(await (await x.canvas.convertToBlob({ type, quality })).arrayBuffer());
  let s = '';
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(s);
}

/** A thing that will be moved on the page: the stone on a point, the thread, or a mark. */
export type Thing = { name: string } & ({ stone: number } | { thread: number; frames: number } | { ring: number; kind: MarkKind });
/** Where it lies in the picture and in the sheet of all the things, in pixels of each. */
export interface Place {
  at: [x: number, y: number, w: number, h: number];
  sheet: [x: number, y: number];
  frames?: number;
}

const light = (d: Uint8ClampedArray, i: number) => d[i] + d[i + 1] + d[i + 2] + 1;
const pixels = async (f: Frame) => (await snap(f.w, f.h)).getImageData(0, 0, f.w, f.h).data;

/** What is behind a thing gets darker by this much. */
function shade(dark: Uint8ClampedArray, bare: Uint8ClampedArray, { w, h }: Frame) {
  const x = sheet(w, h);
  const d = x.createImageData(w, h);
  for (let i = 0; i < dark.length; i += 4) d.data[i + 3] = 255 * Math.max(0, 1 - light(dark, i) / light(bare, i) - 0.05);
  x.putImageData(d, 0, 0);
  // The grain of the ground stays with the ground.
  const y = sheet(w, h);
  y.filter = `blur(${Math.max(w, h) / 1100}px)`;
  y.drawImage(x.canvas, 0, 0);
  y.filter = 'none';
  return y;
}
/** Leaves things out of the picture. With `hide`, what is behind them is left out as well. */
function unseen(things: Any[], yes: boolean, hide = false) {
  for (const o of things) for (const m of [o.material].flat()) Object.assign(m, { colorWrite: !yes, depthWrite: !yes || hide });
}
/** Whatever looks the same before black and white covers what is behind it. `front` may hide a part of it. */
async function alone(f: Frame, show: Any[], front: Any[] = []) {
  const all: Any[] = [stage.env.ground.group, stage.env.props.group, stage.marks.mesh, stage.names.mesh, stage.dust.points, ...stage.stones.bodies.map((b: Any) => b.mesh), ...stage.stones.threads.map((t: Any) => t.mesh)];
  const was = all.map((o) => o.visible);
  const [back, before] = [stage.scene.background, hidden];
  for (const o of all) o.visible = show.includes(o) || front.includes(o);
  hidden = all.filter((o) => !o.visible);
  unseen(front, true, true);
  stage.scene.background = new THREE.Color('#000');
  const black = await pixels(f);
  stage.scene.background = new THREE.Color('#fff');
  const white = await pixels(f);
  stage.scene.background = back;
  unseen(front, false);
  hidden = before;
  all.forEach((o, i) => (o.visible = was[i]));
  const x = sheet(f.w, f.h);
  const d = x.createImageData(f.w, f.h);
  for (let i = 0; i < black.length; i += 4) {
    const cover = Math.min(1, Math.max(0, 1 - (white[i + 1] - black[i + 1]) / 255));
    if (cover < 0.02) continue;
    for (let k = 0; k < 3; k++) d.data[i + k] = Math.min(255, black[i + k] / cover);
    d.data[i + 3] = 255 * cover;
  }
  x.putImageData(d, 0, 0);
  return x;
}
/** The smallest box around everything that can be seen, with a little air. */
function around(x: Pen, seen = 10): [number, number, number, number] {
  const { width: w, height: h } = x.canvas;
  const d = x.getImageData(0, 0, w, h).data;
  let [x0, y0, x1, y1] = [w, h, 0, 0];
  for (let y = 0, i = 3; y < h; y++)
    for (let a = 0; a < w; a++, i += 4) if (d[i] > seen) [x0, y0, x1, y1] = [Math.min(x0, a), Math.min(y0, y), Math.max(x1, a), Math.max(y1, y)];
  [x0, y0] = [Math.max(0, x0 - 3), Math.max(0, y0 - 3)];
  return [x0, y0, Math.min(w, x1 + 4) - x0, Math.min(h, y1 + 4) - y0];
}

function narrower(x: Pen, w: number) {
  const { width, height } = x.canvas;
  if (w === width) return x;
  const y = sheet(w, Math.round((height * w) / width));
  y.imageSmoothingQuality = 'high';
  y.drawImage(x.canvas, 0, 0, w, y.canvas.height);
  return y;
}

export const studio = {
  /** One picture in several widths. */
  async shot(f: Frame, widths: number[] = [f.w], type?: string, quality?: number) {
    await open(f);
    const x = await snap(f.w, f.h);
    return Promise.all(widths.map((w) => file(narrower(x, w), type, quality)));
  },

  /**
   * A picture without some of the things in it, and these on a sheet of their own, each stone apart from its shadow, so
   * that a page can let them fall, or take them away.
   */
  async layers(f: Frame, things: Thing[], widths: number[], quality: [number, number]) {
    await open(f);
    const find = (t: Thing): Any => ('stone' in t ? stage.stones.at(t.stone).mesh : 'thread' in t ? stage.stones.threads[t.thread].mesh : null);
    const objects = things.map(find);
    for (const o of objects) if (o) o.visible = false;
    const ground = await snap(f.w, f.h);
    const bare = ground.getImageData(0, 0, f.w, f.h).data;

    const cuts: { name: string; at: [number, number, number, number]; pictures: Pen[] }[] = [];
    const keep = (name: string, pictures: Pen[], seen?: number) => {
      const boxes = pictures.map((p) => around(p, seen));
      const [x, y] = [0, 1].map((k) => Math.min(...boxes.map((b) => b[k])));
      const [w, h] = [Math.max(...boxes.map((b) => b[0] + b[2])) - x, Math.max(...boxes.map((b) => b[1] + b[3])) - y];
      cuts.push({ name, at: [x, y, w, h], pictures });
    };
    for (const [i, t] of things.entries()) {
      const o = objects[i];
      if ('ring' in t) {
        mark([[t.kind, t.ring]]);
        const it = await alone(f, [stage.marks.mesh]);
        mark([]);
        stage.marks.update(9);
        keep(t.name, [it]);
        continue;
      }
      /** The ground with the shadow of the thing on it, but not the thing. */
      const under = async () => {
        o.visible = true;
        unseen([o], true);
        const dark = await pixels(f);
        unseen([o], false);
        o.visible = false;
        return shade(dark, bare, f);
      };
      if ('stone' in t) {
        keep(`${t.name}-shadow`, [await under()], 14);
        keep(t.name, [await alone(f, [o])]);
        continue;
      }
      const thread = stage.stones.threads[t.thread];
      const frames: Pen[] = [];
      for (let n = 1; n <= t.frames; n++) {
        const k = n / t.frames;
        thread.range(0, Math.min(1, k * 1.25));
        thread.bend(Math.max(0, 1 - Math.max(0, k - 0.6) / 0.4));
        const both = await under();
        both.drawImage((await alone(f, [o], stage.stones.bodies.map((b: Any) => b.mesh))).canvas, 0, 0);
        frames.push(both);
      }
      keep(t.name, frames);
    }

    // The largest first, in rows.
    const W = Math.max(1024, ...cuts.map((c) => c.at[2] * c.pictures.length));
    const order = [...cuts].sort((a, b) => b.at[3] - a.at[3]);
    const places: Record<string, Place> = {};
    let [x, y, row] = [0, 0, 0];
    for (const { name, at, pictures } of order) {
      const w = at[2] * pictures.length;
      if (x + w > W) [x, y, row] = [0, y + row, 0];
      places[name] = { at, sheet: [x, y], ...(pictures.length > 1 && { frames: pictures.length }) };
      x += w;
      row = Math.max(row, at[3]);
    }
    const all = sheet(W, y + row);
    for (const { name, at, pictures } of cuts) {
      const [px, py] = places[name].sheet;
      pictures.forEach((p, n) => all.drawImage(p.canvas, ...at, px + n * at[2], py, at[2], at[3]));
    }
    const grounds = await Promise.all(widths.map((w) => file(narrower(ground, w), 'image/webp', quality[0])));
    return { grounds, sheet: await file(all, 'image/webp', quality[1]), size: [W, y + row], places };
  },
};
Object.assign(window, { studio });
