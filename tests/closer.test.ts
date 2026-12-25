import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apply, fit, pose, type Reach } from '../src/scene/camera';
import { Closer } from '../src/scene/closer';
import { Fingers, type Hands } from '../src/scene/fingers';
import { Layout } from '../src/scene/layout';
import type { Loupe, Spot } from '../src/scene/loupe';
import { Pointer } from '../src/scene/pointer';

const [W, H] = [390, 844];
const FREE = { top: 83, right: 8, bottom: 197, left: 8 };
const [MID, CORNER] = [{ x: 195, y: 365 }, { w: 200, h: 84 }];

/** Fifteen lines by fifteen, or fewer, in the window of a phone. */
function look(n = 15) {
  const layout = Object.assign(new Layout(), { board: { cols: n, rows: n }, portrait: true });
  const closer = new Closer();
  const { camera } = closer;
  camera.aspect = W / H;
  camera.updateProjectionMatrix();
  apply(camera, fit(layout.extent(), pose(0, 0, 16, 0, 66, 32), W, H, FREE));
  const corners = [0, n - 1, n * (n - 1), n * n - 1].map((p) => layout.point(p));
  closer.fit(W, H, FREE, CORNER, corners, layout.pitch);
  return {
    closer,
    layout,
    /** where a spot on the ground is in the window */
    seen(p: THREE.Vector3): Spot {
      const v = p.clone().project(camera);
      const { x, y, share } = closer.view();
      return { x: (((v.x + 1) / 2) * W - x) / share, y: (((1 - v.y) / 2) * H - y) / share };
    },
    /** the spot on the ground that is there in the window */
    under(spot: Spot): THREE.Vector3 {
      const { x, y, share } = closer.view();
      const ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2(((x + spot.x * share) / W) * 2 - 1, 1 - ((y + spot.y * share) / H) * 2), camera);
      return ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0)), new THREE.Vector3())!;
    },
    pinch(at: Spot, from: number, to: number, by: Spot = { x: 0, y: 0 }) {
      const two = (r: number, k: number): [Spot, Spot] => [-1, 1].map((s) => ({ x: at.x + by.x * k + r * s, y: at.y + by.y * k })) as [Spot, Spot];
      closer.hold(...two(from, 0));
      for (let k = 1; k <= 20; k++) closer.pull(...two(from + ((to - from) * k) / 20, k / 20));
    },
    rest() {
      for (let i = 0; i < 300 && closer.update(1 / 60); i++);
    },
  };
}

describe('a board in a window that is wider than high', () => {
  const [w, h] = [844, 390];
  const free = { top: 10, right: 10, bottom: 96, left: 10 };
  const layout = Object.assign(new Layout(), { board: { cols: 15, rows: 15 }, portrait: false });
  const points = layout.extent();
  const sides = [points.slice(0, 2), points.slice(2, 4)];
  const from = pose(0, 0, 14, 0, 58, 30);
  /** Where the sides of the board pass the lower ends of what lies in the upper corners, and where its middle is. */
  const placed = (corners: [Reach, Reach]) => {
    const camera = new THREE.PerspectiveCamera(from.fov, w / h, 0.1, 500);
    const goal = fit(points, from, w, h, { ...free, corners }, { sides });
    apply(camera, goal);
    const seen = (q: THREE.Vector3) => {
      const v = q.clone().project(camera);
      return { x: ((v.x + 1) / 2) * w, y: ((1 - v.y) / 2) * h };
    };
    const [left, right] = sides.map((side, k) => {
      const [a, b] = side.map(seen);
      return a.x + ((b.x - a.x) * (corners[k].h - a.y)) / (b.y - a.y);
    });
    return { left, right, middle: seen(new THREE.Vector3()).x, far: goal.distance };
  };
  const nothing = { w: 0, h: 0 };

  it('stays in the middle while nothing is in its way, and moves only as far as it has to', () => {
    const alone = placed([nothing, nothing]);
    expect(alone.middle).toBeCloseTo(w / 2, 0);
    const beside = placed([{ w: 200, h: 73 }, { w: 80, h: 73 }]);
    expect([beside.middle, beside.far]).toEqual([alone.middle, alone.far].map((x) => expect.closeTo(x, 0)));
    const long = placed([{ w: 344, h: 73 }, { w: 80, h: 73 }]);
    expect(long.left).toBeCloseTo(344, 0);
    expect(long.middle).toBeGreaterThan(alone.middle + 50);
    expect(long.far).toBeCloseTo(alone.far, 0);
  });

  it('gets smaller where there is too little room between the two corners', () => {
    const { left, right, far } = placed([{ w: 420, h: 73 }, { w: 200, h: 73 }]);
    expect(left).toBeGreaterThan(419);
    expect(right).toBeLessThan(w - 199);
    expect(far).toBeGreaterThan(placed([nothing, nothing]).far * 1.2);
  });
});

describe('a closer look', () => {
  it('keeps the ground under two fingers, wherever they go', () => {
    const { closer, under, pinch } = look();
    const at = { x: 160, y: 330 };
    // Fingers that have just come down may tremble a little. From where they really set out nothing slips any more.
    closer.hold({ x: 120, y: 330 }, { x: 200, y: 330 });
    closer.pull({ x: 118, y: 330 }, { x: 201, y: 331 });
    expect(closer.view()).toEqual({ x: 0, y: 0, share: 1 });
    const before = under(at);
    pinch(at, 40, 70, { x: 30, y: 20 });
    expect(under({ x: 190, y: 350 }).distanceTo(before)).toBeLessThan(0.06);
    expect(closer.share).toBeLessThan(0.65);
  });

  it('gives way beyond its limits, and comes back to them', () => {
    const { closer, layout, seen, pinch, rest } = look();
    const span = { x: W - FREE.left - FREE.right, y: H - FREE.top - FREE.bottom };
    for (const [to, by] of [[900, { x: 0, y: 0 }], [150, { x: 4000, y: -200 }], [90, { x: -300, y: 9000 }], [160, { x: -2000, y: -2000 }]] as [number, Spot][]) {
      pinch(MID, 40, to, by);
      closer.let();
      rest();
      // The lines are never farther apart than one and a half times those of a small board.
      expect(closer.share).toBeGreaterThanOrEqual(layout.pitch / 1.4 - 1e-9);
      // On either side of the middle there is always enough of the board.
      const [a, b] = [seen(layout.point(0)), seen(layout.point(224))];
      const [c, d] = [seen(layout.point(14)), seen(layout.point(210))];
      expect(MID.x - Math.min(a.x, d.x)).toBeGreaterThan(0.29 * span.x);
      expect(Math.max(b.x, c.x) - MID.x).toBeGreaterThan(0.29 * span.x);
      expect(MID.y - Math.min(a.y, c.y)).toBeGreaterThan(0.29 * span.y);
      expect(Math.max(b.y, d.y) - MID.y).toBeGreaterThan(0.29 * span.y);
    }
  });

  it('ends exactly where it began', () => {
    const { closer, pinch, rest } = look();
    pinch(MID, 40, 90);
    closer.let();
    rest();
    expect([closer.close, closer.moving]).toEqual([true, false]);
    closer.whole();
    // Nobody has to wait until it is there to know that it is going back.
    expect([closer.close, closer.moving]).toEqual([false, true]);
    rest();
    expect([closer.view(), closer.moving]).toEqual([{ x: 0, y: 0, share: 1 }, false]);
    // Whoever has come hardly closer has not meant to.
    pinch(MID, 60, 63);
    closer.let();
    rest();
    expect(closer.view()).toEqual({ x: 0, y: 0, share: 1 });
  });

  it('leaves what a wheel points at where it is', () => {
    const { closer, under, rest } = look();
    const at = { x: 240, y: 300 };
    const before = under(at);
    for (let i = 0; i < 4; i++) closer.by(1.2, at);
    rest();
    expect(closer.share).toBeCloseTo(1 / 1.2 ** 4);
    expect(under(at).distanceTo(before)).toBeLessThan(0.05);
    for (let i = 0; i < 4; i++) closer.by(1 / 1.2, at);
    rest();
    expect(closer.view()).toEqual({ x: 0, y: 0, share: 1 });
  });

  it('knows what is out of sight', () => {
    const { closer, layout, pinch, rest } = look();
    const every = Array.from({ length: 225 }, (_, p) => layout.point(p));
    // The way back from a closer look lies over no point as long as there is none.
    expect(every.slice(0, 210).every((p) => closer.sees([p]))).toBe(true);
    pinch(MID, 40, 104);
    closer.let();
    const seen = every.map((p) => closer.sees([p]));
    expect(seen[112]).toBe(true);
    expect(closer.sees([layout.point(112), layout.point(0)])).toBe(false);
    rest();
    // It has said so before it was there.
    expect(every.map((p) => closer.sees([p]))).toEqual(seen);
    expect(seen.filter(Boolean).length).toBeGreaterThan(40);
    expect(seen.filter(Boolean).length).toBeLessThan(80);
  });
});

describe('one finger and two', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  /** Fingers come and go at these places, and what becomes of them is written down. */
  function board(beside = false) {
    const done: string[] = [];
    const write = (what: string) => (e: PointerEvent) => void done.push(`${what} ${e.pointerId}`);
    const two = (what: string) => (a: Spot, b: Spot) => void done.push(`${what} ${a.x},${a.y} ${b.x},${b.y}`);
    const hands: Hands = {
      press: write('press'),
      move: write('move'),
      release: write('release'),
      cancel: () => void done.push('cancel'),
      idle: () => beside,
      hold: two('hold'),
      pull: two('pull'),
      let: () => void done.push('let'),
    };
    const fingers = new Fingers(hands);
    const e = (pointerId: number, clientX: number, clientY: number) => ({ pointerId, clientX, clientY, timeStamp: Date.now() }) as PointerEvent;
    return {
      fingers,
      down: (id: number, x = 0, y = 0) => fingers.down(e(id, x, y)),
      move: (id: number, x: number, y: number) => fingers.move(e(id, x, y)),
      up: (id: number) => fingers.up(e(id, 0, 0)),
      lose: (id: number) => fingers.lose(e(id, 0, 0)),
      /** a picture is drawn */
      draw: () => fingers.pull(),
      /** what has happened since one last asked */
      told: () => done.splice(0),
    };
  }

  it('has one finger play as if there were no others', () => {
    const { fingers, down, move, up, told } = board();
    down(1);
    expect([fingers.busy, told()]).toEqual([true, []]);
    vi.advanceTimersByTime(100);
    expect(told()).toEqual(['press 1']);
    move(1, 2, 0);
    up(1);
    expect(told()).toEqual(['move 1', 'release 1']);
    // Neither a tap nor a finger that goes somewhere at once has to wait.
    down(2);
    up(2);
    expect(told()).toEqual(['press 2', 'release 2']);
    down(3);
    move(3, 3, 0);
    expect(told()).toEqual([]);
    move(3, 9, 0);
    expect(told()).toEqual(['press 3', 'move 3']);
    up(3);
    expect(fingers.busy).toBe(false);
  });

  it('has two of them pull the picture and nothing else', () => {
    const { fingers, down, move, up, draw, told } = board();
    down(1, 10, 10);
    vi.advanceTimersByTime(40);
    down(2, 50, 10);
    draw();
    move(1, 0, 10);
    move(2, 60, 20);
    // A third one does nothing.
    down(3, 99, 99);
    move(3, 0, 0);
    up(3);
    draw();
    draw();
    expect(told()).toEqual(['hold 10,10 50,10', 'pull 0,10 60,20']);
    // The one that is left goes on pulling, and may be joined again.
    up(1);
    move(2, 70, 20);
    draw();
    move(2, 80, 20);
    down(4, 10, 20);
    expect(told()).toEqual(['hold 60,20 160,20', 'pull 70,20 170,20', 'pull 80,20 180,20', 'hold 80,20 10,20']);
    up(4);
    up(2);
    vi.advanceTimersByTime(500);
    expect([fingers.busy, told()]).toEqual([false, ['hold 80,20 180,20', 'let']]);
  });

  it('takes back what one has begun when another comes late, or when the system wants it', () => {
    const { down, lose, told } = board();
    down(1);
    vi.advanceTimersByTime(400);
    down(2, 40, 0);
    expect(told()).toEqual(['press 1', 'cancel', 'hold 0,0 40,0']);
    lose(1);
    lose(2);
    expect(told()).toEqual(['hold 40,0 140,0', 'let']);
    down(3);
    vi.advanceTimersByTime(100);
    lose(3);
    expect(told()).toEqual(['press 3', 'cancel']);
  });

  it('pays no attention to a thumb that only holds the phone', () => {
    const { down, up, told } = board(true);
    down(1);
    vi.advanceTimersByTime(400);
    down(2);
    up(2);
    up(1);
    expect(told()).toEqual(['press 1', 'cancel', 'press 2', 'release 2']);
  });
});

describe('a thumb that holds the phone', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  /** Fingers on the glass above a board with so many lines, and what the game is told of them. */
  function glass(n: number) {
    const { layout, closer, seen } = look(n);
    const on: Record<string, (e: PointerEvent) => void> = {};
    const target = { addEventListener: (type: string, f: (e: PointerEvent) => void) => void (on[type] = f) };
    vi.stubGlobal('window', target);
    vi.stubGlobal('document', { documentElement: { addEventListener() {} } });
    const canvas = { ...target, style: {}, setPointerCapture() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: W, height: H }) } as unknown as HTMLCanvasElement;
    const loupe = { shown: false, follow() {}, through: () => null } as unknown as Loupe;
    const pointer = new Pointer({ canvas, camera: closer.camera, layout, closer, loupe, size: () => ({ w: W, h: H }), board: () => true, close: () => n > 8, wake() {} });
    const told: string[] = [];
    pointer.input = {
      hover() {},
      press: (p) => void told.push(`press ${p}`),
      drag: (p) => void told.push(`drag ${p}`),
      release: (p, sure) => !!told.push(`${sure ? 'mean' : 'aim at'} ${p}`),
      cancel: (back) => void told.push(back ? 'as before' : 'put back'),
      pull: () => 0,
    };
    const say = (type: string) => (pointerId: number, { x, y }: Spot) =>
      on[type]({ pointerId, pointerType: 'touch', button: 0, clientX: x, clientY: y, timeStamp: Date.now(), target: canvas } as unknown as PointerEvent);
    const [down, move, up] = ['pointerdown', 'pointermove', 'pointerup'].map(say);
    const tap = (id: number, at: Spot) => {
      down(id, at);
      vi.advanceTimersByTime(90);
      up(id, at);
    };
    return { at: (p: number) => seen(layout.point(p)), down, move, up, tap, told: () => told.splice(0) };
  }

  it('leaves the board to the other hand', () => {
    const { at, down, up, tap, told } = glass(15);
    // On a narrow phone the outermost lines are so close to the side that it lies on one of them.
    const rim = { x: 5, y: at(165).y };
    down(1, rim);
    vi.advanceTimersByTime(500);
    expect(told()).toEqual(['press 165']);
    tap(2, at(112));
    tap(3, at(40));
    up(1, rim);
    expect(told()).toEqual(['as before', 'press 112', 'aim at 112', 'press 40', 'aim at 40']);
  });

  it('means nothing when it has lain there for a while', () => {
    const { at, down, move, up, tap, told } = glass(15);
    const rim = { x: W - 5, y: at(179).y };
    down(1, rim);
    vi.advanceTimersByTime(900);
    up(1, rim);
    expect(told()).toEqual(['press 179', 'as before']);
    // A tap in the same place does, and so does a finger that has taken a stone there.
    tap(2, rim);
    down(3, at(177));
    vi.advanceTimersByTime(600);
    move(3, rim);
    up(3, rim);
    expect(told()).toEqual(['press 179', 'aim at 179', 'press 177', 'drag 179', 'mean 179']);
  });

  it('lets a stone stay in the other hand', () => {
    const { at, down, tap, told } = glass(5);
    down(1, { x: 5, y: at(15).y });
    vi.advanceTimersByTime(500);
    tap(2, at(12));
    expect(told()).toEqual(['press -1', 'as before', 'press 12', 'mean 12']);
    // Two fingers on the board still do nothing.
    down(3, at(6));
    down(4, at(8));
    expect(told()).toEqual(['press 6', 'as before']);
  });
});
