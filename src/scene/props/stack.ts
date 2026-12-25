/** The tile that shade is painted on is so many units wide. Four of the ground go into one of them, for a stack is larger than a tree is drawn. */
const TILE = 16;

function sheet(n: number) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = n;
  const x = canvas.getContext('2d')!;
  x.fillStyle = '#fff';
  x.fillRect(0, 0, n, n);
  return x;
}

/** Nothing stands between the sun and the threshing floor … */
export const clear = () => sheet(4).canvas;

/** … but the top of a straw stack on one side, as the sun sees it, with the ends that stick out of it. */
export function stack(n: number, r: () => number): HTMLCanvasElement {
  const x = sheet(n);
  const [cx, cz, round] = [-1.5, 5.53, 3.75]; // a canvas counts downwards
  const edge = (a: number) => round * (1 + 0.012 * Math.sin(a * 9 + 1) + 0.008 * Math.sin(a * 23 + 4));
  const ends = Array.from({ length: 520 }, () => ({ a: r() * 3.6 - 3.37, lean: (r() - 0.5) * 1.7, long: 0.05 + 0.34 * r() ** 3, wide: 0.02 + 0.05 * r() }));
  x.fillStyle = '#000';
  x.scale(n / TILE, n / TILE);
  // it lies across the edge where the tile repeats
  for (const left of [0, TILE]) {
    x.save();
    x.translate(cx + left, cz);
    x.beginPath();
    for (let a = 0; a < 6.283; a += 0.02) x.lineTo(Math.cos(a) * edge(a), Math.sin(a) * edge(a) * (Math.sin(a) > 0 ? 1.5 : 1));
    x.fill();
    for (const { a, lean, long, wide } of ends) {
      x.save();
      x.translate(Math.cos(a) * edge(a), Math.sin(a) * edge(a));
      x.rotate(a + lean);
      x.beginPath();
      x.moveTo(-0.1, -wide);
      x.quadraticCurveTo(long * 0.6, -wide * 0.4, long, 0);
      x.quadraticCurveTo(long * 0.6, wide * 0.4, -0.1, wide);
      x.fill();
      x.restore();
    }
    x.restore();
  }
  return x.canvas;
}
