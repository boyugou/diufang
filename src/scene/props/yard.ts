import * as THREE from 'three';
import { Rand, type Kit } from './kit';

/** What stands in the yard is painted on an upright sheet this far beyond the eaves, and from here to there along them. */
export const YARD = { away: 100, left: -80, right: 150, bend: 60 };

type Point = [x: number, y: number];

/**
 * The yard in the rain. The camera looks down, so nobody ever sees it but in the water on the ground: a grey sky, a wall
 * with a gate far off in the mist, and nearer a persimmon tree that still has some fruit. Heights are drawn ever closer
 * together towards the top, where the sheet reaches the zenith.
 */
export function yard(kit: Kit): THREE.Texture {
  const [w, h] = kit.light ? [512, 256] : [1024, 512];
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext('2d')!;
  const r = new Rand(1931);
  const { left, right, bend } = YARD;
  const px = (x: number) => ((x - left) / (right - left)) * w;
  const py = (y: number) => h - (y / (y + bend)) * h;

  const sky = g.createLinearGradient(0, 0, 0, h);
  // Dark with rain overhead, and brightest low down.
  sky.addColorStop(0, '#76828d');
  sky.addColorStop(0.3, '#95a0aa');
  sky.addColorStop(0.5, '#d3dade');
  sky.addColorStop(0.66, '#f3f6f7');
  sky.addColorStop(1, '#c9d1d5');
  g.fillStyle = sky;
  g.fillRect(0, 0, w, h);
  // Low clouds are drifting over.
  for (let i = 0; i < 46; i++) {
    const [x, y, s] = [r.next() * w, r.range(0, 0.7) * h, r.range(0.06, 0.2) * w];
    const c = g.createRadialGradient(0, 0, 0, 0, 0, s);
    const dark = r.next() < 0.6;
    c.addColorStop(0, dark ? 'rgba(92,104,116,.26)' : 'rgba(255,255,255,.24)');
    c.addColorStop(1, dark ? 'rgba(92,104,116,0)' : 'rgba(255,255,255,0)');
    g.setTransform(1, 0, 0, 0.32, x, y);
    g.fillStyle = c;
    g.fillRect(-s, -s, 2 * s, 2 * s);
  }
  // High up they have torn open. That is what shines in the water for somebody who stands over it.
  for (const [x, y, wide, high] of [[-46, 92, 30, 0.1], [-6, 128, 24, 0.07], [34, 96, 26, 0.09], [58, 150, 30, 0.06]]) {
    const s = (wide / (right - left)) * w;
    const c = g.createRadialGradient(0, 0, 0, 0, 0, s);
    c.addColorStop(0, 'rgba(255,255,255,.95)');
    c.addColorStop(0.45, 'rgba(246,249,250,.8)');
    c.addColorStop(1, 'rgba(225,232,236,0)');
    g.setTransform(1, 0, 0, (high * h) / s, px(x), py(y));
    g.fillStyle = c;
    g.fillRect(-s, -s, 2 * s, 2 * s);
  }
  g.setTransform(1, 0, 0, 1, 0, 0);

  const shape = (points: Point[], fill: string) => {
    g.fillStyle = fill;
    g.beginPath();
    for (const [x, y] of points) g.lineTo(px(x), py(y));
    g.fill();
  };
  // Trees outside, hardly more than a shade in the mist.
  for (let x = left; x < right; x += r.range(5, 11)) {
    const [tall, wide] = [r.range(24, 44), r.range(5, 11)];
    g.fillStyle = `rgba(142,154,160,${r.range(0.3, 0.6)})`;
    for (let i = 0; i < 9; i++) {
      const y = tall * r.range(0.35, 1);
      g.beginPath();
      g.ellipse(px(x + r.near(0, wide * 0.6)), py(y), (wide * r.range(0.4, 0.8) * w) / (right - left), Math.max(2, py(y - wide * 0.5) - py(y)), 0, 0, 7);
      g.fill();
    }
  }
  // The wall with its little roof of tiles, and the gate.
  const roof = (x0: number, x1: number, y: number, up: number, fill: string) =>
    shape([[x0 - up * 0.7, y], [x0 - up * 0.2, y + up * 0.42], [x0 + up * 0.5, y + up], [x1 - up * 0.5, y + up], [x1 + up * 0.2, y + up * 0.42], [x1 + up * 0.7, y]], fill);
  shape([[left, 0], [left, 19], [right, 18], [right, 0]], '#7f8a8e');
  roof(left - 9, right + 9, 18, 3.2, '#5d686d');
  shape([[76, 0], [76, 27], [101, 27], [101, 0]], '#757f82');
  roof(73, 104, 26, 8, '#4b555a');
  shape([[82, 0], [82, 20], [95, 20], [95, 0]], '#434b4d');

  /** Something that has a width at every point, as it looks from the side. */
  const limb = (points: Point[], from: number, to: number, fill: string) => {
    const side = (s: number) =>
      points.map(([x, y], i): Point => {
        const [a, b] = [points[Math.max(0, i - 1)], points[Math.min(points.length - 1, i + 1)]];
        const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const k = ((from + ((to - from) * i) / (points.length - 1)) / 2) * s;
        return [x - ((b[1] - a[1]) / d) * k, y + ((b[0] - a[0]) / d) * k];
      });
    shape([...side(1), ...side(-1).reverse()], fill);
  };
  const twigs: Point[] = [];
  const grow = (x: number, y: number, dir: number, width: number, length: number, depth: number) => {
    const points: Point[] = [[x, y]];
    for (let i = 0; i < 6; i++) {
      // Persimmon wood is brittle and knotty: it goes on in jerks, and comes down under its fruit.
      dir += r.near(0, 0.42) - (depth < 2 ? 0.05 * Math.sign(Math.cos(dir)) : 0);
      const [a, b] = points[i];
      points.push([a + (Math.cos(dir) * length) / 6, b + (Math.sin(dir) * length) / 6]);
      if (depth < 2) twigs.push(points[i + 1]);
    }
    limb(points, width, width * 0.62, depth > 2 ? '#2f3031' : '#3f4142');
    if (!depth) return;
    const n = depth > 3 ? 3 : 4;
    for (let i = 0; i < n; i++) {
      const [a, b] = points[i === 0 ? 6 : 2 + Math.floor(r.next() * 4)];
      grow(a, b, dir + (i % 2 ? 1 : -1) * r.range(0.25, 0.95), width * (i ? 0.5 : 0.62), length * r.range(0.6, 0.82), depth - 1);
    }
  };
  grow(16, 0, 1.62, 7.5, 42, 4);

  const speck = ([x, y]: Point, rx: number, ry: number, turn: number, fill: string) => {
    g.save();
    g.translate(px(x), py(y));
    g.scale(w / (right - left), Math.max(1.4, py(y - 1) - py(y)));
    g.rotate(turn);
    g.fillStyle = fill;
    g.beginPath();
    g.ellipse(0, 0, rx, ry, 0, 0, 7);
    g.fill();
    g.restore();
  };
  const near = ([x, y]: Point, d: number): Point => [x + r.near(0, d), Math.max(9, y - r.next() * d)];
  const leaves = ['#6f6f58', '#7a6f52', '#80644a', '#8a5f42', '#626a57', '#76664c'];
  for (let i = 0; i < 560; i++) speck(near(twigs[Math.floor(r.next() * twigs.length)], 3.2), r.range(0.9, 1.7), r.range(0.45, 0.95), r.near(1.4, 1.2), leaves[Math.floor(r.next() * leaves.length)]);
  for (let i = 0; i < 17; i++) speck(near(twigs[Math.floor(r.next() * twigs.length)], 1.6), r.range(1.25, 1.6), r.range(1.1, 1.35), 0, r.next() < 0.7 ? '#d58743' : '#c96f35');

  const t = kit.keep(new THREE.CanvasTexture(canvas));
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = kit.light ? 1 : 4;
  return t;
}
