import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { Side } from '../src/engine/engine';
import { sparing } from '../src/old';
import type { Dust } from '../src/scene/dust';
import type { Environment } from '../src/scene/env';
import { Casters } from '../src/scene/env/casters';
import { Layout, type BoardSize } from '../src/scene/layout';
import { beside, GAP, R, type Spot } from '../src/scene/loupe';
import { Marks } from '../src/scene/marks';
import { signs } from '../src/scene/names';
import { createPieces, sets } from '../src/scene/pieces';
import { Stones } from '../src/scene/stones';
import { Timeline } from '../src/scene/timeline';
import { breathe } from './setup';

const SIZES: BoardSize[] = [];
for (let cols = 3; cols <= 15; cols++) for (let rows = 3; rows <= 15; rows++) SIZES.push({ cols, rows });
const FOUR = [0, 1].flatMap((s) => [false, true].map((taken): [Side, boolean] => [s as Side, taken]));

function layout(board: BoardSize, portrait = false, named = false) {
  return Object.assign(new Layout(), { board, portrait, named });
}

describe('the layout of a board', () => {
  it('leaves boards of up to eight lines as they are, and draws more lines on the same ground', () => {
    for (const board of SIZES) {
      const l = layout(board);
      const most = Math.max(board.cols, board.rows);
      const [a, b] = [l.point(0), l.point(1)];
      if (most <= 8) expect([l.pitch, l.size, b.x - a.x]).toEqual([1, 1, 1]);
      else expect(l.pitch * most).toBeCloseTo(8);
      expect(Math.max(-a.x, -a.z)).toBeLessThan(4);
    }
  });

  it('finds every point again, also from a little beside it', () => {
    for (const board of SIZES) {
      const l = layout(board);
      for (let p = 0; p < board.cols * board.rows; p++) {
        const { x, z } = l.point(p);
        const d = 0.4 * l.pitch;
        for (const [dx, dz] of [[0, 0], [d, 0], [0, -d]]) expect(l.nearest(x + dx, z + dz)).toBe(p);
      }
    }
  });

  it('keeps the heaps clear of the stones on the board, of its names and of each other', () => {
    for (const board of SIZES)
      for (const portrait of [false, true])
        for (const named of [false, true]) {
          const l = layout(board, portrait, named);
          const { pitch, size } = l;
          const at = `${board.cols} by ${board.rows}${portrait ? ' upright' : ''}${named ? ' with names' : ''}`;
          const { reach, left } = signs(pitch, board.rows);
          // The board as a stone on its outermost line covers it, and what is written at two of its sides.
          const own = 0.3 * size;
          const [x, z] = [((board.cols - 1) / 2) * pitch + own, ((board.rows - 1) / 2) * pitch + own];
          const [x0, z1] = named ? [Math.min(-x, own - x - left), Math.max(z, z - own + reach)] : [-x, z];
          const heaps = FOUR.map(([s, t]) => l.heap(s, t));
          for (const h of heaps) expect(h.x + h.w < x0 || h.x - h.w > x || h.z + h.d < -z || h.z - h.d > z1, at).toBe(true);
          for (const [i, g] of heaps.entries())
            for (const h of heaps.slice(i + 1)) expect(Math.abs(g.x - h.x) >= g.w + h.w || Math.abs(g.z - h.z) >= g.d + h.d, at).toBe(true);
        }
  });

  it('makes heaps of a hundred stones, not towers', async () => {
    const pieces = createPieces('stone', 'low');
    for (const portrait of [false, true]) {
      const l = layout({ cols: 15, rows: 15 }, portrait);
      for (const side of [0, 1] as Side[]) {
        await breathe();
        const h = l.heap(side, false);
        const stones = Array.from({ length: 113 }, (_, i) => pieces.crowd.make(side, i * 2 + side + 1));
        for (let i = 0; i < stones.length; i++) {
          const { pos } = l.spot(side, false, 'stone', stones.slice(0, i + 1));
          expect(pos.y).toBeLessThan(1.7 * l.size);
          expect(Math.hypot((pos.x - h.x) / (h.w + 0.35 * l.size), (pos.z - h.z) / (h.d + 0.35 * l.size))).toBeLessThan(1.05);
        }
      }
    }
  });
});

it('leaves a heap as it lies when another stone comes back to it than the one that went last', async () => {
  await sets.bring('yunzi');
  const pieces = createPieces('yunzi', 'high');
  const l = layout({ cols: 15, rows: 15 });
  const heap = (stones: ReturnType<typeof pieces.make>[]) => stones.map((_, i) => l.spot(0, false, 'yunzi', stones.slice(0, i + 1)).pos);
  const seeds = Array.from({ length: 60 }, (_, i) => i * 2 + 1);
  await breathe();
  const before = heap(seeds.map((n) => pieces.make(0, n)));
  // Where there are many they are soon drawn together, and look a little different from below.
  const back = [...seeds.slice(0, 55), seeds[59], seeds[56]].map((n) => pieces.crowd.make(0, n));
  heap(back);
  const after = heap(back);
  expect(after.slice(0, 55)).toEqual(before.slice(0, 55));
  // Those that lie on top of it lie on it, and not where others would.
  for (const p of after.slice(55)) for (const q of after.slice(0, 55)) expect(p.distanceTo(q)).toBeGreaterThan(0.1 * l.size);
});

describe('a finger where lines are close together', () => {
  const l = layout({ cols: 15, rows: 15 });
  const { x, z } = l.point(112);
  const meant = (dx: number, dz: number, useful: number[], was = -1) => l.meant(x + dx * l.pitch, z + dz * l.pitch, 0.5, 0.45, was, (p) => +useful.includes(p));

  it('means the point where something can be done', () => {
    expect(meant(0.4, 0, [113])).toBe(113);
    expect(meant(-0.3, 0.1, [111, 97])).toBe(111);
    expect(meant(0.45, 0.45, [128])).toBe(128);
    expect(meant(0.4, 0, [])).toBe(112);
    expect(meant(0.4, 0, [112, 113])).toBe(112);
  });

  it('but the one it is well upon, whatever can be done elsewhere', () => {
    expect(meant(0.2, 0.1, [113, 127])).toBe(112);
    expect(meant(0, 0, [97, 111, 113, 127])).toBe(112);
  });

  it('may tremble a little', () => {
    const both = [112, 113];
    expect([meant(0.52, 0, both), meant(0.52, 0, both, 112), meant(0.62, 0, both, 112), meant(0.48, 0, both, 113)]).toEqual([113, 112, 113, 113]);
  });

  it('is never led round the edge of the board to the other side, or off it', () => {
    const all = Array.from({ length: 225 }, (_, p) => p);
    for (const p of [0, 14, 15, 29, 210, 224]) {
      const at = l.point(p);
      for (const dx of [-0.4, 0.4]) {
        const to = l.meant(at.x + dx * l.pitch, at.z, 0.5, 0.45, -1, (q) => +(q !== p && all.includes(q)));
        expect(Math.abs((to % 15) - (p % 15))).toBeLessThanOrEqual(1);
        expect(to).toBeGreaterThanOrEqual(0);
      }
    }
    expect(l.meant(at0().x - 0.6, at0().z, 0.5, 0.45, -1, () => 1)).toBe(-1);
  });
  const at0 = () => l.point(0);

  it('has the magnifying glass beside it, never over it, in what the plaques leave free', () => {
    for (const [w, h, top, bottom] of [[390, 844, 91, 205], [360, 640, 86, 190], [844, 390, 8, 100], [768, 1024, 91, 205]])
      for (let x = 6; x < w; x += 12)
        for (let y = top; y < h - bottom; y += 12) {
          const room = { x0: 8, y0: top, x1: w - 8, y1: h - bottom };
          const to = beside({ x, y }, room, x < w / 2 ? 1 : -1);
          const at = `${x}, ${y} of ${w} by ${h}`;
          expect([to.x - R >= room.x0, to.x + R <= room.x1, to.y - R >= room.y0, to.y + R <= room.y1], at).toEqual([true, true, true, true]);
          // A fingertip is about 50 pixels wide, and what is below it is covered by the rest of the finger.
          expect(Math.hypot(to.x - x, to.y - y), at).toBeGreaterThanOrEqual(R + GAP - 9);
          if (to.y > y - 20) expect(Math.abs(to.x - x), at).toBeGreaterThanOrEqual(R + 25);
        }
  });

  it('has it go round the plaques in the upper corners of a low window', () => {
    // In the smallest of them there is not always enough room between a finger and a plaque. But a fingertip, which reaches 25
    // pixels to either side, never hides what is in the middle of the glass.
    for (const [w, h, ...upper] of [[844, 390, { x: 240, y: 83 }, { x: 764, y: 76 }], [667, 375, { x: 240, y: 77 }, { x: 587, y: 70 }], [568, 320, { x: 240, y: 77 }, { x: 488, y: 70 }]] as [number, number, Spot, Spot][]) {
      const [[left, right], room] = [upper, { x0: 8, y0: 8, x1: w - 8, y1: h - 101, upper }];
      for (let y = 8; y < room.y1; y += 9) {
        let side = 1;
        for (let x = 8; x < room.x1; x += 9) {
          if ((x < left.x && y < left.y) || (x > right.x && y < right.y)) continue;
          const to = beside({ x, y }, room, side);
          const at = `${x}, ${y} of ${w} by ${h}`;
          side = to.side;
          expect([to.x - R >= room.x0, to.x + R <= room.x1, to.y - R >= room.y0, to.y + R <= room.y1], at).toEqual([true, true, true, true]);
          expect(Math.hypot(Math.max(0, to.x - left.x), Math.max(0, to.y - left.y)), at).toBeGreaterThanOrEqual(R);
          expect(Math.hypot(Math.max(0, right.x - to.x), Math.max(0, to.y - right.y)), at).toBeGreaterThanOrEqual(R);
          expect(Math.hypot(to.x - x, to.y - y), at).toBeGreaterThanOrEqual(w > 600 ? R + 18 : 40);
        }
      }
    }
  });
});

describe('a mark on the ground', () => {
  it('does not stay behind when another board is drawn, though its point has the same number there', () => {
    const marks = new Marks();
    const seen = () => {
      const state = marks.mesh.geometry.getAttribute('aState');
      const m = new THREE.Matrix4();
      return Array.from({ length: state.count }, (_, i) => i)
        .filter((i) => state.getY(i) > 0)
        .map((i) => (marks.mesh.getMatrixAt(i, m), new THREE.Vector3().setFromMatrixPosition(m)));
    };
    for (const n of [5, 5, 15, 7]) {
      const at = layout({ cols: n, rows: n });
      marks.set([{ kind: 'last', p: 14 }], (p) => at.point(p), at.pitch);
      for (let i = 0; i < 60; i++) marks.update(1 / 30);
      expect(seen()).toHaveLength(1);
      expect(seen()[0].setY(0).distanceTo(at.point(14))).toBeLessThan(1e-5);
    }
  });
});

describe('a stone in the hand', () => {
  it('asks for frames while it goes after the pointer, and not for swaying a little where it hangs', () => {
    const l = layout({ cols: 7, rows: 7 });
    const env = { look: { dust: new THREE.Color() } } as Environment;
    const stones = new Stones(new THREE.Scene(), new Timeline(), l, {} as Dust, env, createPieces('stone', 'low'));
    stones.arrange({ cells: Array(49).fill(0), hand: [24, 24], lost: [0, 0] });
    stones.carry({ side: 0 }, { snap: 24 });
    let time = 0;
    const seconds = (n: number, at: number) =>
      Array.from({ length: n * 60 }, () => {
        time += 1 / 60;
        const asks = stones.follow(1 / 60, { ground: l.point(at), finger: false }, time);
        return { asks, y: stones.held!.body.mesh.position.y };
      });
    expect(seconds(1, 24)[0].asks).toBe(true);
    const hangs = seconds(5, 24);
    expect(hangs.filter((f) => f.asks)).toEqual([]);
    const all = hangs.map((f) => f.y);
    expect(Math.max(...all) - Math.min(...all)).toBeGreaterThan(0.01);
    expect(Math.max(...all) - Math.min(...all)).toBeLessThan(0.013);
    expect(seconds(1, 25)[0].asks).toBe(true);
  });
});

describe('stones that are drawn together', () => {
  const { crowd } = createPieces('stone', 'low');
  const ranks = () => {
    crowd.group.updateMatrixWorld();
    const all: THREE.InstancedMesh[] = [];
    crowd.group.traverse((o) => o instanceof THREE.InstancedMesh && all.push(o));
    return all;
  };
  const total = () => ranks().reduce((n, r) => n + r.count, 0);
  const stones = Array.from({ length: 120 }, (_, i) => crowd.make((i % 2) as Side, i));
  for (const [i, s] of stones.entries()) {
    s.position.set(i % 15, 0, Math.floor(i / 15));
    s.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), i);
    s.scale.setScalar(0.6);
  }
  /** where the stones are drawn, by what they are drawn as */
  const drawn = () =>
    ranks().flatMap((r) =>
      Array.from({ length: r.count }, (_, i) => {
        const m = new THREE.Matrix4();
        r.getMatrixAt(i, m);
        const p = new THREE.Vector3().setFromMatrixPosition(m);
        return `${r.geometry.uuid} ${p.x} ${p.z}`;
      }),
    );
  const meant = (those: typeof stones) => those.map((s) => `${s.geometry.uuid} ${s.position.x} ${s.position.z}`);

  it('are each where they should be, in few calls', () => {
    expect(ranks().length).toBeLessThanOrEqual(26);
    expect(drawn().sort()).toEqual(meant(stones).sort());
  });

  it('stay so when some move, go or come', () => {
    stones[7].position.set(-3, 0, 9);
    expect(drawn().sort()).toEqual(meant(stones).sort());
    for (const s of stones.splice(20, 30)) crowd.drop(s);
    expect(total()).toBe(90);
    for (let i = 0; i < 100; i++) stones.push(crowd.make(0, i * 3));
    expect(drawn().sort()).toEqual(meant(stones).sort());
  });

  it('each have shadows of their own to be drawn again', () => {
    const casters = new Casters();
    const cast = (at: THREE.Vector3, r: number) => ({ x0: at.x - r, z0: at.z - r, x1: at.x + r, z1: at.z + r });
    ranks();
    expect(casters.look([crowd.group], cast)).toBe(true);
    ranks();
    expect(casters.look([crowd.group], cast)).toBe(false);
    stones[3].position.x += 0.5;
    ranks();
    expect(casters.look([crowd.group], cast)).toBe(true);
    const { x0, x1, z0, z1 } = casters.where!;
    expect(Math.max(x1 - x0, z1 - z0)).toBeLessThan(2);
    expect(casters.litter).toBe(false);
    crowd.drop(stones.pop());
    ranks();
    expect(casters.look([crowd.group], cast)).toBe(true);
  });
});

describe('graphics that are taken away', () => {
  it('still give out objects in an old engine, as they do in a new one', () => {
    let lost = false;
    let made = 0;
    const make = () => (lost ? null : { n: ++made });
    const kinds = ['createShader', 'createProgram', 'createBuffer', 'createVertexArray', 'createTexture', 'createFramebuffer', 'createRenderbuffer', 'fenceSync'];
    const gl = Object.fromEntries(kinds.map((k) => [k, make]));
    sparing(gl as unknown as WebGL2RenderingContext);
    expect(gl.createTexture()).toEqual({ n: made });
    lost = true;
    for (const k of kinds) expect(gl[k]()).toMatchObject({ n: expect.any(Number) });
    lost = false;
    expect(gl.createTexture()).toEqual({ n: made });
  });
});
