/**
 * Red paper cuts, as they are pasted on windows for the New Year: a fish for plenty, a rooster against
 * misfortune, a peony for honour, and a round flower cut from paper that has been folded many times.
 * All of them live on two marks of the scissors, the crescent and the row of teeth.
 */
export type Motif = 'fish' | 'rooster' | 'peony' | 'round' | 'plum';

type P = [number, number];
type Pen = CanvasRenderingContext2D;
/** Where a curve is at `t`, 0…1, and which way it runs. */
type Curve = (t: number) => { x: number; y: number; dx: number; dy: number };

/** A smooth curve through some points. */
function through(points: P[]): Curve {
  const n = points.length - 1;
  const p = (i: number) => points[Math.max(0, Math.min(n, i))];
  return (t) => {
    const u = Math.max(0, Math.min(1, t)) * n;
    const i = Math.min(Math.floor(u), n - 1);
    const f = u - i;
    const on = (k: 0 | 1): [number, number] => {
      const [a, b, c, d] = [p(i - 1)[k], p(i)[k], p(i + 1)[k], p(i + 2)[k]];
      const [q, r, s] = [c - a, 2 * a - 5 * b + 4 * c - d, 3 * b - a - 3 * c + d];
      return [b + 0.5 * f * (q + f * (r + f * s)), 0.5 * (q + f * (2 * r + 3 * f * s))];
    };
    const [[x, vx], [y, vy]] = [on(0), on(1)];
    const l = Math.hypot(vx, vy) || 1;
    return { x, y, dx: vx / l, dy: vy / l };
  };
}

/** Drawn for its shadow, in which all that is fine would be lost: with fewer cuts, and larger ones. */
let coarse = false;

/** Everything between two lines that run beside a curve, `left` and `right` of it. */
function blade(x: Pen, c: Curve, left: (t: number) => number, right = left, [from, to] = [0, 1], steps = 48) {
  x.beginPath();
  for (const side of [-1, 1]) for (let i = 0; i <= steps; i++) {
    const t = from + ((side < 0 ? i : steps - i) / steps) * (to - from);
    const { x: px, y: py, dx, dy } = c(t);
    const w = side * (side < 0 ? left : right)(t);
    x.lineTo(px - dy * w, py + dx * w);
  }
  x.closePath();
  x.fill();
}
/** The width of a leaf or a feather: `most` at `at`, and pointed at both ends. */
const leaf = (most: number, at = 0.45, blunt = 0.75) => (t: number) => most * Math.sin(Math.PI * t ** (Math.log(0.5) / Math.log(at))) ** blunt;

/** A crescent whose back is turned towards `a`. */
function moon(x: Pen, px: number, py: number, r: number, a: number, wide = 1.15, thick = 0.42) {
  const [ax, ay] = [px + r * Math.cos(a - wide), py + r * Math.sin(a - wide)];
  const [bx, by] = [px + r * Math.cos(a + wide), py + r * Math.sin(a + wide)];
  const belly = (k: number): [number, number] => [px + r * k * Math.cos(a), py + r * k * Math.sin(a)];
  x.beginPath();
  x.moveTo(ax, ay);
  x.quadraticCurveTo(...belly(2 - Math.cos(wide) + 0.1), bx, by);
  x.quadraticCurveTo(...belly(2 - Math.cos(wide) + 0.1 - 2 * thick), ax, ay);
  x.fill();
}
/** A row of `n` teeth along an arc, pointing outwards. */
function teeth(x: Pen, px: number, py: number, r: number, a: number, wide: number, n: number, long: number) {
  if (coarse) return;
  for (let i = 0; i < n; i++) {
    const at = (k: number, out: number): [number, number] => {
      const b = a - wide + (2 * wide * (i + k)) / n;
      return [px + (r + out) * Math.cos(b), py + (r + out) * Math.sin(b)];
    };
    const tall = long * (0.65 + 0.35 * Math.sin((Math.PI * (i + 0.5)) / n));
    x.beginPath();
    x.moveTo(...at(0.12, 0));
    x.quadraticCurveTo(...at(0.4, tall * 0.5), ...at(0.5, tall));
    x.quadraticCurveTo(...at(0.6, tall * 0.5), ...at(0.88, 0));
    x.fill();
  }
}
const dot = (x: Pen, px: number, py: number, r: number) => {
  x.beginPath();
  x.arc(px, py, r, 0, 7);
  x.fill();
};
/** Takes paper away instead of adding some. */
function cutting(x: Pen, f: () => void) {
  x.globalCompositeOperation = 'destination-out';
  f();
  x.globalCompositeOperation = 'source-over';
}

/** A leaf with its veins cut out. */
function spray(x: Pen, points: P[], w: number, veins = 5) {
  const c = through(points);
  blade(x, c, leaf(w));
  cutting(x, () => {
    blade(x, c, leaf(w * (coarse ? 0.24 : 0.09), 0.4), undefined, [0.14, 0.88]);
    for (let i = 0; i < (coarse ? 0 : veins); i++) for (const side of [-1, 1]) {
      const t = 0.24 + (0.5 * i) / Math.max(1, veins - 1);
      const { x: px, y: py, dx, dy } = c(t);
      const half = leaf(w)(t);
      const go = (f: number, on: number): P => [px + dx * on - dy * side * half * f, py + dy * on + dx * side * half * f];
      blade(x, through([go(0.2, 0), go(0.5, half * 0.3), go(0.78, half * 0.75)]), leaf(w * 0.07, 0.35), undefined, [0, 1], 12);
    }
  });
}

/** A flower seen from the front, ring within ring. */
function bloom(x: Pen, px: number, py: number, r: number, rings: [number, number, number][]) {
  const edge = (radius: number, many: number, turn: number) => {
    x.beginPath();
    for (let i = 0; i <= 240; i++) {
      const a = (i / 240) * 2 * Math.PI;
      const u = ((((a - turn) * many) / (2 * Math.PI)) % 1 + 1) % 1; // across one petal
      const lobes = 0.055 * Math.abs(Math.sin(u * Math.PI * 3)) ** 0.7;
      const k = radius * (0.80 + 0.17 * Math.sin(u * Math.PI) ** 0.55 + lobes);
      x.lineTo(px + k * Math.cos(a), py + k * Math.sin(a));
    }
    x.closePath();
    x.fill();
  };
  rings.forEach(([size, many, turn], ring) => {
    const radius = r * size;
    if (ring) {
      // the ring before it ends in a gap, and a bridge of paper is left in the middle of each petal
      cutting(x, () => edge(radius * 1.13, many, turn));
      for (let i = 0; i < many; i++) {
        const a = turn + ((i + 0.5) / many) * 2 * Math.PI;
        blade(x, through([[px + radius * 0.8 * Math.cos(a), py + radius * 0.8 * Math.sin(a)], [px + radius * 1.2 * Math.cos(a), py + radius * 1.2 * Math.sin(a)]]), () => r * 0.022, undefined, [0, 1], 2);
      }
    }
    edge(radius, many, turn);
    cutting(x, () => {
      const inner = rings[ring + 1] ? r * rings[ring + 1][0] * 1.13 : 0;
      for (let i = 0; i < many; i++) {
        const a = turn + ((i + 0.5) / many) * 2 * Math.PI;
        const half = Math.PI / many;
        const deep = radius * 0.93 - inner;
        teeth(x, px, py, inner + deep * 0.34, a, half * 0.56, many > 6 ? 5 : 4, deep * 0.44);
        const s = turn + (i / many) * 2 * Math.PI;
        blade(x, through([[px + (inner + 0.02) * Math.cos(s), py + (inner + 0.02) * Math.sin(s)], [px + radius * 0.8 * Math.cos(s), py + radius * 0.8 * Math.sin(s)]]), leaf(r * (coarse ? 0.05 : 0.016), 0.6), undefined, [0, 1], 10);
      }
    });
  });
}

function peony(x: Pen) {
  spray(x, [[-0.30, 0.42], [-0.66, 0.52], [-0.97, 0.86]], 0.19);
  spray(x, [[0.30, 0.42], [0.66, 0.52], [0.97, 0.86]], 0.19);
  spray(x, [[-0.46, -0.24], [-0.74, -0.52], [-0.90, -0.95]], 0.17);
  spray(x, [[0.46, -0.24], [0.74, -0.52], [0.90, -0.95]], 0.17);
  spray(x, [[-0.02, 0.5], [0.05, 0.76], [-0.03, 1.0]], 0.13, 4);
  spray(x, [[-0.52, 0.12], [-0.80, 0.10], [-1.0, -0.06]], 0.12, 4);
  spray(x, [[0.52, 0.12], [0.80, 0.10], [1.0, -0.06]], 0.12, 4);
  // a bud above it
  blade(x, through([[0, -0.5], [0.02, -0.74], [0, -1]]), leaf(0.15, 0.42));
  cutting(x, () => {
    moon(x, 0, -0.80, 0.075, 1.57);
    moon(x, 0, -0.70, 0.09, 1.57);
  });
  bloom(x, 0, 0, 0.66, [[1, 8, 0.39], [0.66, 7, 0.1], [0.38, 5, 0.6]]);
  cutting(x, () => dot(x, 0, 0, 0.055));
  dot(x, 0, 0, 0.028);
}

function round(x: Pen) {
  const edge = (r: number, many: number, deep: number) => {
    x.beginPath();
    for (let i = 0; i <= 360; i++) {
      const a = (i / 360) * 2 * Math.PI;
      const k = r * (1 - deep + deep * Math.abs(Math.sin((a * many) / 2)) ** 0.6);
      x.lineTo(k * Math.cos(a), k * Math.sin(a));
    }
    x.closePath();
    x.fill();
  };
  edge(1, 16, 0.08);
  cutting(x, () => {
    for (let i = 0; i < 16; i++) {
      const a = ((i + 0.5) / 16) * 2 * Math.PI;
      moon(x, 0.80 * Math.cos(a), 0.80 * Math.sin(a), 0.105, a, 1.2, 0.3);
      teeth(x, 0.755 * Math.cos(a), 0.755 * Math.sin(a), 0.02, a, 1.1, 3, 0.05);
    }
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * 2 * Math.PI;
      const at = (r: number, off: number): P => [r * Math.cos(a) - off * Math.sin(a), r * Math.sin(a) + off * Math.cos(a)];
      // two commas that make a heart, and a drop between two hearts
      for (const s of [-1, 1]) blade(x, through([at(0.36, 0.018 * s), at(0.50, 0.058 * s), at(0.605, 0.092 * s), at(0.655, 0.040 * s)]), leaf(0.034, 0.60, 1), undefined, [0, 1], 20);
      const b = a + Math.PI / 8;
      const mid = (r: number, off: number): P => [r * Math.cos(b) - off * Math.sin(b), r * Math.sin(b) + off * Math.cos(b)];
      blade(x, through([mid(0.40, 0), mid(0.52, 0), mid(0.65, 0)]), leaf(0.055, 0.68), undefined, [0, 1], 16);
      for (const s of [-1, 1]) blade(x, through([mid(0.34, 0.03 * s), mid(0.45, 0.075 * s), mid(0.56, 0.092 * s)]), leaf(0.013, 0.4), undefined, [0, 1], 12);
      moon(x, ...at(0.235, 0), 0.055, a, 1.25, 0.4);
    }
    teeth(x, 0, 0, 0.10, 0, Math.PI, 8, 0.085);
  });
  cutting(x, () => dot(x, 0, 0, 0.05));
}

function fish(x: Pen) {
  const back = through([[-0.80, 0.02], [-0.46, -0.28], [0.02, -0.33], [0.40, -0.08], [0.52, 0.16]]);
  const girth = (t: number) => 0.30 * Math.sin(Math.PI * Math.min(1, 0.06 + 0.90 * t ** 0.72)) ** 0.8 + 0.045;
  // fins and tail first, so that the body lies over their roots
  const fan = (from: P, tips: P[], w: number) => tips.forEach(([tx, ty], i) => {
    const bend = (i - (tips.length - 1) / 2) * 0.05;
    spray(x, [from, [(from[0] + tx) / 2 + bend, (from[1] + ty) / 2 - 0.05], [tx, ty]], w, 3);
  });
  fan([0.48, 0.10], [[0.60, 0.80], [0.86, 0.56], [1.0, 0.22], [0.96, -0.16]], 0.105);
  fan([-0.16, -0.5], [[0.0, -0.98], [0.24, -0.88], [0.42, -0.68], [0.52, -0.46]], 0.085);
  fan([-0.28, 0.02], [[-0.34, 0.50], [-0.14, 0.52]], 0.08);
  fan([0.18, 0.08], [[0.16, 0.44], [0.30, 0.42]], 0.06);
  blade(x, back, girth, undefined, [0, 1], 80);
  cutting(x, () => {
    // eye, gill, mouth
    dot(x, -0.60, -0.17, 0.062);
    blade(x, through([[-0.47, -0.52], [-0.32, -0.27], [-0.44, 0.03]]), leaf(0.032, 0.5));
    blade(x, through([[-0.92, 0.06], [-0.80, 0.045], [-0.71, 0.075]]), leaf(0.02, 0.4));
    moon(x, -0.62, 0.0, 0.07, 1.2, 1.0, 0.25);
    // scales, smaller towards the tail
    for (let i = 0; i < 8; i++) {
      const t = 0.40 + 0.071 * i;
      const p = back(t);
      const w = girth(t);
      const many = i < 5 ? 4 : i < 7 ? 3 : 2;
      for (let k = 0; k < many; k++) {
        const off = (((k + 0.5 + (i % 2 ? 0.25 : -0.25)) / many) * 2 - 1) * 0.80 * w;
        moon(x, p.x - p.dy * off, p.y + p.dx * off, 0.082 * (w / 0.33) ** 0.6, Math.atan2(p.dy, p.dx), 1.15, 0.36);
      }
    }
  });
  dot(x, -0.595, -0.17, 0.030);
  // water to leap out of
  for (const [px, r] of [[-0.80, 0.22], [0.80, 0.22], [-0.42, 0.25], [0.42, 0.25], [0, 0.28]]) {
    cutting(x, () => dot(x, px, 1.0, r + 0.035));
    dot(x, px, 1.0, r);
    cutting(x, () => {
      moon(x, px, 1.0, r * 0.76, -1.57, 1.25, 0.16);
      moon(x, px, 1.0, r * 0.46, -1.57, 1.25, 0.20);
    });
  }
  x.clearRect(-1.1, 1.0, 2.2, 0.2);
}

function rooster(x: Pen) {
  // the sickles of the tail
  const tail: [P[], number][] = [
    [[[0.24, 0.14], [0.52, -0.36], [0.86, -0.52], [1.0, -0.18]], 0.085],
    [[[0.22, 0.10], [0.36, -0.52], [0.70, -0.84], [0.98, -0.66]], 0.090],
    [[[0.18, 0.04], [0.20, -0.54], [0.42, -0.88], [0.70, -0.92]], 0.080],
    [[[0.26, 0.18], [0.60, -0.10], [0.84, -0.12], [0.93, 0.14]], 0.075],
    [[[0.24, 0.24], [0.54, 0.12], [0.74, 0.20], [0.80, 0.40]], 0.065],
  ];
  for (const [points, w] of tail) {
    const c = through(points);
    blade(x, c, leaf(w, 0.55, 0.6));
    cutting(x, () => {
      blade(x, c, leaf(w * 0.17, 0.5), undefined, [0.20, 0.90]);
      for (let i = 0; i < 6; i++) {
        const p = c(0.34 + 0.085 * i);
        moon(x, p.x - p.dy * w * 0.52, p.y + p.dx * w * 0.52, w * 0.34, Math.atan2(p.dy, p.dx), 1.0, 0.3);
      }
    });
  }
  // comb, beak and wattle
  for (const [px, py, r] of [[-0.56, -0.79, 0.062], [-0.47, -0.86, 0.074], [-0.36, -0.85, 0.070], [-0.28, -0.77, 0.056]]) dot(x, px, py, r);
  blade(x, through([[-0.56, -0.62], [-0.68, -0.60], [-0.80, -0.54]]), (t) => 0.062 * (1 - t));
  blade(x, through([[-0.55, -0.52], [-0.60, -0.42], [-0.58, -0.32]]), leaf(0.062, 0.6));
  // legs, on a branch
  const branch = through([[-1, 0.80], [-0.5, 0.90], [0, 0.84], [0.5, 0.92], [1, 0.78]]);
  for (const [px, foot] of [[-0.14, -0.26], [0.04, 0.04]]) {
    blade(x, through([[px, 0.38], [px + 0.02, 0.62], [foot, 0.86]]), () => 0.026);
    for (const to of [-0.13, -0.04, 0.10]) blade(x, through([[foot + 0.01, 0.80], [foot + to, 0.87]]), (t) => 0.024 * (1 - 0.6 * t), undefined, [0, 1], 6);
  }
  blade(x, branch, (t) => 0.034 * (1 - Math.abs(2 * t - 1) ** 6 * 0.8));
  spray(x, [[-0.52, 0.88], [-0.74, 0.70], [-0.98, 0.62]], 0.075, 3);
  spray(x, [[0.40, 0.90], [0.62, 0.74], [0.90, 0.66]], 0.085, 3);
  spray(x, [[-0.62, 0.90], [-0.80, 0.98], [-0.98, 0.98]], 0.055, 3);
  bloom(x, -0.52, 0.72, 0.20, [[1, 6, 0.2], [0.5, 5, 0.5]]);
  // from the head down the breast and up to the rump
  const body = through([[-0.42, -0.66], [-0.37, -0.42], [-0.24, -0.04], [0.02, 0.18], [0.30, 0.12]]);
  const width = through([[0, 0.125], [1, 0.150], [2, 0.275], [3, 0.270], [4, 0.10]]);
  blade(x, body, (t) => width(t).y, undefined, [0, 1], 80);
  dot(x, -0.42, -0.66, 0.135);
  cutting(x, () => {
    dot(x, -0.45, -0.68, 0.042);
    // hackles
    for (let row = 0; row < 3; row++) {
      const p = body(0.20 + 0.10 * row);
      teeth(x, p.x - p.dx * 0.16, p.y - p.dy * 0.16, 0.13, Math.atan2(p.dy, p.dx), 0.92, 6 + row, 0.095);
    }
    // the wing
    blade(x, through([[-0.26, 0.05], [-0.10, -0.14], [0.10, -0.10], [0.22, 0.06]]), leaf(0.020, 0.4));
    for (let i = 0; i < 4; i++) blade(x, through([[-0.20 + 0.075 * i, 0.07 - 0.02 * i], [-0.10 + 0.075 * i, 0.17 - 0.015 * i], [0.06 + 0.06 * i, 0.20 - 0.03 * i]]), leaf(0.020, 0.42), undefined, [0, 1], 16);
    for (let i = 0; i < 5; i++) moon(x, -0.22 + 0.095 * i, 0.32 + 0.045 * Math.sin(i * 0.8), 0.05, 1.9 - 0.2 * i, 1.1, 0.33);
  });
  dot(x, -0.445, -0.68, 0.018);
}

/** A plum blossom, which opens while it is still winter. Only its light is ever seen, and that shows no more than five petals. */
function plum(x: Pen) {
  const petals = (draw: (px: number, py: number, a: number) => void) => {
    for (let i = 0; i < 5; i++) {
      const a = (i / 5 - 0.25) * 2 * Math.PI;
      draw(0.62 * Math.cos(a), 0.62 * Math.sin(a), a);
    }
  };
  petals((px, py) => dot(x, px, py, 0.33));
  dot(x, 0, 0, 0.40);
  cutting(x, () => {
    dot(x, 0, 0, 0.16);
    petals((px, py, a) => moon(x, px, py, 0.17, a, 1.15, 0.42));
  });
}

const MOTIFS: Record<Motif, (x: Pen) => void> = { fish, rooster, peony, round, plum };

/** One paper cut, `n` texels wide: opaque where there is paper, in the colour it is asked for. */
export function paperCut(motif: Motif, n: number, colour: string, shadow = false): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = n;
  const x = c.getContext('2d')!;
  x.setTransform(n / 2.08, 0, 0, n / 2.08, n / 2, n / 2);
  x.fillStyle = colour;
  coarse = shadow;
  MOTIFS[motif](x);
  return c;
}
