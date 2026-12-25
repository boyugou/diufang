import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { Dust } from '../src/scene/dust';
import type { Environment } from '../src/scene/env';
import { Layout } from '../src/scene/layout';
import { createPieces } from '../src/scene/pieces';
import { type BoardState, type Pointer, Stones } from '../src/scene/stones';
import { Timeline } from '../src/scene/timeline';

const FRAME = 1 / 60;
/** how much dust lies on a dead stone */
const CAKED = 0.8;
const pieces = createPieces('stone', 'low');
const lying = (cells: Record<number, number> = {}, hand: [number, number] = [12, 12]): BoardState => ({ cells: Array.from({ length: 25 }, (_, p) => cells[p] ?? 0), hand, lost: [0, 0] });

/** Five by five points with twelve stones in each heap, drawn sixty times a second. */
function ground() {
  const time = new Timeline();
  const layout = Object.assign(new Layout(), { board: { cols: 5, rows: 5 } });
  const scene = new THREE.Scene();
  const dust = { puff: () => {}, trail: () => {} } as unknown as Dust;
  const stones = new Stones(scene, time, layout, dust, { look: { dust: new THREE.Color() } } as Environment, pieces);
  stones.arrange(lying());
  const all = () => scene.children.filter((m) => 'seed' in m.userData);
  const hand: Pointer = { ground: null, finger: false };
  const seen = new Map(all().map((m) => [m, m.position.clone()]));
  let most = 0;
  /** of every stone, how far it has just gone, and by how much that was more than the step before, or 0 if a hand led it */
  const last = new Map(all().map((m) => [m, { step: 0, more: 0 }]));
  return {
    stones,
    layout,
    hand,
    all,
    threads: () => scene.children.filter((m) => !('seed' in m.userData)) as THREE.Mesh[],
    on: (p: number) => all().reduce((a, b) => (a.position.distanceTo(layout.point(p)) < b.position.distanceTo(layout.point(p)) ? a : b)),
    /** Lets time go by, and calls `each` after every picture. */
    run(seconds: number, each: () => void = () => {}) {
      for (let t = 0; t < seconds; t += FRAME) {
        time.update(FRAME);
        stones.follow(FRAME, hand, null);
        for (const m of all()) {
          if (!seen.has(m)) seen.set(m, m.position.clone()), last.set(m, { step: 0, more: 0 });
          const step = m.position.distanceTo(seen.get(m)!);
          const before = last.get(m)!;
          most = Math.max(most, Math.min(before.more, before.step - step));
          last.set(m, { step, more: stones.held?.body.mesh === m ? 0 : step - before.step });
          seen.get(m)!.copy(m.position);
        }
        each();
      }
    },
    /** By how much the longest step so far was longer than both the one before it and the one after it. */
    get leap() {
      return most;
    },
  };
}

describe('a stone goes its way without a leap', () => {
  it('when turns are taken back while it is in the air', () => {
    const g = ground();
    void g.stones.play([{ t: 'place', side: 0, to: 0 }]);
    g.run(1);
    void g.stones.play([{ t: 'place', side: 1, to: 24 }]);
    g.run(0.3);
    g.stones.arrange(lying({ 0: 1 }, [11, 12]), 0.4);
    g.run(0.12);
    g.stones.arrange(lying(), 0.4);
    g.run(0.6);
    expect(g.leap).toBeLessThan(0.2);
    expect(g.stones.unlike(lying().cells)).toEqual([]);
  });

  it('when it is taken up again on its way back, and when it is put down from there', () => {
    const g = ground();
    const point = (g.hand.ground = g.layout.point(6));
    g.stones.carry({ side: 0 }, { snap: 6 });
    g.run(0.3);
    g.stones.putBack();
    g.run(0.1);
    g.stones.carry({ side: 0 }, { snap: 6 });
    const { position } = g.stones.held!.body.mesh;
    let far = Infinity;
    g.run(0.5, () => {
      const now = Math.hypot(position.x - point.x, position.z - point.z);
      expect(now).toBeLessThanOrEqual(far);
      far = now;
    });
    expect(far).toBeLessThan(0.05);
    g.stones.putBack();
    g.run(0.1);
    void g.stones.play([{ t: 'place', side: 0, to: 6 }]);
    g.run(1);
    expect(g.leap).toBeLessThan(0.2);
    expect(position.distanceTo(point)).toBeLessThan(0.06);
  });

  it('when it moves on before it lies quite still', () => {
    const g = ground();
    void g.stones.play([{ t: 'place', side: 0, to: 12 }]);
    // It rocks a little longer than the next one has to wait.
    g.run(0.55);
    void g.stones.play([{ t: 'move', from: 12, to: 10 }]);
    g.run(1);
    expect(g.leap).toBeLessThan(0.2);
    expect(g.on(10).position.distanceTo(g.layout.point(10))).toBeLessThan(0.06);
  });

  it('when it is laid out as a dead one', () => {
    const g = ground();
    void g.stones.play([{ t: 'place', side: 0, to: 2 }, { t: 'bury', at: 2 }]);
    g.run(1.2);
    expect(g.leap).toBeLessThan(0.2);
    expect(g.stones.unlike(lying({ 2: 3 }).cells)).toEqual([]);
  });

  it('when it hops with others and is wanted elsewhere', () => {
    const g = ground();
    g.stones.arrange(lying({ 0: 1, 1: 1, 2: 1, 3: 1, 4: 1 }, [7, 12]), 0.4);
    g.run(0.5);
    g.stones.hop([0, 1, 2, 3, 4]);
    g.run(0.05);
    void g.stones.play([{ t: 'move', from: 4, to: 9 }]);
    g.stones.refuse(3);
    g.run(1);
    expect(g.leap).toBeLessThan(0.2);
    expect(g.on(9).position.distanceTo(g.layout.point(9))).toBeLessThan(0.06);
  });
});

it('has the dust fall off a dead stone little by little on its way', () => {
  const ways = [
    // cleared away, taken back where it lies, thrown on its heap, alive again
    (g: ReturnType<typeof ground>) => g.stones.arrange(lying(), 0.6),
    (g: ReturnType<typeof ground>) => g.stones.arrange(lying({ 12: 1 }, [11, 12]), 0.4),
    (g: ReturnType<typeof ground>) => g.stones.play([{ t: 'back', at: [12] }]),
    (g: ReturnType<typeof ground>) => g.stones.play([{ t: 'wake', at: 12 }]),
  ];
  for (const [i, go] of ways.entries())
    for (const caught of [false, true]) {
      const g = ground();
      g.stones.arrange(lying({ 12: 3 }, [11, 12]), 0.4);
      g.run(0.6);
      const { userData } = g.on(12);
      const { dust } = userData;
      let now = CAKED;
      const seen: number[] = [];
      userData.dust = (k: number, c: THREE.Color) => dust((now = k), c);
      void go(g);
      g.run(0.2, () => seen.push(now));
      // A hand may take it on the way.
      if (caught) g.stones.carry(i % 2 ? { point: 12 } : { side: 0 }, 'rise');
      g.run(1, () => seen.push(now));
      const steps = seen.map((k, j) => (j ? seen[j - 1] : CAKED) - k);
      expect(Math.min(...steps), `way ${i}`).toBeGreaterThanOrEqual(0);
      expect(Math.max(...steps), `way ${i}`).toBeLessThan(0.2);
      expect(seen.pop()).toBe(0);
    }
});

it('takes no stone from its place before it is its turn to be taken', () => {
  const g = ground();
  g.stones.arrange(lying({ 0: 1, 1: 1, 2: 2 }, [10, 11]), 0.4);
  g.run(0.1);
  // One is placed, and those that are cleared away lie there until it has come down.
  void g.stones.play([{ t: 'place', side: 1, to: 24 }, { t: 'take', at: [0, 1] }]);
  g.run(0.45);
  for (const p of [0, 1]) expect(g.on(p).position.distanceTo(g.layout.point(p))).toBeLessThan(0.06);
  g.run(1.5);
  expect(g.leap).toBeLessThan(0.2);
});

it('has stones come down where they belong if there were not enough, and go where they lie if there are too many', () => {
  const g = ground();
  const heap = new THREE.Vector3(...[0, 1, 2].map((i) => g.stones['heap'](0, 'hand').reduce((n, b) => n + b.mesh.position.getComponent(i), 0) / 12));
  const before = new Set(g.all());
  g.stones.arrange(lying({ 12: 1, 13: 4 }, [20, 12]), 0.6);
  const more = g.all().filter((m) => !before.has(m));
  expect(more.length).toBe(10);
  const far = more.map(() => 0);
  const from = new Map<THREE.Object3D, THREE.Vector3>();
  g.run(1, () =>
    more.forEach((m, i) => {
      if (m.scale.x < 0.01) return;
      const at = from.get(m) ?? from.set(m, m.position.clone()).get(m)!;
      far[i] = Math.max(far[i], Math.hypot(m.position.x - at.x, m.position.z - at.z));
    }),
  );
  // Straight down, each to a place of its own, and as large as the others.
  expect(Math.max(...far)).toBeLessThan(1e-6);
  expect(new Set(more.map((m) => m.position.toArray().map((x) => x.toFixed(2)).join())).size).toBe(10);
  expect(more.filter((m) => m.position.distanceTo(heap) < 1.2).length).toBeGreaterThan(7);
  for (const m of g.all()) expect(m.scale.x).toBe(1);
  expect(g.stones.unlike(lying({ 12: 1, 13: 4 }).cells)).toEqual([]);

  const some = new Map(g.all().map((m) => [m, m.position.clone()]));
  g.stones.arrange(lying({}, [3, 3]), 0.6);
  g.run(0.1);
  expect(g.all().length).toBeGreaterThan(6);
  g.run(1);
  expect(g.all().length).toBe(6);
  for (const m of g.all()) expect(some.has(m)).toBe(true);
});

it('lets a stone lie that has nothing to do with what is taken back', () => {
  const g = ground();
  void g.stones.play([{ t: 'place', side: 0, to: 12 }]);
  g.run(0.62);
  void g.stones.play([{ t: 'place', side: 1, to: 7 }]);
  g.run(0.1);
  const { position } = g.on(12);
  g.stones.arrange(lying({ 12: 1 }, [11, 12]), 0.4);
  g.run(0.6, () => expect(position.y).toBeLessThan(0.05));
});

it('shows every thread pulled tight for a while, also where nothing is taken for it', () => {
  // The picture on the thread is of no concern here.
  const paper = new Proxy({}, { get: () => () => ({ addColorStop: () => {} }), set: () => true });
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => paper }) });
  const g = ground();
  void g.stones.play([
    { t: 'place', side: 0, to: 6 },
    { t: 'form', cells: [0, 1, 5, 6], by: 6, big: false },
    { t: 'form', cells: [6, 7, 11, 12], by: 6, big: false },
  ]);
  g.stones.untie(0.4);
  const all = g.threads();
  const whole = new Map(all.map((m) => [m, 0]));
  g.run(4, () => {
    for (const m of all) {
      const { start, count } = m.geometry.drawRange;
      if (m.parent && !start && count === m.geometry.index!.count) whole.set(m, whole.get(m)! + FRAME);
    }
  });
  expect(all.length).toBe(2);
  // It is pulled tight in the last quarter of a second before that.
  for (const time of whole.values()) expect(time).toBeGreaterThan(0.5);
  expect(g.threads()).toEqual([]);
  vi.unstubAllGlobals();
});
