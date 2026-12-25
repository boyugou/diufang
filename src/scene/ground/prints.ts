/**
 * Cloth, painted on canvases that repeat. The cover of a bridal quilt is red with peonies as large as plates;
 * the others are cotton woven at home, indigo and white.
 */

type Pen = CanvasRenderingContext2D;

function seeded(s: number) {
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A canvas `side` units wide. What sticks out of it on one side comes in again on the other. */
function cloth(n: number, side: number, ground: string) {
  const c = document.createElement('canvas');
  c.width = c.height = n;
  const x = c.getContext('2d')!;
  x.fillStyle = ground;
  x.fillRect(0, 0, n, n);
  const at = (px: number, py: number, reach: number, turn: number, draw: (x: Pen) => void) => {
    const u = n / side;
    for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) {
      const [cx, cy] = [px + i * side, py + j * side];
      if (cx < -reach || cy < -reach || cx > side + reach || cy > side + reach) continue;
      x.setTransform(u * Math.cos(turn), u * Math.sin(turn), -u * Math.sin(turn), u * Math.cos(turn), cx * u, cy * u);
      draw(x);
    }
    x.setTransform(1, 0, 0, 1, 0, 0);
  };
  return { c, x, at };
}

/** The colours of a flower, from its heart to the rim of the petals. */
type Hue = [heart: string, deep: string, mid: string, rim: string];
const ROSE: Hue = ['#6d0726', '#b81650', '#ee6f9b', '#ffe9ec'];
const BLUSH: Hue = ['#8c1d3c', '#dd5f7f', '#f8b6bf', '#fffaf2'];
const PURPLE: Hue = ['#4a0a3c', '#8d1c66', '#cf5a9c', '#f7cfe0'];

/** One petal, growing from the origin along +y: `w` is half as wide as it is at its broadest, `h` its length. */
function petal(x: Pen, w: number, h: number, hue: Hue, r: () => number) {
  const j = () => 1 + (r() - 0.5) * 0.10;
  const tip = [-0.78, -0.30, 0.26, 0.80].map((k) => [k * w * j(), h * (Math.abs(k) > 0.5 ? 0.86 : 0.96) * j()]);
  x.beginPath();
  x.moveTo(0, 0);
  x.bezierCurveTo(-w * 0.45, h * 0.10, -w * 1.22, h * 0.42, tip[0][0], tip[0][1]);
  for (let i = 0; i < 3; i++) {
    const [[ax, ay], [bx, by]] = [tip[i], tip[i + 1]];
    x.quadraticCurveTo((ax + bx) / 2 + (r() - 0.5) * 0.1 * w, Math.max(ay, by) + h * (0.13 + 0.06 * r()), bx, by);
  }
  x.bezierCurveTo(w * 1.22, h * 0.42, w * 0.45, h * 0.10, 0, 0);
  const g = x.createRadialGradient(0, -h * 0.08, h * 0.05, 0, -h * 0.05, h * 1.12);
  g.addColorStop(0, hue[0]);
  g.addColorStop(0.36, hue[1]);
  g.addColorStop(0.68, hue[2]);
  g.addColorStop(0.95, hue[3]);
  x.fillStyle = g;
  x.shadowColor = 'rgba(50,0,18,.55)';
  x.shadowBlur = 0.10 * x.getTransform().a + 6;
  x.fill();
  x.shadowBlur = 0;
  x.shadowColor = 'transparent';
  x.save();
  x.clip();
  // veins, as the engraver of the print cut them
  x.lineWidth = h * 0.010;
  for (let i = -4; i <= 4; i++) {
    x.strokeStyle = i % 2 ? 'rgba(120,8,48,.30)' : 'rgba(255,240,240,.28)';
    x.beginPath();
    x.moveTo(i * w * 0.03, h * 0.12);
    x.quadraticCurveTo(i * w * 0.16, h * 0.5, i * w * 0.215, h * (0.90 - 0.012 * i * i));
    x.stroke();
  }
  // the rim curls over
  x.strokeStyle = 'rgba(255,250,244,.75)';
  x.lineWidth = h * 0.045;
  x.beginPath();
  x.moveTo(tip[0][0], tip[0][1]);
  for (let i = 0; i < 3; i++) {
    const [[ax, ay], [bx, by]] = [tip[i], tip[i + 1]];
    x.quadraticCurveTo((ax + bx) / 2, Math.max(ay, by) + h * 0.15, bx, by);
  }
  x.stroke();
  x.restore();
}

function flower(x: Pen, size: number, hue: Hue, r: () => number) {
  const rings: [number, number, number][] = [[9, 1, 0.42], [8, 0.82, 0.40], [7, 0.64, 0.36], [6, 0.47, 0.31], [5, 0.32, 0.23]];
  const base = r() * 6.3;
  rings.forEach(([many, long, wide], ring) => {
    const order = Array.from({ length: many }, (_, i) => i).sort((a, b) => ((a * 5) % many) - ((b * 5) % many));
    for (const i of order) {
      x.save();
      x.rotate(base + ring * 0.37 + ((i + (r() - 0.5) * 0.28) / many) * 2 * Math.PI);
      petal(x, size * wide * (0.92 + 0.16 * r()), size * long * (0.93 + 0.12 * r()), hue, r);
      x.restore();
    }
  });
  // stamens
  for (let i = 0; i < 26; i++) {
    const [a, d] = [r() * 6.3, size * 0.13 * Math.sqrt(r())];
    x.fillStyle = i % 3 ? '#f3c53a' : '#fff0a8';
    x.beginPath();
    x.arc(Math.cos(a) * d, Math.sin(a) * d, size * 0.020, 0, 7);
    x.fill();
  }
}

/** A leaf along +y with three points. */
function leaf(x: Pen, w: number, h: number, tone: number, r: () => number) {
  const dark = ['#0f3b33', '#184a2c', '#1f3f4a'][tone];
  const pale = ['#4f9a7c', '#7fae52', '#6da3a8'][tone];
  const point = (dx: number, tall: number, turn: number) => {
    x.save();
    x.translate(dx, 0);
    x.rotate(turn);
    x.beginPath();
    x.moveTo(0, 0);
    x.bezierCurveTo(-w * 1.05, tall * 0.28, -w * 0.62, tall * 0.72, 0, tall);
    x.bezierCurveTo(w * 0.62, tall * 0.72, w * 1.05, tall * 0.28, 0, 0);
    const g = x.createLinearGradient(-w, 0, w, tall * 0.4);
    g.addColorStop(0, dark);
    g.addColorStop(0.55, pale);
    g.addColorStop(1, dark);
    x.fillStyle = g;
    x.fill();
    x.strokeStyle = 'rgba(226,240,200,.75)';
    x.lineWidth = w * 0.055;
    x.beginPath();
    x.moveTo(0, tall * 0.04);
    x.lineTo(0, tall * 0.92);
    for (let i = 1; i < 6; i++) for (const s of [-1, 1]) {
      x.moveTo(0, tall * 0.13 * i);
      x.quadraticCurveTo(s * w * 0.3, tall * (0.13 * i + 0.10), s * w * (0.62 - 0.06 * i), tall * (0.13 * i + 0.17));
    }
    x.stroke();
    x.restore();
  };
  point(-w * 0.2, h * 0.72, 0.62 + 0.1 * r());
  point(w * 0.2, h * 0.72, -0.62 - 0.1 * r());
  point(0, h, 0);
}

/** Red satin with peonies; one repeat is `PEONIES` units wide. */
export const PEONIES = 10;
export function peonies(n: number): HTMLCanvasElement {
  const r = seeded(5);
  const { c, at } = cloth(n, PEONIES, '#a90f18');
  // scrolls woven into the ground, seen only as a change of gloss
  for (let i = 0; i < 90; i++) {
    const [px, py, a, s] = [r() * PEONIES, r() * PEONIES, r() * 6.3, 0.16 + 0.12 * r()];
    at(px, py, 1, a, (x) => {
      x.strokeStyle = i % 2 ? 'rgba(214,40,40,.55)' : 'rgba(118,4,16,.50)';
      x.lineWidth = 0.045;
      x.beginPath();
      for (let k = 0; k < 26; k++) {
        const [t, d] = [k * 0.36, s * (1 - k / 30)];
        x.lineTo(Math.cos(t) * d, Math.sin(t) * d);
      }
      x.stroke();
    });
  }
  const big: [number, number, number, Hue][] = [
    [2.7, 2.6, 2.15, ROSE],
    [7.5, 5.0, 2.30, BLUSH],
    [2.9, 7.7, 1.95, PURPLE],
    [7.0, 9.3, 1.35, ROSE],
    [9.6, 1.7, 1.25, BLUSH],
    [4.9, 5.1, 0.95, ROSE],
  ];
  const spray = (px: number, py: number, dir: number, h: number, tone: number) => at(px, py, h + 1, dir - Math.PI / 2, (x) => leaf(x, h * 0.30, h, tone, () => 0.5));
  big.forEach(([px, py, size], i) => {
    const many = size > 1.6 ? 7 : 4;
    for (let k = 0; k < many; k++) {
      const a = ((k + 0.35 * r()) / many) * 6.283 + i;
      spray(px + Math.cos(a) * size * 0.72, py + Math.sin(a) * size * 0.72, a + (r() - 0.5) * 0.5, size * (0.62 + 0.25 * r()) + 0.25, Math.floor(r() * 3));
    }
  });
  for (const [px, py, size, hue] of big) {
    const seed = Math.floor(r() * 1e6);
    at(px, py, size * 1.3, 0, (x) => flower(x, size, hue, seeded(seed)));
  }
  // buds
  for (const [px, py, a] of [[5.0, 1.1, 0.6], [0.2, 5.0, 2.6], [5.1, 8.0, 4.4], [9.5, 7.4, 5.5]] as const) {
    const seed = Math.floor(r() * 1e6);
    at(px, py, 1.4, a, (x) => {
      const q = seeded(seed);
      leaf(x, 0.20, 0.95, 1, q);
      for (const t of [-0.5, 0.5, 0]) {
        x.save();
        x.translate(0, 0.1);
        x.rotate(t);
        petal(x, 0.30, 0.72, ROSE, q);
        x.restore();
      }
    });
  }
  return c;
}

/** Homespun checks, indigo on white; one repeat is `CHECKS` units wide. */
export const CHECKS = 1.6;
export function checks(n: number): HTMLCanvasElement {
  const { c, x } = cloth(n, 1, '#cfc9ba');
  const bands: [number, number, string][] = [
    [0.00, 0.34, 'rgba(28,48,92,.62)'],
    [0.42, 0.05, 'rgba(28,48,92,.62)'],
    [0.66, 0.03, 'rgba(150,40,40,.60)'],
    [0.89, 0.05, 'rgba(28,48,92,.62)'],
  ];
  for (const [from, wide, colour] of bands) {
    x.fillStyle = colour;
    x.fillRect(from * n, 0, wide * n, n);
    x.fillRect(0, from * n, n, wide * n);
  }
  // the threads
  const r = seeded(3);
  for (let i = 0; i < n; i += 2) {
    x.fillStyle = `rgba(${r() < 0.5 ? '255,250,240' : '20,18,24'},${(0.05 + 0.10 * r()).toFixed(3)})`;
    if (r() < 0.5) x.fillRect(i, 0, 1, n);
    else x.fillRect(0, i, n, 1);
  }
  return c;
}
