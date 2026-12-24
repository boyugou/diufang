// The real scene as a photographer's studio. scripts/icons.mjs takes the pictures for the app icon,
// the link preview and the loading screen here.
import * as THREE from 'three';
import { pose, type Pose } from '../src/scene/camera';
import { MOODS } from '../src/scene/env/moods';
import { wordTexture } from '../src/scene/ground';
import { Stage } from '../src/scene/stage';
import { outline, THREAD_RED } from '../src/scene/thread';

// A studio looks behind the scenes, which the types of the stage do not allow.
type Any = any;
let stage: Any;

/** Four stones around the box in the middle of a board. The seeds are pale pebbles of different kinds. */
const N = 8;
const FOUR = [27, 28, 35, 36];
const SEEDS = [9, 35, 14, 25];
/** no tree over the ground, and the sun a little lower */
const OPEN = { sun: [-0.62, 0.6, -0.5], crown: [1 / 16, 0], branch: [1 / 13, 0] };
const LOESS = { ...MOODS.loess };

function open(w: number, h: number, mood: object = {}) {
  stage?.renderer.setAnimationLoop(null);
  document.querySelector('#host')?.remove();
  const host = Object.assign(document.createElement('div'), { id: 'host', style: `width:${w}px;height:${h}px` });
  document.body.append(host);
  Object.assign(MOODS.loess, LOESS, mood);
  stage = new Stage(host, { quality: 'high', sharp: 'full', rate: 60, still: true, scene: 'loess', pieces: 'stone' });
  stage.reframe = () => {};
  return stage;
}
/** The ground with nothing on it. */
function bare(w: number, h: number, mood?: object) {
  const s = open(w, h, mood);
  s.setBoard({ cols: 3, rows: 3, palace: false, corners: true });
  s.arrange({ cells: new Array(9).fill(0), hand: [0, 0], lost: [0, 0] });
  s.env.setBoard(null);
  return s;
}
/** The camera moves with the next frame that is drawn, and where nothing stirs none would be. */
const look = (from: Pose) => Object.assign(stage, { from, to: from, travel: { k: 1, seconds: 1 }, awake: 3 });

/** A picture of `w` by `h`. The page has two pixels per point, so it is taken twice as large and scaled down. */
async function snap(w: number, h: number) {
  for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame);
  stage.env.update(0, stage.clock);
  stage.renderer.render(stage.scene, stage.camera);
  const x = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true })!;
  x.imageSmoothingQuality = 'high';
  x.drawImage(stage.canvas, 0, 0, w, h);
  return x;
}

/** As base64, for the way out of the browser. */
async function file(x: OffscreenCanvasRenderingContext2D, type = 'image/png', quality = 1) {
  const bytes = new Uint8Array(await (await x.canvas.convertToBlob({ type, quality })).arrayBuffer());
  let s = '';
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(s);
}
function shrink(from: OffscreenCanvasRenderingContext2D, size: number) {
  const x = new OffscreenCanvas(size, size).getContext('2d')!;
  x.imageSmoothingQuality = 'high';
  x.drawImage(from.canvas, 0, 0, size, size);
  return x;
}

/** Three plies of cotton along a closed line. */
function cord(line: THREE.Vector3[], r: number, material: THREE.Material) {
  const n = line.length;
  const up = new THREE.Vector3(0, 1, 0);
  const length = line.reduce((s, q, i) => s + q.distanceTo(line[(i + 1) % n]), 0);
  const turns = Math.round(length / (r * 8));
  const group = new THREE.Group();
  for (let ply = 0; ply < 3; ply++) {
    const middle = line.map((q, i) => {
      const a = ((i / n) * turns + ply / 3) * Math.PI * 2;
      const out = line[(i + 1) % n].clone().sub(line[(i - 1 + n) % n]).cross(up).normalize();
      return q.clone().addScaledVector(out, Math.cos(a) * r * 0.52).addScaledVector(up, Math.sin(a) * r * 0.52);
    });
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(middle, true), n * 2, r * 0.56, 10, true), material);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}

/** Four stones on crossing furrows, tied by the red thread. Returns what lies on the ground. */
async function motif(size: number): Promise<THREE.Object3D[]> {
  const s = open(size, size, OPEN);
  s.setBoard({ cols: N, rows: N, palace: false, corners: true });
  const { set } = s.stones;
  const make = set.make.bind(set);
  const seeds = [...SEEDS];
  set.make = (side: 0 | 1) => {
    const m = make(side, seeds.shift()!);
    // A little whiter than in the game, so that they stand out at the size of a fingertip.
    const before = m.material.onBeforeCompile;
    m.material.onBeforeCompile = (p: Any, r: Any) => {
      before(p, r);
      for (const u of ['uBody', 'uPale', 'uDark']) p.uniforms[u].value.multiplyScalar(1.22);
    };
    return m;
  };
  s.arrange({ cells: Array.from({ length: N * N }, (_, p) => +FOUR.includes(p)), hand: [0, 0], lost: [0, 0] });
  await s.ready();
  s.play([{ t: 'form', cells: FOUR, by: FOUR[0], big: false }]);
  s.time.finish();

  // Pulled tight, a thread runs along the common outline of the stones, at the height of their widest
  // place. The one in the game is as thin as a thread and would not be seen on an icon.
  const skin: THREE.Vector3[] = s.stones.bodies.flatMap(({ mesh }: Any) => {
    mesh.updateMatrixWorld();
    const p = mesh.geometry.attributes.position;
    return Array.from({ length: p.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld));
  });
  const r = 0.045;
  const at = new THREE.Path(outline(skin, r * 0.75)).closePath().getSpacedPoints(420).slice(0, -1);
  const high = at.map((q) => skin.reduce((b, v) => (Math.hypot(v.x - q.x, v.z - q.y) < Math.hypot(b.x - q.x, b.z - q.y) ? v : b)).y);
  const even = (l: number[], i: number, w: number) => Array.from({ length: 2 * w + 1 }, (_, k) => l[(i + k - w + l.length) % l.length]).reduce((a, b) => a + b) / (2 * w + 1);
  const [xs, zs] = [at.map((q) => q.x), at.map((q) => q.y)];
  const thin = s.stones.threads[0].mesh;
  thin.visible = false;
  const { onBeforeCompile, customProgramCacheKey } = thin.material;
  const material = Object.assign(new THREE.MeshStandardMaterial({ color: THREAD_RED, roughness: 0.82 }), { onBeforeCompile, customProgramCacheKey });
  const thread = cord(at.map((_, i) => new THREE.Vector3(even(xs, i, 2), even(high, i, 16) * 0.8, even(zs, i, 2))), r, material);
  s.scene.add(thread);
  return [...s.stones.bodies.map((b: Any) => b.mesh), thread];
}
/** From high above, a little to the left. The further away, the more is left for a mask to cut off. */
const above = (distance: number) => look(pose(0, 0.02, distance, -6, 78, 12));

export const studio = {
  /** The icon at several distances and sizes. */
  async icon(shots: { distance: number; sizes: [number, string][] }[]) {
    await motif(1024);
    const out: string[] = [];
    for (const { distance, sizes } of shots) {
      above(distance);
      const whole = await snap(1024, 1024);
      for (const [size, type] of sizes) out.push(await file(shrink(whole, size), type, 0.9));
    }
    return out;
  },

  /**
   * The icon in two layers that can move against each other: what lies on the ground with its shadow, and the ground.
   * `calm` takes the grain out of the ground, for a file half as large.
   */
  async layers(size: number, distance: number, calm = false) {
    const stones = await motif(size);
    above(distance);
    const pixels = async () => (await snap(size, size)).getImageData(0, 0, size, size).data;
    const whole = await pixels();
    stones.forEach((o) => (o.visible = false));
    const ground = await snap(size, size);
    const bare = ground.getImageData(0, 0, size, size);
    if (calm) {
      const soft = new OffscreenCanvas(size, size).getContext('2d')!;
      soft.filter = 'blur(2px)';
      // The edges as well: beyond them, a blur finds nothing.
      soft.drawImage(ground.canvas, -6, -6, size + 12, size + 12);
      bare.data.set(soft.getImageData(0, 0, size, size).data);
    }
    stones.forEach((o) => (o.visible = true));
    for (const o of [stage.env.ground.group, stage.env.props.group, stage.marks.mesh, stage.dust.points]) o.visible = false;
    // Whatever looks the same before black and white covers what is behind it.
    const before = (colour: string) => ((stage.scene.background = new THREE.Color(colour)), pixels());
    const [black, white] = [await before('#000'), await before('#fff')];

    const [dark, top] = [0, 1].map(() => new OffscreenCanvas(size, size).getContext('2d')!);
    const [shade, things] = [dark, top].map((x) => x.createImageData(size, size));
    const light = (d: Uint8ClampedArray, i: number) => d[i] + d[i + 1] + d[i + 2] + 1;
    for (let i = 0; i < whole.length; i += 4) {
      const cover = 1 - (white[i + 1] - black[i + 1]) / 255;
      shade.data[i + 3] = cover > 0.02 ? 0 : 255 * Math.max(0, 1 - light(whole, i) / light(bare.data, i) - 0.06);
      // Fewer shades than there are, which nobody can see in stone and earth, make the file a third smaller.
      for (let k = 0; k < 3; k++) {
        things.data[i + k] = cover ? Math.round(black[i + k] / cover) & 252 : 0;
        bare.data[i + k] &= calm ? 248 : 252;
      }
      things.data[i + 3] = 255 * cover;
    }
    dark.putImageData(shade, 0, 0);
    top.putImageData(things, 0, 0);
    ground.putImageData(bare, 0, 0);
    // The grain of the ground stays with the ground: only the soft shape of the shadow goes with the stones.
    const x = new OffscreenCanvas(size, size).getContext('2d')!;
    x.filter = `blur(${size / 340}px)`;
    x.drawImage(dark.canvas, 0, 0);
    x.filter = 'none';
    x.drawImage(top.canvas, 0, 0);
    return [await file(x), await file(ground)];
  },

  /** The board after a few moves, and the title in front of it. */
  async preview(w: number, h: number) {
    const s = open(w, h);
    s.setBoard({ cols: 7, rows: 7, palace: false, corners: true });
    await document.fonts.load('100px Earth', '丢方');
    s.env.setWords({ tex: wordTexture('丢方', 'Earth').tex, box: [0.05, 5.5, 3.35, 2.18], turn: -0.087 });
    const cells = new Array(49).fill(0);
    for (const p of [17, 18, 24, 25, 9, 37, 32, 20]) cells[p] = 1;
    for (const p of [10, 16, 19, 31, 33, 39, 12, 23]) cells[p] = 2;
    s.arrange({ cells, hand: [14, 14], lost: [0, 0] });
    await s.ready();
    s.play([{ t: 'form', cells: [17, 18, 24, 25], by: 25, big: false }]);
    s.time.finish();
    look(pose(0.15, 2.75, 11.8, -5, 31, 34));
    return file(await snap(w, h), 'image/jpeg', 0.84);
  },

  /**
   * The title seen from straight above, as a relief without colour: laid over any ground with the
   * blend mode hard-light, grey changes nothing, darker is shade and lighter is sun.
   */
  async title(w: number, h: number) {
    const s = bare(w, h, OPEN);
    await document.fonts.load('100px Earth', '丢方');
    s.env.setWords({ tex: wordTexture('丢方', 'Earth').tex, box: [0, 0, 3, 1.5], turn: 0 });
    await s.ready();
    s.env.props.group.visible = false;
    look(pose(0, 0, 21, 0, 89, 12));
    const x = await snap(w, h);
    const picture = x.getImageData(0, 0, w, h);
    const d = picture.data;
    const grey = Float32Array.from({ length: w * h }, (_, i) => (d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11) / 255);
    const usual = Float32Array.from(grey).sort()[(w * h) >> 1];
    grey.forEach((v, i) => {
      // It ends in an oval, where it fades into the plain colour.
      const edge = THREE.MathUtils.smoothstep(0.5 - Math.hypot((i % w) / w - 0.5, Math.floor(i / w) / h - 0.5), 0, 0.16);
      const k = (v / usual - 1) * (v < usual ? 1 : usual / (1 - usual));
      d.fill(Math.round(Math.min(1, Math.max(0, 0.5 + (k / 2) * edge)) * 255), i * 4, i * 4 + 3);
    });
    x.putImageData(picture, 0, 0);
    return file(x, 'image/webp', 0.35);
  },

  /** The shade of the tree alone, white where the sun comes through, to be multiplied onto any ground. */
  async shade(w: number, h: number) {
    const shots = [];
    for (const mood of [{}, { crown: OPEN.crown, branch: OPEN.branch }]) {
      const s = bare(960, 600, mood);
      await s.ready();
      s.env.props.group.visible = false;
      // A spot with sun in the middle, where the title stands.
      look(pose(3.5, 4, 30, 0, 89, 24));
      const whole = await snap(960, 600);
      const small = new OffscreenCanvas(w, h).getContext('2d')!;
      small.imageSmoothingQuality = 'high';
      small.filter = 'blur(1px)';
      small.drawImage(whole.canvas, 0, 0, w, h);
      shots.push(small);
    }
    const [shaded, sunny] = shots.map((x) => x.getImageData(0, 0, w, h));
    for (let i = 0; i < shaded.data.length; i++) shaded.data[i] = i % 4 === 3 ? 255 : Math.min(255, (shaded.data[i] / Math.max(1, sunny.data[i])) * 255);
    shots[0].putImageData(shaded, 0, 0);
    return file(shots[0], 'image/webp', 0.9);
  },

  /**
   * The window in which a Mac shows what is in the downloaded file (scripts/dmg.mjs): the app will lie on the left,
   * the folder for apps on the right, and an arrow in the ground leads from one to the other. Leaves it on the page.
   */
  async disk(w: number, h: number) {
    await import('../src/ui/ui.css');
    const s = bare(w, h, OPEN);
    await Promise.all(['24px Display', '14px Sans'].map((f) => document.fonts.load(f, '丢')));
    const { fillText } = CanvasRenderingContext2D.prototype;
    CanvasRenderingContext2D.prototype.fillText = function () {
      const n = this.canvas.width;
      Object.assign(this, { lineWidth: n * 0.085, lineCap: 'round', lineJoin: 'round' });
      this.stroke(new Path2D(`M${n * 0.1} ${n * 0.53}Q${n * 0.4} ${n * 0.47} ${n * 0.88} ${n * 0.5}M${n * 0.64} ${n * 0.29}L${n * 0.89} ${n * 0.5}L${n * 0.66} ${n * 0.74}`));
    };
    s.env.setWords({ tex: wordTexture('→', 'serif').tex, box: [0, 0, 1.1, 1.1], turn: 0 });
    CanvasRenderingContext2D.prototype.fillText = fillText;
    await s.ready();
    s.env.props.group.visible = false;
    // The arrow is in the middle between the icons, which lie above the middle of the window.
    look(pose(0, 0.42, 21.1, 0, 89, 12));
    const ground = await snap(w * 2, h * 2);
    // Softer than it is, or it would be a third of the whole download.
    document.body.innerHTML = `<div style="position:fixed;top:0;left:0;width:${w}px;height:${h}px;overflow:hidden">
      <img src="${URL.createObjectURL(await ground.canvas.convertToBlob())}" style="display:block;width:100%;filter:blur(0.6px);transform:scale(1.01)" />
      <div class="plaque" style="position:absolute;top:296px;left:50%;transform:translateX(-50%);padding:9px 24px 11px;text-align:center;white-space:nowrap">
        <p style="font:400 23px/1.4 var(--display);letter-spacing:0.05em">把丢方拖到右边的文件夹里，就装好了</p>
        <p style="font:400 14px/1.5 var(--text);color:var(--soft)">Drag Diufang to the folder on the right. That is all.</p>
      </div></div>`;
    await new Promise((r) => setTimeout(r, 300));
  },
};
Object.assign(window, { studio });
